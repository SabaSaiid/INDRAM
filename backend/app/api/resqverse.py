"""Read-only hazard snapshot for the existing INDRA API."""

import asyncio
import json
import logging
from dataclasses import asdict
from datetime import timedelta
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import TokenData, require_roles
from app.models.enums import AuditAction, EventType, Quadrant, ReviewStatus, Severity, Verdict
from app.services import audit
from app.services import clock
from app.schemas.disaster_event import HazardSnapshotV1, canonical_event
from app.services.resqverse_events import Scope, cap_records, event_freshness, local_focus, match_scope
from app.services.resqverse_providers import PUBLIC, SOURCES, ReadResult, cache_status

router = APIRouter(prefix='/api/resqverse', tags=['RESQVERSE'])
logger = logging.getLogger(__name__)


class QueueSourceCandidateRequest(BaseModel):
    provider: Literal['gdacs', 'usgs']
    record_id: str = Field(min_length=1, max_length=180)


async def read_sachet(db, now):
    settings = get_settings()
    disabled = not settings.SACHET_POLLER_ENABLED
    if disabled:
        return ReadResult(), 'NOT_CONFIGURED', None, 'The existing SACHET poller is disabled.'
    try:
        async with asyncio.timeout(6):
            heartbeat = (await db.execute(text("""
                SELECT last_success_at, last_error, consecutive_failures, items_last_tick
                FROM feed_status WHERE feed = 'sachet'
            """))).mappings().first()
            rows = (await db.execute(text("""
                SELECT identifier, sender, status, msg_type, category, event, urgency,
                       raw_severity, certainty, sent_at, feed_published_at, effective_at, onset_at,
                       expires_at, headline, description, area_desc, district_codes, fetched_at,
                       polygon_thinned, CASE WHEN ST_IsValid(area_polygon) THEN ST_AsGeoJSON(area_polygon, 12) END AS geometry,
                       resqverse_cap
                FROM agency_alerts
                WHERE (COALESCE(sent_at, fetched_at) >= :cutoff OR expires_at > :now)
                ORDER BY COALESCE(sent_at, fetched_at) DESC LIMIT 2000
            """), {'cutoff': now - timedelta(days=30), 'now': now})).mappings().all()
    except Exception as error:
        logger.warning('RESQVERSE SACHET read unavailable: %s', type(error).__name__)
        return ReadResult(), 'UNAVAILABLE', None, 'INDRAM could not read the SACHET warning store or heartbeat.'
    heartbeat = heartbeat or {}
    last = heartbeat.get('last_success_at')
    error = 'The last SACHET fetch failed.' if heartbeat.get('consecutive_failures') else None
    if error and heartbeat.get('last_error') == 'SACHET RSS endpoint returned HTML in place of XML':
        error = 'SACHET returned a web page for its RSS URL. Machine-readable alerts are unavailable.'
    status = cache_status(last, error, settings.SACHET_POLL_INTERVAL_SECONDS, now)
    events = list(cap_records(rows, now, settings.SACHET_CAP_URL))
    times = [row.get('feed_published_at') or row.get('sent_at') for row in rows]
    source_updated = max((value for value in times if value), default=None)
    note = 'Stored CAP read reached the 2,000-record limit.' if len(rows) == 2000 else None
    return ReadResult(events, len(rows), note=note, updated=source_updated), status, last, error


def display_time(event):
    return event.observed_at or event.issued_at or event.source_updated_at or event.valid_from or event.fetched_at


@router.get('/hazards', response_model=HazardSnapshotV1)
async def hazard_snapshot(scope: Scope = 'patna', days: Literal['1', '7', '30'] = '7', db=Depends(get_db)):
    now = clock.now()
    days = int(days)
    keys = ['sachet', *PUBLIC]
    fetched = await asyncio.gather(read_sachet(db, now), *(source.get() for source in PUBLIC.values()))
    available = dict(zip(keys, fetched))
    events = []
    sources = []
    forecast = None
    for source_id, (title, url, coverage) in SOURCES.items():
        result, status, last, error = available.get(source_id, (ReadResult(),
            'NEEDS_CREDENTIALS' if source_id in ('imd', 'firms') else 'NOT_CONFIGURED', None, None))
        matched = []
        for event in result.events:
            if display_time(event) < now - timedelta(days=days) and not (event.valid_until and event.valid_until > now):
                continue
            scope_match = match_scope(event, scope)
            if scope_match:
                reason, distance = scope_match
                freshness = event_freshness(event, status, now)
                legacy_view = asdict(event)
                legacy_view.pop('source_record', None)
                matched.append({**legacy_view, 'source_name': title, 'freshness': freshness,
                                'scope_reason': reason, 'distance_km': distance, 'map_focus': local_focus(event.geometry),
                                'canonical': canonical_event(event, freshness=freshness,
                                                             scope_reason=reason, distance_km=distance)})
        if status == 'CONNECTED' and not matched and not result.context:
            status = 'CONNECTED_NO_MATCHING_EVENTS'
        source_updated = result.updated or max((display_time(event) for event in result.events), default=None)
        sources.append({'id': source_id, 'name': title, 'url': url, 'coverage': coverage, 'status': status,
                        'last_success_at': last, 'source_updated_at': source_updated, 'returned': result.returned if last else None,
                        'matched': len(matched) if last else None, 'error': error, 'note': result.note,
                        'reference_only': source_id in ('cwc', 'incois', 'ncs')})
        events.extend(matched)
        if result.context:
            forecast = {**result.context, 'status': status}
    events.sort(key=lambda event: event['observed_at'] or event['issued_at'] or event['source_updated_at'] or event['fetched_at'], reverse=True)
    return {'events': events[:300], 'events_matched': len(events), 'sources': sources, 'forecast': forecast,
            'scope': scope, 'days': days, 'generated_at': clock.now()}


