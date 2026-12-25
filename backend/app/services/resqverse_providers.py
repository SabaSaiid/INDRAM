"""Bounded, cached public reads for the existing INDRA backend."""

import asyncio
import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from time import monotonic

import httpx

from app.services import clock
from app.services.resqverse_events import (
    GDACS_TYPES, PATNA_CENTER, HazardEvent, clean_geometry, parse_time, safe_url, text_value,
)

logger = logging.getLogger(__name__)
GDACS = 'https://www.gdacs.org/gdacsapi/api/Events/geteventlist/search'
USGS = 'https://earthquake.usgs.gov/fdsnws/event/1/query'
CAP_PORTAL = 'https://sachet.ndma.gov.in/CapFeed'
MAX_BYTES = 4_000_000
WINDOW = timedelta(days=30)
MAX_PAGES = 6

SOURCES = {
    'sachet': ('SACHET / NDMA', CAP_PORTAL, 'National CAP warnings from issuing agencies. Coverage depends on the CAP feed.'),
    'gdacs': ('GDACS', 'https://www.gdacs.org/gdacsapi/swagger/index.html', 'Global Disaster Awareness and Coordination System. Regional and global event context, up to six pages ordered by provider event end date.'),
    'usgs': ('USGS', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php', 'U.S. Geological Survey earthquake catalogue. M3+ in the India and nearby region query box.'),
    'open_meteo': ('Open-Meteo', 'https://open-meteo.com/en/terms', 'Patna model forecast context. Weather data © Open-Meteo, CC BY 4.0.'),
    'imd': ('India Meteorological Department', 'https://api.imd.gov.in/public/', 'Direct access requires registration and approved API access. IMD warnings may also arrive via SACHET.'),
    'firms': ('NASA FIRMS', 'https://firms.modaps.eosdis.nasa.gov/api/map_key/', 'Active-fire and thermal-anomaly data. Direct access requires a NASA FIRMS MAP_KEY.'),
    'cwc': ('Central Water Commission', 'https://ffs.india-water.gov.in/', 'Official web reference. CWC warnings may also arrive via SACHET.'),
    'incois': ('INCOIS', 'https://tsunami.incois.gov.in/TEWS/searlywarnings.jsp', 'Official tsunami and ocean hazard reference.'),
    'ncs': ('National Centre for Seismology', 'https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake', 'Official Indian seismic reference.'),
}


class ProviderError(ValueError):
    pass


def invalid_json_number(token):
    raise ProviderError(f'Invalid JSON number: {token}')


def features(payload):
    if not isinstance(payload, dict) or payload.get('type') != 'FeatureCollection' or not isinstance(payload.get('features'), list):
        raise ProviderError('Expected a GeoJSON FeatureCollection')
    return payload['features']


def gdacs_event(item, fetched):
    properties = item.get('properties') if isinstance(item, dict) and item.get('type') == 'Feature' else None
    if not isinstance(properties, dict) or type(properties.get('eventid')) not in (str, int):
        return None
    code = (text_value(properties.get('eventtype')) or '?').upper()
    record_id = f'{code}:{properties["eventid"]}'
    geometry = clean_geometry(item.get('geometry'))
    links = properties.get('url')
    countries = [part.get('iso3') for part in properties.get('affectedcountries') or [] if isinstance(part, dict)]
    if properties.get('iso3'):
        countries.append(properties['iso3'])
    return HazardEvent(f'gdacs:{record_id}', 'gdacs', record_id, GDACS_TYPES.get(code, 'other'), 'model_derived',
                       text_value(properties.get('name')) or f'GDACS {code} event', fetched, geometry=geometry,
                       geometry_note='Source centroid only.' if geometry and properties.get('polygonlabel') == 'Centroid' else
                       'Source geometry could not be rendered.' if geometry is None and item.get('geometry') else None,
                       area_name=text_value(properties.get('country')), source_url=safe_url(links.get('report')) if isinstance(links, dict) else None,
                       original_event_type=code, original_category=text_value(properties.get('source')),
                       description=text_value(properties.get('description')), source_severity=text_value(properties.get('alertlevel')),
                       valid_from=parse_time(properties.get('fromdate')), valid_until=parse_time(properties.get('todate')),
                       source_updated_at=parse_time(properties.get('datemodified')),
                       metadata={'episode_id': properties.get('episodeid'), 'countries': countries, 'episode_alert_level': properties.get('episodealertlevel')},
                       source_record=item)


def usgs_event(item, fetched):
    properties = item.get('properties') if isinstance(item, dict) and item.get('type') == 'Feature' else None
    if not isinstance(properties, dict) or not isinstance(item.get('id'), str) or properties.get('type') != 'earthquake':
        return None
    observed = parse_time(properties.get('time'))
    if observed is None:
        return None
    geometry = clean_geometry(item.get('geometry'))
    if geometry and geometry['type'] != 'Point':
        geometry = None
    coordinates = item['geometry']['coordinates'] if geometry else []
    depth = coordinates[2] if len(coordinates) > 2 and type(coordinates[2]) in (int, float) else None
    return HazardEvent(f'usgs:{item["id"]}', 'usgs', item['id'], 'earthquake', 'observation',
                       text_value(properties.get('title')) or 'USGS earthquake', fetched, geometry=geometry,
                       geometry_note='Epicentre point.' if geometry else 'No usable epicentre supplied.',
                       area_name=text_value(properties.get('place')), source_url=safe_url(properties.get('url')),
                       original_event_type=properties['type'], observed_at=observed, source_updated_at=parse_time(properties.get('updated')),
                       source_severity=text_value(properties.get('alert')),
                       metadata={'magnitude': properties.get('mag'), 'magnitude_type': properties.get('magType'), 'depth_km': depth,
                                 'review_status': properties.get('status')}, source_record=item)


async def bounded_json(client, url, params):
    for attempt in range(2):
        try:
            async with client.stream('GET', url, params=params) as response:
                response.raise_for_status()
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_BYTES:
                        raise ProviderError('Response exceeds the size limit')
            return json.loads(body, parse_constant=invalid_json_number)
        except httpx.HTTPStatusError as error:
            if error.response.status_code < 500 or attempt:
                raise ProviderError(f'Provider HTTP {error.response.status_code}') from error
        except httpx.TransportError as error:
            if attempt:
                raise ProviderError(f'Provider request failed ({type(error).__name__})') from error
        except (ValueError, UnicodeError) as error:
            raise ProviderError('Provider response could not be decoded or exceeded the size limit') from error
        await asyncio.sleep(0.6)


@dataclass
class ReadResult:
    events: list[HazardEvent] = field(default_factory=list)
    returned: int = 0
    context: dict | None = None
    note: str | None = None
    updated: datetime | None = None


async def read_gdacs(client, now):
    records = {}
    count = 0
    size = 100
    note = None
    for page in range(1, MAX_PAGES + 1):
        payload = await bounded_json(client, GDACS, {'fromDate': (now - WINDOW).date().isoformat(),
            'toDate': (now + timedelta(days=1)).date().isoformat(), 'pageSize': size, 'pageNumber': page})
        items = features(payload)
        count += len(items)
        for item in items:
            event = gdacs_event(item, now)
            if event:
                previous = records.get(event.id)
                if not previous or (event.source_updated_at or now) > (previous.source_updated_at or now):
                    records[event.id] = event
        if len(items) < size:
            break
    else:
        note = 'Result reached the six-page limit. Older GDACS events may be omitted.'
    if count and not records:
        raise ProviderError('GDACS records did not match the expected schema')
    return ReadResult(list(records.values()), count, note=note)


async def read_usgs(client, now):
    payload = await bounded_json(client, USGS, {'format': 'geojson', 'starttime': (now - WINDOW).date().isoformat(),
        'minlatitude': 5, 'maxlatitude': 38, 'minlongitude': 67, 'maxlongitude': 98, 'minmagnitude': 3,
        'eventtype': 'earthquake', 'limit': 2000, 'orderby': 'time'})
    items = features(payload)
    events = {event.id: event for item in items if (event := usgs_event(item, now))}
    if items and not events:
        raise ProviderError('USGS records did not match the expected schema')
    return ReadResult(list(events.values()), len(items), updated=parse_time(payload.get('metadata', {}).get('generated')),
                      note='Result reached the USGS query limit.' if len(items) == 2000 else None)


async def read_forecast(client, now):
    from app.core.config import get_settings

    lon, lat = PATNA_CENTER
    payload = await bounded_json(client, get_settings().OPEN_METEO_API_URL, {'latitude': lat, 'longitude': lon,
        'current': 'temperature_2m,precipitation,wind_speed_10m', 'forecast_days': 1, 'timezone': 'GMT'})
    current = payload.get('current') if isinstance(payload, dict) else None
    units = payload.get('current_units') if isinstance(payload, dict) else None
    model_time = parse_time(current.get('time')) if isinstance(current, dict) else None
    if not model_time or not isinstance(units, dict):
        raise ProviderError('Open-Meteo response omitted model time or units')
    values = [{'label': label, 'value': current[key], 'unit': text_value(units.get(key))}
              for key, label in [('temperature_2m', 'Temperature'), ('precipitation', 'Precipitation'), ('wind_speed_10m', 'Wind speed')]
              if type(current.get(key)) in (int, float)]
    if not values:
        raise ProviderError('Open-Meteo response omitted forecast values')
    return ReadResult(returned=1, context={'data_class': 'forecast', 'valid_at': model_time, 'fetched_at': now, 'values': values})


@dataclass
class CachedSource:
    read: object
    interval: int
    result: ReadResult = field(default_factory=ReadResult)
    last_success: datetime | None = None
    last_error: str | None = None
    retry_at: float = 0
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def get(self):
        async with self.lock:
            if monotonic() >= self.retry_at:
                try:
                    async with httpx.AsyncClient(timeout=httpx.Timeout(7.0), headers={'User-Agent': 'INDRA-RESQVERSE/1.0'}) as client:
                        self.result = await asyncio.wait_for(self.read(client, clock.now()), timeout=30)
                    self.last_success = clock.now()
                    self.last_error = None
                except (ProviderError, asyncio.TimeoutError) as error:
                    self.last_error = str(error) or 'Provider request timed out'
                except Exception:
                    logger.exception('RESQVERSE provider response handling failed')
                    self.last_error = 'Provider response handling failed'
                self.retry_at = monotonic() + (min(self.interval, 180) if self.last_error else self.interval)
            return self.result, cache_status(self.last_success, self.last_error, self.interval, clock.now()), self.last_success, self.last_error


def cache_status(last_success, last_error, interval, now):
    if last_error:
        return 'ERROR' if last_success else 'UNAVAILABLE'
    if not last_success:
        return 'UNAVAILABLE'
    if now - last_success > timedelta(seconds=3 * interval):
        return 'STALE'
    return 'CONNECTED'


PUBLIC = {'gdacs': CachedSource(read_gdacs, 900), 'usgs': CachedSource(read_usgs, 600), 'open_meteo': CachedSource(read_forecast, 900)}
