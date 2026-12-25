"""Public hazard records and geographic scope for the RESQVERSE read surface."""

import json
import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlencode, urlsplit

from shapely.geometry import Point, box, shape
from shapely.errors import GEOSException
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parents[3]
PATNA_ASSET = ROOT / 'frontend/public/resqverse/patna.json'
if PATNA_ASSET.exists():
    manifest = json.loads(PATNA_ASSET.read_bytes())['manifest']
    PATNA_BOUNDS = tuple(manifest['bounds'])
    PATNA_CENTER = tuple(manifest['origin'])
else:
    PATNA_BOUNDS = (85.137, 25.598, 85.208, 25.653)
    PATNA_CENTER = (85.1725, 25.6255)
REGION_KM = 100
Scope = Literal['patna', 'region', 'bihar', 'india', 'global']
DataClass = Literal['official_alert', 'observation', 'forecast', 'satellite_detection', 'model_derived']
UTC = timezone.utc

CAP_TYPES = {
    'tsunami': r'tsunami|high waves?|swell surge',
    'cyclone': r'cyclon\w*|tropical depression|storm surge',
    'landslide': r'landslide|mudslide|rockfall',
    'earthquake': r'earthquake|seismic',
    'heatwave': r'heat[ -]?waves?|extreme heat',
    'drought': r'drought|rainfall deficit|water stress',
    'lightning': r'lightning',
    'industrial': r'industrial|chemical|radiological|toxic',
    'infrastructure': r'dam (?:failure|breach)|embankment breach|structural failure|building collapse|road closure',
    'fire_hotspot': r'fire|wildfire|thermal anomaly',
    'flood': r'flood\w*|inundation|dam release|waterlogging',
    'severe_weather': r'rain\w*|thunderstorm|hail\w*|squall|windstorm|dust storm|dense fog|cold wave|strong winds?',
}
GDACS_TYPES = {'EQ': 'earthquake', 'TC': 'cyclone', 'FL': 'flood', 'WF': 'fire_hotspot', 'DR': 'drought'}


@dataclass
class HazardEvent:
    id: str
    source_id: str
    source_record_id: str
    hazard_type: str
    data_class: DataClass
    title: str
    fetched_at: datetime
    geometry: dict | None = None
    geometry_note: str | None = None
    area_name: str | None = None
    source_url: str | None = None
    original_event_type: str | None = None
    original_category: str | None = None
    description: str | None = None
    issued_at: datetime | None = None
    observed_at: datetime | None = None
    source_updated_at: datetime | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    source_severity: str | None = None
    source_urgency: str | None = None
    source_certainty: str | None = None
    metadata: dict = field(default_factory=dict)
    # Provider payload fields retained for source evidence. Never used to infer
    # a missing location, severity, timestamp, or warning footprint.
    source_record: dict = field(default_factory=dict)


def parse_time(value):
    if isinstance(value, datetime):
        return value.replace(tzinfo=value.tzinfo or UTC).astimezone(UTC)
    try:
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return datetime.fromtimestamp(value / 1000, UTC)
        if isinstance(value, str):
            return parse_time(datetime.fromisoformat(value.replace('Z', '+00:00')))
    except (ValueError, OverflowError, OSError):
        pass
    return None


def text_value(value, limit=4000):
    return value.strip()[:limit] or None if isinstance(value, str) else None


def safe_url(value):
    url = text_value(value, 2000)
    try:
        if url:
            parts = urlsplit(url)
            if parts.scheme == 'https' and parts.hostname and not parts.username and not parts.password and '\\' not in url:
                return url
    except ValueError:
        pass
    return None