@router.post('/review-queue')
async def queue_source_candidate(
    body: QueueSourceCandidateRequest,
    operator: TokenData = Depends(require_roles('ANALYST', 'COMMANDER', 'ADMIN')),
    db=Depends(get_db),
):
    """Copy one provider-backed GDACS/USGS observation into human review.

    The client supplies only a provider and native record id. Payload, geometry,
    source timestamps, and data class are resolved from the server's bounded
    provider cache. The inserted event is always pending and unconfirmed.
    """
    cached = PUBLIC.get(body.provider)
    if cached is None:
        raise HTTPException(status_code=400, detail='Provider is not eligible for review intake')
    result, source_status, _, _ = await cached.get()
    candidate = next((item for item in result.events if item.source_record_id == body.record_id), None)
    if candidate is None:
        if source_status in ('UNAVAILABLE', 'ERROR', 'NOT_CONFIGURED'):
            raise HTTPException(status_code=503, detail=f'{body.provider.upper()} source is unavailable')
        raise HTTPException(status_code=404, detail='Source record is not in the current provider result')

    now = clock.now()
    freshness = event_freshness(candidate, source_status, now)
    contract = canonical_event(candidate, freshness=freshness, review_state='pending_human_review')
    receipt = {
        'canonical_event': contract,
        'source_review': {
            'state': 'pending_human_review',
            'created_by': operator.operator_id or operator.sub,
            'created_at': now.isoformat(),
            'note': 'Provider record queued for human review. Confidence and platform severity are not assessed.',
            'legacy_schema_severity_placeholder': 'ADVISORY',
        },
    }

    event_uuid = str(uuid4())
    event_code = None
    geometry = candidate.geometry or {}
    point = geometry.get('coordinates') if geometry.get('type') == 'Point' else None
    polygon = geometry if geometry.get('type') == 'Polygon' else None
    try:
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext('resqverse-source-review')::bigint)"))
        existing = (await db.execute(text("""
            SELECT id, event_code, CAST(review_status AS text)
            FROM verified_events
            WHERE verification_receipt->'canonical_event'->'source'->>'provider' = :provider
              AND verification_receipt->'canonical_event'->'source'->>'record_id' = :record_id
            LIMIT 1
        """), {'provider': body.provider, 'record_id': candidate.source_record_id})).first()
        if existing:
            await db.rollback()
            return {'created': False, 'event_id': str(existing[0]), 'event_code': existing[1],
                    'review_status': existing[2], 'source_id': candidate.id}

        from app.services.pipeline import _next_event_code

        event_code = await _next_event_code(db)
        await db.execute(text("""
            INSERT INTO verified_events
                (id, event_code, event_type, severity, confidence_score, review_status,
                 quadrant, impact_radius_km, center_point, boundary_polygon,
                 verification_receipt, hazard_family, verdict, verified_at, updated_at)
            VALUES
                (CAST(:id AS uuid), :event_code, CAST(:event_type AS event_type_enum),
                 CAST(:severity AS severity_enum), 0.0,
                 CAST(:review_status AS review_status_enum), CAST(:quadrant AS quadrant_enum),
                 NULL,
                 CASE WHEN :has_point THEN ST_SetSRID(ST_MakePoint(:lng, :lat), 4326) ELSE NULL END,
                 CASE WHEN :boundary_geojson IS NULL THEN NULL
                      ELSE CAST(ST_SetSRID(ST_GeomFromGeoJSON(:boundary_geojson), 4326)
                                AS geometry(POLYGON, 4326)) END,
                 CAST(:receipt AS jsonb), NULL, CAST(:verdict AS verdict_enum), :now, :now)
        """), {
            'id': event_uuid, 'event_code': event_code,
            'event_type': EventType.UNCLASSIFIED.value, 'severity': Severity.ADVISORY.value,
            'review_status': ReviewStatus.PENDING_HUMAN_REVIEW.value,
            'quadrant': Quadrant.UNVERIFIED_THREAT.value, 'verdict': Verdict.UNCONFIRMED.value,
            'has_point': bool(point), 'lng': point[0] if point else None, 'lat': point[1] if point else None,
            'boundary_geojson': json.dumps(polygon) if polygon else None,
            'receipt': json.dumps(receipt), 'now': now,
        })
        await audit.record(
            db,
            event_id=event_uuid,
            operator_id=operator.operator_id or operator.sub,
            action=AuditAction.ESCALATE,
            reason='External provider observation queued for human review',
            details={'provider': body.provider, 'record_id': candidate.source_record_id,
                     'data_class': candidate.data_class, 'freshness': freshness},
        )
        await db.commit()
    except HTTPException:
        await db.rollback()
        raise
    except Exception as error:
        await db.rollback()
        logger.warning('Provider review intake failed (%s)', type(error).__name__)
        raise HTTPException(status_code=503, detail='Source candidate could not be added to the review queue') from error

    logger.info('Provider candidate queued for review by %s (%s)', operator.operator_id or operator.sub, body.provider)
    return {'created': True, 'event_id': event_uuid, 'event_code': event_code,
            'review_status': ReviewStatus.PENDING_HUMAN_REVIEW.value,
            'source_id': candidate.id, 'data_class': candidate.data_class,
            'freshness': freshness, 'geometry_saved': bool(point or polygon)}
