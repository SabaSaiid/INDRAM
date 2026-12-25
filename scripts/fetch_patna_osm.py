"""Build the offline Patna Central Study Area asset from a bounded OSM extract."""

import argparse
import gzip
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ASSET = ROOT / 'frontend/public/resqverse/patna.json'
SOURCE = ROOT / 'data/geospatial/patna/overpass.json.gz'
PROVIDER = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
BOUNDS = (85.137, 25.598, 85.208, 25.653)  # west, south, east, north
ATTRIBUTION = 'https://www.openstreetmap.org/copyright'
FACILITIES = 'hospital|clinic|fire_station|police|school|college|university|bus_station|shelter|townhall|courthouse'
LIMIT = 80_000_000


def query_for(bounds):
    west, south, east, north = bounds
    bbox = f'{south},{west},{north},{east}'
    selectors = (
        'way[highway]', 'way[building]', 'relation[building][type=multipolygon]',
        'way[waterway]', 'nwr[natural=water]', 'nwr[waterway=riverbank]',
        f'nwr[amenity~"^({FACILITIES})$"]', 'nwr[railway~"^(station|halt)$"]',
        'way[railway=rail]', 'nwr[leisure~"^(park|recreation_ground|pitch)$"]',
        'nwr[landuse=recreation_ground]',
    )
    return '[out:json][timeout:85];(' + ''.join(f'{selector}({bbox});' for selector in selectors) + ');out geom;'


def coordinates(geometry):
    if not geometry:
        return []
    result = []
    for vertex in geometry:
        if not vertex or 'lon' not in vertex or 'lat' not in vertex:
            return []
        point = [vertex['lon'], vertex['lat']]
        if not all(isinstance(value, (int, float)) and math.isfinite(value) for value in point):
            return []
        if not (-180 <= point[0] <= 180 and -90 <= point[1] <= 90):
            return []
        result.append(point)
    return result


def join_rings(lines):
    pending = [line for line in lines if len(line) >= 2]
    rings = []
    while pending:
        ring = pending.pop(0)
        while ring[0] != ring[-1]:
            tail = ring[-1]
            match = next((i for i, line in enumerate(pending) if tail in (line[0], line[-1])), None)
            if match is None:
                break
            segment = pending.pop(match)
            ring += (segment if segment[0] == tail else segment[::-1])[1:]
        if len(ring) >= 4 and ring[0] == ring[-1]:
            rings.append(ring)
    return rings


def inside(point, ring):
    x, y = point
    return sum((ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay)
               for (ax, ay), (bx, by) in zip(ring, ring[1:])) % 2 == 1


def multipolygon(members):
    ways = [member for member in members if member.get('type') == 'way']
    outers = join_rings([coordinates(member.get('geometry')) for member in ways if member.get('role') in ('', 'outer')])
    inners = join_rings([coordinates(member.get('geometry')) for member in ways if member.get('role') == 'inner'])
    polygons = [[outer] for outer in outers]
    for ring in inners:
        owners = [polygon for polygon in polygons if inside(ring[0], polygon[0])]
        if owners:
            min(owners, key=lambda polygon: abs(sum(ax * by - bx * ay for (ax, ay), (bx, by) in zip(polygon[0], polygon[0][1:])))).append(ring)
    if not polygons:
        return None
    return {'type': 'Polygon', 'coordinates': polygons[0]} if len(polygons) == 1 else {'type': 'MultiPolygon', 'coordinates': polygons}


def classify(element):
    tags = element.get('tags', {})
    if tags.get('highway') and element['type'] == 'way' and tags.get('area') != 'yes':
        yield 'roads'
        if tags.get('bridge') not in (None, 'no'):
            yield 'bridges'
    if tags.get('waterway') or tags.get('natural') == 'water':
        yield 'water'
    if tags.get('building') not in (None, 'no'):
        yield 'buildings'
    if tags.get('amenity') in FACILITIES.split('|') or tags.get('railway') in ('halt', 'station'):
        yield 'facilities'
    if tags.get('railway') == 'rail':
        yield 'rail'
    if tags.get('leisure') or tags.get('landuse') == 'recreation_ground':
        yield 'parks'