def clean_geometry(raw):
    """Validate supplied two-dimensional GeoJSON without repairing or buffering it."""
    if not isinstance(raw, dict):
        return None
    kind = raw.get('type')
    if kind == 'GeometryCollection':
        geometries = raw.get('geometries')
        if not isinstance(geometries, list) or not geometries or len(geometries) > 100:
            return None
        if any(not isinstance(item, dict) or item.get('type') == 'GeometryCollection' for item in geometries):
            return None
        parts = [clean_geometry(item) for item in geometries]
        return {'type': kind, 'geometries': parts} if all(parts) else None
    levels = {'Point': 0, 'MultiPoint': 1, 'LineString': 1, 'MultiLineString': 2, 'Polygon': 2, 'MultiPolygon': 3}
    if not isinstance(kind, str) or kind not in levels:
        return None

    def positions(value, depth):
        if not isinstance(value, (list, tuple)) or not value:
            raise ValueError('empty coordinate sequence')
        if depth:
            return [positions(part, depth - 1) for part in value]
        if len(value) < 2 or any(type(n) not in (int, float) or not math.isfinite(n) for n in value[:2]):
            raise ValueError('invalid coordinate')
        lon, lat = value[:2]
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError('coordinate out of bounds')
        return [lon, lat]

    try:
        coords = positions(raw.get('coordinates'), levels[kind])
        polygons = [coords] if kind == 'Polygon' else coords if kind == 'MultiPolygon' else []
        if any(len(ring) < 4 or ring[0] != ring[-1] for polygon in polygons for ring in polygon):
            return None
        result = {'type': kind, 'coordinates': coords}
        geom = shape(result)
        return result if not geom.is_empty and geom.is_valid else None
    except (TypeError, ValueError, OverflowError, GEOSException):
        return None


def cap_hazard(event):
    return next((hazard for hazard, pattern in CAP_TYPES.items() if re.search(rf'\b(?:{pattern})\b', event or '', re.I)), 'other')


def cap_records(rows, now, cap_url):
    by_id = {row['identifier']: row for row in rows}
    superseded = set()
    for row in by_id.values():
        source = row.get('resqverse_cap') or {}
        if (row.get('status') or '').lower() == 'actual' and source.get('scope', 'Public') in (None, 'Public') and (row.get('msg_type') or '').lower() in ('cancel', 'update'):
            for sender, identifier, sent in source.get('references', []):
                previous = by_id.get(identifier)
                if previous and identifier != row['identifier'] and previous.get('sender') == sender and previous.get('sent_at') == parse_time(sent):
                    superseded.add(identifier)
    for identifier, row in by_id.items():
        source = row.get('resqverse_cap') or {}
        expires = row.get('expires_at')
        if (identifier in superseded or (row.get('status') or '').lower() != 'actual' or
                (row.get('msg_type') or '').lower() not in ('alert', 'update') or
                source.get('scope', 'Public') not in (None, 'Public') or (expires and expires <= now)):
            continue
        geometry = clean_geometry(source.get('geometry'))
        if geometry is None and row.get('geometry') and not row.get('polygon_thinned') and not source.get('geometry_error'):
            geometry = clean_geometry(json.loads(row['geometry']))
        note = source.get('geometry_error') or ('Source circle drawn at its stated radius.' if source.get('circles') else None)
        if not geometry and row.get('polygon_thinned'):
            note = 'Only a thinned copy of the source polygon is available.'
        event = row.get('event')
        yield HazardEvent(f'sachet:{identifier}', 'sachet', identifier, cap_hazard(event), 'official_alert',
                          row.get('headline') or event or 'CAP alert', row['fetched_at'], geometry=geometry,
                          geometry_note=note, area_name=row.get('area_desc'),
                          source_url=safe_url(source.get('web')) or f'{cap_url}?{urlencode({"identifier": identifier})}',
                          original_event_type=event, original_category=row.get('category'),
                          description=text_value(row.get('description')), issued_at=row.get('sent_at'),
                          source_updated_at=row.get('feed_published_at'), valid_from=row.get('effective_at') or row.get('onset_at'), valid_until=expires,
                          source_severity=row.get('raw_severity'), source_urgency=row.get('urgency'), source_certainty=row.get('certainty'),
                          metadata={'agency': row.get('sender'), 'district_codes': row.get('district_codes') or [], 'onset_at': row.get('onset_at'),
                                    'references': source.get('references', []), 'instruction': text_value(source.get('instruction'))},
                          source_record={key: row.get(key) for key in (
                              'identifier', 'sender', 'status', 'msg_type', 'category', 'event', 'urgency',
                              'raw_severity', 'certainty', 'sent_at', 'feed_published_at', 'effective_at',
                              'onset_at', 'expires_at', 'headline', 'area_desc', 'district_codes',
                              'polygon_thinned', 'resqverse_cap')})


