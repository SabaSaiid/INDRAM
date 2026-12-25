import gzip
import json
import runpy
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest

from app.core.security import create_access_token
from app.services import resqverse_providers as providers
from app.services.cap_parser import parse_cap_alert
from app.services.resqverse_events import (
    PATNA_CENTER, HazardEvent, cap_records, clean_geometry, event_freshness, match_scope,
)
from app.schemas.disaster_event import canonical_event, sync_review_state

FIXTURES = Path(__file__).parent / 'fixtures/resqverse'
ROOT = Path(__file__).resolve().parents[2]
NOW = datetime(2026, 12, 25, 7, 30, tzinfo=timezone.utc)


def provider_fixture(source):
    return json.loads((FIXTURES / f'{source}-2026-12-25.json').read_bytes())


def cap_xml(area='', event='Unmapped test type', extra=''):
    return f'''<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>rp-test</identifier>
    <sender>agency.example</sender><sent>2026-12-25T07:00:00Z</sent><status>Actual</status><msgType>Alert</msgType>
    <scope>Public</scope>{extra}<info><event>{event}</event><category>Other</category><severity>Unknown</severity>
    <area><areaDesc>Patna, Bihar</areaDesc>{area}</area></info></alert>'''.encode()


def cap_row(alert, **changes):
    return dict(identifier=alert.identifier, status=alert.status, msg_type=alert.msg_type, sent_at=alert.sent_at,
                fetched_at=NOW, sender=alert.sender, event=alert.event, category=alert.category,
                area_desc=alert.area_desc, raw_severity=alert.raw_severity, resqverse_cap=alert.resqverse_cap, **changes)


def test_cap_inline_polygon_and_circle_preserve_source_geometry():
    alert = parse_cap_alert(cap_xml('<polygon>25.61,85.16 25.64,85.16 25.64,85.18 25.61,85.16</polygon>'
                                  '<circle>25.62,85.17 1</circle>'))
    geometry = alert.resqverse_cap['geometry']
    assert geometry['type'] == 'GeometryCollection'
    assert geometry['geometries'][0]['coordinates'][0][0] == [85.16, 25.61]
    assert len(geometry['geometries'][1]['coordinates'][0]) == 97
    assert alert.resqverse_cap['circles'] == [{'centre': [85.17, 25.62], 'radius_km': 1}]
    [event] = cap_records([cap_row(alert)], NOW, 'https://example.org/cap')
    assert match_scope(event, 'patna')[1] == 0


def test_district_only_unknown_and_malformed_stay_in_feed_without_shape():
    alert = parse_cap_alert(cap_xml('<polygon>bogus 1,2 3,4 1,2</polygon>'))
    [event] = cap_records([cap_row(alert, district_codes=['test'])], NOW, 'https://example.org/cap')
    assert event.hazard_type == 'other'
    assert event.original_event_type == 'Unmapped test type'
    assert event.geometry is None and event.geometry_note
    assert match_scope(event, 'patna') is None
    assert match_scope(event, 'region')[0].startswith('Patna district')


def test_cap_expiration_cancellation_and_deduplication():
    alert = parse_cap_alert(cap_xml(event='Flood warning'))
    current = cap_row(alert, expires_at=NOW + timedelta(hours=1))
    expired = {**current, 'expires_at': NOW}
    cancel = {**current, 'identifier': 'c1', 'msg_type': 'Cancel', 'resqverse_cap': {'scope': 'Public',
              'references': [['agency.example', alert.identifier, '2026-12-25T07:00:00Z']]}}
    assert len(list(cap_records([current, current], NOW, 'https://example.org/cap'))) == 1
    assert not list(cap_records([expired, current, cancel], NOW, 'https://example.org/cap'))
    assert not list(cap_records([expired], NOW, 'https://example.org/cap'))