def feature(element, layer):
    kind = element['type']
    tags = element.get('tags', {})
    if kind == 'node':
        points = coordinates([element])
        geometry = {'type': 'Point', 'coordinates': points[0]} if points else None
    elif kind == 'relation':
        geometry = multipolygon(element.get('members', [])) if tags.get('type') == 'multipolygon' else None
    else:
        points = coordinates(element.get('geometry'))
        area = layer not in ('roads', 'bridges', 'rail') and tags.get('area') != 'no' and len(points) >= 4 and points[0] == points[-1]
        geometry = {'type': 'Polygon', 'coordinates': [points]} if area else {'type': 'LineString', 'coordinates': points} if len(points) >= 2 else None
    if not geometry or layer in ('buildings', 'parks') and geometry['type'] not in ('Polygon', 'MultiPolygon'):
        return None
    result = {'id': f'{kind}/{element["id"]}', 'tags': tags, 'geometry': geometry}
    if layer in ('roads', 'bridges') and len(element.get('nodes', [])) == len(geometry['coordinates']):
        result['nodes'] = element['nodes']
    return result


def build(payload, bounds, provider, extracted_at):
    decoded = json.loads(payload)
    stamp = decoded.get('osm3s', {}).get('timestamp_osm_base')
    if decoded.get('remark') or not stamp or not isinstance(decoded.get('elements'), list):
        raise ValueError('Expected a complete Overpass response with a snapshot timestamp')
    datetime.fromisoformat(stamp)
    layers = {key: [] for key in ('roads', 'bridges', 'water', 'buildings', 'facilities', 'rail', 'parks')}
    for element in decoded['elements']:
        for layer in classify(element):
            result = feature(element, layer)
            if result is not None:
                layers[layer].append(result)
    if not all(layers[key] for key in ('roads', 'bridges', 'water', 'buildings', 'facilities')):
        raise ValueError('Incomplete Patna response: missing a required city layer')
    return {
        'manifest': {
            'name': 'Patna Central Study Area', 'bounds': bounds, 'boundaryKind': 'configured study area',
            'coverage': ('Central and eastern Patna with the Ganga riverfront. ' if tuple(bounds) == BOUNDS else '')
            + 'The study extent is a bounding box. Mapping and building coverage vary.',
            'extractedAt': extracted_at, 'osmTimestamp': stamp, 'providerUrl': provider, 'query': query_for(bounds),
            'sourceSha256': hashlib.sha256(payload).hexdigest(), 'attributionUrl': ATTRIBUTION, 'license': 'ODbL 1.0',
            'counts': {name: len(features) for name, features in layers.items()},
            'origin': [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
            'projection': 'Local equirectangular tangent plane, metres, east +X, south +Z, radius 6371008.8 m',
        },
        'layers': layers,
    }


def replace_file(path, contents):
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_suffix(path.suffix + '.new')
    pending.write_bytes(contents)
    pending.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--provider', default=PROVIDER)
    parser.add_argument('--bounds', nargs=4, type=float, metavar=('WEST', 'SOUTH', 'EAST', 'NORTH'), default=BOUNDS)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--refresh', action='store_true', help='Request a new extract from the provider')
    mode.add_argument('--from-json', type=Path, help='Import an existing response from the same bounded query')
    mode.add_argument('--rebuild', action='store_true', help='Regenerate the browser asset from the cached response')
    args = parser.parse_args()
    previous = json.loads(ASSET.read_bytes())['manifest'] if ASSET.exists() else None
    if not any((args.refresh, args.from_json, args.rebuild)) and previous and SOURCE.exists():
        print('Patna snapshot already cached. Use --refresh to fetch a new snapshot.')
        return
    extracted = datetime.now(timezone.utc).isoformat(timespec='seconds')
    if args.from_json:
        payload = args.from_json.read_bytes()
    elif SOURCE.exists() and not args.refresh:
        payload = gzip.decompress(SOURCE.read_bytes())
        if previous:
            args.bounds, args.provider, extracted = previous['bounds'], previous['providerUrl'], previous['extractedAt']
    else:
        url = f'{args.provider}?{urlencode({"data": query_for(args.bounds)})}'
        request = Request(url, headers={'User-Agent': 'INDRA-RESQVERSE/1.0 (bounded Patna study-area import)'})
        with urlopen(request, timeout=95) as response:
            payload = response.read(LIMIT + 1)
    if len(payload) > LIMIT:
        raise ValueError('OSM response exceeds the import size limit')
    asset = build(payload, args.bounds, args.provider, extracted)
    replace_file(SOURCE, gzip.compress(payload, compresslevel=9, mtime=0))
    replace_file(ASSET, json.dumps(asset, ensure_ascii=False, separators=(',', ':')).encode())
    print(json.dumps(asset['manifest'], indent=2))


if __name__ == '__main__':
    main()
