"""Versioned public contract shared by hazard feeds and review intake."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from app.services.resqverse_events import HazardEvent

SchemaVersion = Literal["1.0"]
HazardCategory = Literal[
    "flood", "severe_weather", "cyclone", "earthquake", "fire_hotspot",
    "landslide", "tsunami", "drought_heat", "lightning",
    "industrial_infrastructure", "other",
]
DataClass = Literal[
    "official_alert", "observation", "forecast", "satellite_detection", "model_derived",
]
ReviewState = Literal["not_queued", "pending_human_review", "human_approved", "rejected"]


class EventSourceV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str
    record_id: str
    url: str | None
    original_event_type: str | None
    original_category: str | None
    source_severity: str | None
    source_urgency: str | None
    source_certainty: str | None
    metadata: dict[str, Any]
    record: dict[str, Any]


class EventTimestampsV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    issued_at: datetime | None
    observed_at: datetime | None
    source_updated_at: datetime | None
    valid_from: datetime | None
    valid_until: datetime | None
    retrieved_at: datetime


class AssessmentV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: float | str | None
    meaning: str


class DisasterEventV1(BaseModel):
    """Canonical event with source meaning kept separate from platform review."""

    model_config = ConfigDict(extra="forbid")

    schema_version: SchemaVersion = "1.0"
    id: str
    title: str
    description: str | None
    hazard_category: HazardCategory
    data_class: DataClass
    source: EventSourceV1
    timestamps: EventTimestampsV1
    geometry: dict[str, Any] | None
    geometry_crs: Literal["EPSG:4326"] | None
    geometry_note: str | None
    area_name: str | None
    confidence: AssessmentV1
    severity: AssessmentV1
    review_state: ReviewState
    freshness: Literal["fresh", "aging", "stale", "unknown"]
    scope_reason: str | None = None
    distance_km: float | None = None


class HazardSnapshotEventV1(BaseModel):
    """Backward-compatible hazard feed row with a typed canonical member."""

    model_config = ConfigDict(extra="allow")

    canonical: DisasterEventV1


class HazardSnapshotV1(BaseModel):
    """Typed response envelope for the additive RESQVERSE hazard contract."""

    model_config = ConfigDict(extra="forbid")

    events: list[HazardSnapshotEventV1]
    events_matched: int
    sources: list[dict[str, Any]]
    forecast: dict[str, Any] | None
    scope: str
    days: int
    generated_at: datetime


def hazard_category(value: str) -> HazardCategory:
    if value in {"flood", "severe_weather", "cyclone", "earthquake", "fire_hotspot", "landslide", "tsunami", "lightning"}:
        return value  # type: ignore[return-value]
    if value in {"drought", "heatwave"}:
        return "drought_heat"
    if value in {"industrial", "infrastructure"}:
        return "industrial_infrastructure"
    return "other"


def canonical_event(
    event: HazardEvent,
    *,
    freshness: Literal["fresh", "aging", "stale", "unknown"],
    review_state: ReviewState = "not_queued",
    scope_reason: str | None = None,
    distance_km: float | None = None,
) -> dict[str, Any]:
    contract = DisasterEventV1(
        id=event.id,
        title=event.title,
        description=event.description,
        hazard_category=hazard_category(event.hazard_type),
        data_class=event.data_class,
        source=EventSourceV1(
            provider=event.source_id,
            record_id=event.source_record_id,
            url=event.source_url,
            original_event_type=event.original_event_type,
            original_category=event.original_category,
            source_severity=event.source_severity,
            source_urgency=event.source_urgency,
            source_certainty=event.source_certainty,
            metadata=event.metadata,
            record=event.source_record,
        ),
        timestamps=EventTimestampsV1(
            issued_at=event.issued_at,
            observed_at=event.observed_at,
            source_updated_at=event.source_updated_at,
            valid_from=event.valid_from,
            valid_until=event.valid_until,
            retrieved_at=event.fetched_at,
        ),
        geometry=event.geometry,
        geometry_crs="EPSG:4326" if event.geometry else None,
        geometry_note=event.geometry_note,
        area_name=event.area_name,
        confidence=AssessmentV1(value=None, meaning="not assessed by the source or platform"),
        severity=AssessmentV1(
            value=event.source_severity,
            meaning="source supplied label; not a platform severity assessment"
            if event.source_severity else "not assessed",
        ),
        review_state=review_state,
        freshness=freshness,
        scope_reason=scope_reason,
        distance_km=distance_km,
    )
    return contract.model_dump(mode="json")


def sync_review_state(receipt: dict[str, Any], platform_status: str) -> dict[str, Any]:
    """Keep the additive contract view aligned with the legacy review column."""
    states = {
        "PENDING_HUMAN_REVIEW": "pending_human_review",
        "QUARANTINED": "pending_human_review",
        "HUMAN_APPROVED": "human_approved",
        "REJECTED": "rejected",
    }
    event = receipt.get("canonical_event")
    state = states.get(platform_status)
    if state and isinstance(event, dict) and event.get("schema_version") == "1.0":
        event["review_state"] = state
    return receipt