def test_provider_fixtures_preserve_gdacs_and_usgs_fields():
    gdacs = providers.gdacs_event(provider_fixture('gdacs')['features'][0], NOW)
    assert gdacs.id == 'gdacs:DR:1018545' and gdacs.hazard_type == 'drought'
    assert gdacs.source_severity == 'Orange' and gdacs.geometry['type'] == 'Point'
    assert gdacs.data_class == 'model_derived' and gdacs.source_url.startswith('https://www.gdacs.org/')
    assert match_scope(gdacs, 'patna') is None and match_scope(gdacs, 'global')
    usgs = providers.usgs_event(provider_fixture('usgs')['features'][0], NOW)
    assert usgs.id == 'usgs:us7000u8c3' and usgs.data_class == 'observation'
    assert usgs.geometry == {'type': 'Point', 'coordinates': [76.39, 32.3667]}
    assert usgs.source_record['id'] == 'us7000u8c3'
    assert usgs.metadata['depth_km'] == 10 and usgs.metadata['review_status'] == 'reviewed'
    assert match_scope(usgs, 'patna') is None and match_scope(usgs, 'india')


def test_canonical_event_v1_keeps_source_semantics_and_unknown_category():
    event = HazardEvent(
        'vendor:new-1', 'vendor', 'new-1', 'unmapped-vendor-label', 'observation', 'Unmapped event', NOW,
        geometry=None, source_severity='unknown', original_event_type='NEW-X',
        observed_at=NOW, source_record={'id': 'new-1', 'opaque': {'value': 4}},
    )
    contract = canonical_event(event, freshness='fresh')
    assert contract['schema_version'] == '1.0'
    assert contract['hazard_category'] == 'other'
    assert contract['geometry'] is None and contract['geometry_crs'] is None
    assert contract['timestamps']['observed_at'] == NOW.isoformat().replace('+00:00', 'Z')
    assert contract['confidence'] == {'value': None, 'meaning': 'not assessed by the source or platform'}
    assert contract['severity']['value'] == 'unknown'
    assert contract['source']['record'] == {'id': 'new-1', 'opaque': {'value': 4}}


def test_canonical_review_state_follows_existing_human_review_decisions():
    receipt = {'canonical_event': {'schema_version': '1.0', 'review_state': 'pending_human_review'}}
    assert sync_review_state(receipt, 'HUMAN_APPROVED')['canonical_event']['review_state'] == 'human_approved'
    assert sync_review_state(receipt, 'REJECTED')['canonical_event']['review_state'] == 'rejected'
    assert sync_review_state(receipt, 'PENDING_HUMAN_REVIEW')['canonical_event']['review_state'] == 'pending_human_review'


def test_hazard_feed_openapi_exposes_versioned_canonical_contract():
    from app.main import app

    schema = app.openapi()
    path_schema = schema['paths']['/api/resqverse/hazards']['get']['responses']['200']['content']['application/json']['schema']
    envelope = schema['components']['schemas'][path_schema['$ref'].split('/')[-1]]
    event_items = envelope['properties']['events']['items']
    event_schema = schema['components']['schemas'][event_items['$ref'].split('/')[-1]]
    assert '$ref' in event_schema['properties']['canonical']
    canonical = schema['components']['schemas'][event_schema['properties']['canonical']['$ref'].split('/')[-1]]
    assert canonical['properties']['schema_version']['const'] == '1.0'
    assert {'geometry', 'data_class', 'timestamps', 'confidence', 'review_state'} <= set(canonical['properties'])


class _FakeResult:
    def __init__(self, row=None):
        self.row = row

    def first(self):
        return self.row

    def scalar(self):
        return 0


class _FakeDb:
    def __init__(self, existing=None):
        self.existing = existing
        self.calls = []
        self.committed = False
        self.rolled_back = False

    async def execute(self, query, params=None):
        sql = str(query)
        self.calls.append((sql, params or {}))
        if 'FROM verified_events' in sql and 'canonical_event' in sql:
            return _FakeResult(self.existing)
        return _FakeResult()

    async def commit(self):
        self.committed = True

    async def rollback(self):
        self.rolled_back = True