@lru_cache(maxsize=1)
def state_boundaries():
    path = ROOT / 'frontend/public/geo/india_states_simplified.json'
    features = json.loads(path.read_bytes())['features']
    return {feature['properties']['ST_NM'].casefold(): shape(feature['geometry']) for feature in features}


@lru_cache(maxsize=1)
def india_boundary():
    from shapely import make_valid
    return unary_union([make_valid(geometry) for geometry in state_boundaries().values()])


def patna_metres(lon, lat):
    """Spherical azimuthal equidistant coordinates centred on the study area."""
    delta = math.radians(lon - PATNA_CENTER[0])
    phi, centre = map(math.radians, (lat, PATNA_CENTER[1]))
    x = math.cos(phi) * math.sin(delta)
    y = math.cos(centre) * math.sin(phi) - math.sin(centre) * math.cos(phi) * math.cos(delta)
    sine = math.hypot(x, y)
    cosine = math.sin(centre) * math.sin(phi) + math.cos(centre) * math.cos(phi) * math.cos(delta)
    factor = 6371008.8 * math.atan2(sine, cosine) / sine if sine else 0
    return x * factor, y * factor


PATNA = box(*PATNA_BOUNDS)
PATNA_LOCAL = transform(patna_metres, PATNA)
ORIGIN = Point(0, 0)


def match_scope(event: HazardEvent, scope: Scope):
    geometry = shape(event.geometry) if event.geometry else None
    local = transform(patna_metres, geometry) if geometry is not None else None
    distance = round(local.distance(PATNA_LOCAL) / 1000, 2) if local is not None else None
    if geometry is not None and geometry.intersects(PATNA):
        return 'Source geometry intersects the Patna study area', distance
    if scope == 'region' and local is not None and local.distance(ORIGIN) <= REGION_KM * 1000:
        return f'Source geometry within {REGION_KM} km of the Patna study centre', distance
    if scope == 'patna' or scope == 'region' and event.source_id != 'sachet':
        return None
    if event.source_id == 'sachet' and geometry is None:
        from app.services.geocoding import locate_area_description
        places = locate_area_description(event.area_name)
        if scope in ('region', 'bihar', 'india', 'global') and any((place.district or '').casefold() == 'patna' for place in places):
            return 'Patna district named in the source warning. District-level scope.', None
        if scope in ('bihar', 'india', 'global') and any((place.state or '').casefold() == 'bihar' for place in places):
            return 'Bihar named in the source warning. Area-level scope.', None
    if scope == 'region':
        return None
    if geometry is not None and geometry.intersects(state_boundaries()['bihar']):
        return 'Source geometry intersects Bihar', distance
    if scope == 'bihar':
        return None
    if (event.source_id == 'sachet' or 'IND' in event.metadata.get('countries', []) or
            geometry is not None and geometry.intersects(india_boundary())):
        return 'India context from the source footprint, country, or national CAP feed', distance
    return ('Global source context', distance) if scope == 'global' else None


def local_focus(geometry):
    if geometry is None:
        return None
    clipped = shape(geometry).intersection(PATNA)
    if clipped.is_empty:
        return None
    point = clipped.representative_point()
    return [point.x, point.y]


def event_freshness(event, source_status, now):
    if source_status in ('STALE', 'ERROR', 'UNAVAILABLE'):
        return 'stale'
    if event.valid_until and event.valid_until <= now:
        return 'stale'
    timestamp = event.observed_at or event.issued_at or event.source_updated_at
    if timestamp is None:
        return 'unknown'
    if event.data_class == 'official_alert' and event.valid_until and (not event.valid_from or event.valid_from <= now):
        return 'fresh'
    return 'fresh' if now - timestamp <= timedelta(days=1) else 'aging' if now - timestamp <= timedelta(days=7) else 'stale'