@pytest.mark.asyncio
async def test_gdacs_candidate_enters_existing_review_queue_without_inference(monkeypatch):
    from app.api import resqverse
    from app.core.security import TokenData

    event = providers.gdacs_event(provider_fixture('gdacs')['features'][0], NOW)

    class Cache:
        async def get(self):
            return providers.ReadResult(events=[event]), 'CONNECTED', NOW, None

    monkeypatch.setattr(resqverse, 'PUBLIC', {'gdacs': Cache()})
    audit_rows = []

    async def record(_db, **kwargs):
        audit_rows.append(kwargs)
        return {'logged_at': NOW}

    async def event_code(_db):
        return 'INDRA-20261225-001'

    monkeypatch.setattr('app.services.pipeline._next_event_code', event_code)
    monkeypatch.setattr(resqverse.audit, 'record', record)
    db = _FakeDb()
    result = await resqverse.queue_source_candidate(
        resqverse.QueueSourceCandidateRequest(provider='gdacs', record_id=event.source_record_id),
        TokenData(sub='analyst-a', role='ANALYST', agency='NDMA', operator_id='OP-A'),
        db,
    )
    insert = next(params for sql, params in db.calls if 'INSERT INTO verified_events' in sql)
    receipt = json.loads(insert['receipt'])
    assert result['created'] is True and result['review_status'] == 'PENDING_HUMAN_REVIEW'
    assert insert['event_type'] == 'UNCLASSIFIED' and insert['severity'] == 'ADVISORY'
    assert insert['review_status'] == 'PENDING_HUMAN_REVIEW' and insert['has_point'] is True
    assert receipt['canonical_event']['hazard_category'] == 'drought_heat'
    assert receipt['canonical_event']['geometry'] == event.geometry
    assert receipt['canonical_event']['confidence']['value'] is None
    assert audit_rows[0]['action'].value == 'ESCALATE'
    assert db.committed and not db.rolled_back


@pytest.mark.asyncio
async def test_existing_source_record_is_idempotent_and_not_reinserted(monkeypatch):
    from app.api import resqverse
    from app.core.security import TokenData

    event = providers.usgs_event(provider_fixture('usgs')['features'][0], NOW)

    class Cache:
        async def get(self):
            return providers.ReadResult(events=[event]), 'CONNECTED', NOW, None

    monkeypatch.setattr(resqverse, 'PUBLIC', {'usgs': Cache()})
    db = _FakeDb(existing=('event-1', 'INDRA-20261225-001', 'PENDING_HUMAN_REVIEW'))
    result = await resqverse.queue_source_candidate(
        resqverse.QueueSourceCandidateRequest(provider='usgs', record_id=event.source_record_id),
        TokenData(sub='analyst-a', role='ANALYST', agency='NDMA', operator_id='OP-A'),
        db,
    )
    assert result['created'] is False and result['event_id'] == 'event-1'
    assert not any('INSERT INTO verified_events' in sql for sql, _ in db.calls)
    assert not db.committed


@pytest.mark.asyncio
async def test_gdacs_pages_and_deduplicates(monkeypatch):
    item = provider_fixture('gdacs')['features'][0]
    pages = []

    async def read(_client, _url, params):
        pages.append(params['pageNumber'])
        return {'type': 'FeatureCollection', 'features': [item] * (100 if len(pages) == 1 else 1)}

    monkeypatch.setattr(providers, 'bounded_json', read)
    result = await providers.read_gdacs(None, NOW)
    assert pages == [1, 2] and len(result.events) == 1 and result.returned == 101


def test_freshness_scope_and_geometry_guards():
    lon, lat = PATNA_CENTER
    event = HazardEvent('test', 'usgs', 'test', 'earthquake', 'observation', 'test', NOW,
                        geometry=clean_geometry({'type': 'Point', 'coordinates': [lon + .5, lat]}), observed_at=NOW)
    assert match_scope(event, 'patna') is None
    assert match_scope(event, 'region')[1] > 30
    assert event_freshness(event, 'CONNECTED', NOW) == 'fresh'
    assert event_freshness(event, 'STALE', NOW) == 'stale'
    assert providers.cache_status(NOW - timedelta(hours=1), None, 300, NOW) == 'STALE'
    assert providers.cache_status(None, 'timeout', 300, NOW) == 'UNAVAILABLE'
    assert clean_geometry({'type': 'LineString', 'coordinates': [[lon, lat]]}) is None
    assert clean_geometry({'type': 'Polygon', 'coordinates': [[[0, 0], [0, 1], [2, 1], [1, 1]]]}) is None


@pytest.mark.asyncio
async def test_snapshot_reports_unavailable_credentials_and_reference_status(monkeypatch):
    from app.api import resqverse

    async def failed_sachet(_db, _now):
        return providers.ReadResult(), 'UNAVAILABLE', None, 'SACHET store unavailable'

    monkeypatch.setattr(resqverse, 'read_sachet', failed_sachet)
    monkeypatch.setattr(resqverse, 'PUBLIC', {})
    snapshot = await resqverse.hazard_snapshot('patna', '7', db=None)
    sources = {source['id']: source for source in snapshot['sources']}
    assert sources['imd']['status'] == sources['firms']['status'] == 'NEEDS_CREDENTIALS'
    assert all(sources[key]['reference_only'] for key in ('cwc', 'ncs', 'incois'))
    assert sources['sachet']['last_success_at'] is None and not snapshot['events']


@pytest.mark.asyncio
async def test_snapshot_adds_canonical_contract_without_changing_legacy_event_fields(monkeypatch):
    from app.api import resqverse

    event = providers.usgs_event(provider_fixture('usgs')['features'][0], NOW)

    async def no_sachet(_db, _now):
        return providers.ReadResult(), 'CONNECTED', NOW, None

    class Cache:
        def __init__(self, result):
            self.result = result

        async def get(self):
            return self.result, 'CONNECTED', NOW, None

    monkeypatch.setattr(resqverse, 'read_sachet', no_sachet)
    monkeypatch.setattr(resqverse, 'PUBLIC', {
        'gdacs': Cache(providers.ReadResult()),
        'usgs': Cache(providers.ReadResult(events=[event])),
        'open_meteo': Cache(providers.ReadResult()),
    })
    snapshot = await resqverse.hazard_snapshot('india', '7', db=None)
    [row] = [item for item in snapshot['events'] if item['id'] == event.id]
    assert row['source_record_id'] == event.source_record_id
    assert row['geometry'] == event.geometry and row['data_class'] == 'observation'
    assert 'source_record' not in row
    assert row['canonical']['source']['record']['id'] == event.source_record_id


@pytest.mark.asyncio
async def test_source_review_intake_rejects_unauthenticated_and_citizen_roles(monkeypatch):
    from app.main import app

    class Cache:
        looked_up = False

        async def get(self):
            self.looked_up = True
            raise AssertionError('unauthorized request reached provider lookup')

    cache = Cache()
    monkeypatch.setattr('app.api.resqverse.PUBLIC', {'usgs': cache})

    def headers(role):
        token = create_access_token({'sub': 'test-user', 'role': role, 'agency': 'TEST'})
        return {'Authorization': f'Bearer {token}'}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
        anonymous = await client.post('/api/resqverse/review-queue', json={'provider': 'usgs', 'record_id': 'us7000u8c3'})
        citizen = await client.post('/api/resqverse/review-queue', headers=headers('CITIZEN'),
                                    json={'provider': 'usgs', 'record_id': 'us7000u8c3'})
    assert anonymous.status_code == 401
    assert citizen.status_code == 403
    assert not cache.looked_up


def test_osm_manifest_reproduces_cached_source_and_named_layers():
    importer = runpy.run_path(str(ROOT / 'scripts/fetch_patna_osm.py'))
    snapshot = json.loads((ROOT / 'frontend/public/resqverse/patna.json').read_bytes())
    manifest = snapshot['manifest']
    raw = gzip.decompress((ROOT / 'data/geospatial/patna/overpass.json.gz').read_bytes())
    rebuilt = importer['build'](raw, manifest['bounds'], manifest['providerUrl'], manifest['extractedAt'])
    assert rebuilt == snapshot
    for layer, features in snapshot['layers'].items():
        assert len(features) == manifest['counts'][layer]
    assert any(item['tags'].get('name') == 'Ganga' and item['geometry']['type'] == 'Polygon' for item in snapshot['layers']['water'])
    assert any(item['id'] == 'way/28736903' and item['nodes'] for item in snapshot['layers']['bridges'])
    assert any(item['id'] == 'way/688919783' and item['tags']['amenity'] == 'hospital' for item in snapshot['layers']['facilities'])
