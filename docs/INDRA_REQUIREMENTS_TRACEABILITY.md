# INDRAM requirements traceability

Audit baseline: `main` at `70050c523f42504878e6a7dac6046289ce4f6ecd`; audit date 2026-12-25. Rows are scoped requirements, each with exactly one contract status. An existing screen or endpoint alone is not evidence of a complete workflow.

## Status totals

| Status | Count |
|---|---:|
| IMPLEMENTED_AND_VERIFIED | 24 |
| IMPLEMENTED_BUT_UNVERIFIED | 7 |
| PARTIALLY_IMPLEMENTED | 14 |
| DOCUMENTED_ONLY | 4 |
| NOT_IMPLEMENTED | 8 |
| BLOCKED_EXTERNAL_DEPENDENCY | 5 |
| NOT_APPLICABLE | 1 |
| **Total** | **63** |

## Requirement evidence

| ID | Requirement and evidence | Status |
|---|---|---|
| RQ-001 | Existing FastAPI modular monolith and route registration — `backend/app/main.py`, `backend/app/api/`. | IMPLEMENTED_AND_VERIFIED |
| RQ-002 | Auth token endpoint and protected operator surfaces — `backend/app/api/auth.py`, auth tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-003 | Teams and role-oriented assignment surface — `backend/app/api/teams.py`, backend test suite. | IMPLEMENTED_AND_VERIFIED |
| RQ-004 | Citizen report intake and tracking — `backend/app/api/reports.py`, report tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-005 | Strict CAP parsing including CAP 1.2 fixture tests — `backend/app/services/cap_parser.py`, `backend/tests/test_cap_parser.py`. | IMPLEMENTED_AND_VERIFIED |
| RQ-006 | SACHET poller ETag, persistence and failure handling tests — `backend/app/workers/sachet_poller.py`, `backend/tests/test_sachet_poller.py`. | IMPLEMENTED_AND_VERIFIED |
| RQ-007 | Event list, detail, review, claim, provenance and history APIs — `backend/app/api/events.py`. | IMPLEMENTED_AND_VERIFIED |
| RQ-008 | Event WebSocket surface — `backend/app/main.py` `/ws/events`. | IMPLEMENTED_AND_VERIFIED |
| RQ-009 | Audit endpoint and event audit storage — `backend/app/api/audit.py`, audit tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-010 | Media upload workflow and signed URL API — `backend/app/api/media.py`, media tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-011 | Provider health and normalized status surface — `backend/app/api/resqverse.py`, provider tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-012 | Source-driven GDACS records preserve source geometry and fields — `backend/app/services/resqverse_providers.py`, provider tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-013 | Source-driven USGS GeoJSON observations parse with source time and geometry — same provider module and tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-014 | Open-Meteo is forecast context and yields no alert records — provider implementation and live qualification. | IMPLEMENTED_AND_VERIFIED |
| RQ-015 | Cached Patna OSM data has reproducible manifest and tested importer — `scripts/fetch_patna_osm.py`, `data/geospatial/`, importer test. | IMPLEMENTED_AND_VERIFIED |
| RQ-016 | Patna Three.js scene renders mapped roads, water, bridges, buildings and facilities — `frontend/src/components/client-only/PatnaCityScene.tsx`, browser captures. | IMPLEMENTED_AND_VERIFIED |
| RQ-017 | A* uses the imported OSM graph and manual closure recalculates a route — RESQVERSE pathfinding tests and browser qualification. | IMPLEMENTED_AND_VERIFIED |
| RQ-018 | Flood and fire exercises are local scenario behavior with simulation labels — scenario tests and browser qualification. | IMPLEMENTED_AND_VERIFIED |
| RQ-019 | Live data and Scenario Lab do not share simulated events or closures — mode-separation test and browser check. | IMPLEMENTED_AND_VERIFIED |
| RQ-020 | 3D city, feed, planner and scenario views captured at 1440×900 and 1366×768 — `docs/resqverse-screenshots/`. | IMPLEMENTED_AND_VERIFIED |
| RQ-021 | SACHET polling can ingest CAP detail, but live RSS enumeration was HTML at audit time — poller code and recorded response probe. | IMPLEMENTED_BUT_UNVERIFIED |
| RQ-022 | Separate alert-engine REST, lifecycle and WebSocket exist; full process wiring is unverified and notifier/TTL tasks remain — `alert_engine/`, `docs/ALERT_ENGINE_REALITY_AUDIT.md`. | IMPLEMENTED_BUT_UNVERIFIED |
| RQ-023 | `GET /api/reports/recent` requires ANALYST, COMMANDER or ADMIN; anonymous and citizen/field roles are denied before querying. Authorized response and log minimization verified by `backend/tests/test_reports_recent_access.py`. | IMPLEMENTED_AND_VERIFIED |
| RQ-024 | Frozen artifact hashes are verified with manifest-aware LF/CRLF handling; tampering still fails. Cross-platform date formatting fixed in media and verification demo. Focused artifact/media/demo tests pass; two database-dependent integration cases remain blocked. | IMPLEMENTED_AND_VERIFIED |
| RQ-025 | Route graph exists, but real multi-unit allocation and operational dispatch are not verified — `frontend/src/components/resqverse/lib/pathfinding.ts`. | IMPLEMENTED_BUT_UNVERIFIED |
| RQ-026 | Compose declares PostgreSQL/PostGIS, Redis, Redpanda and SeaweedFS, but durable stack/recovery behavior was not qualified here — `docker-compose.yml`. | IMPLEMENTED_BUT_UNVERIFIED |
| RQ-027 | Current marker-excluded backend run: 1421 passed, 19 skipped, 672 deselected, 1 warning; the matched database-dependent cases remain blocked on unavailable PostgreSQL. | IMPLEMENTED_BUT_UNVERIFIED |
| RQ-028 | Health indicators exist but production monitoring and recovery objectives are not demonstrated — `backend/app/api/meta.py`, runtime setup. | IMPLEMENTED_BUT_UNVERIFIED |
| RQ-029 | Existing MapLibre and RESQVERSE geographic views provide a foundation, but nationwide operational coverage is incomplete — frontend map code and source registry. | PARTIALLY_IMPLEMENTED |
| RQ-030 | Detailed OSM twin covers a bounded central Patna study extent, not a verified municipal boundary or full city — cached OSM manifest. | PARTIALLY_IMPLEMENTED |
| RQ-031 | CAP, USGS, GDACS and forecast records are represented, but cross-source deduplication and common lifecycle need broader integration qualification — provider DTO and existing event system. | PARTIALLY_IMPLEMENTED |
| RQ-032 | Hazard categories and unknown-category handling exist; hazard-specific source coverage is incomplete — `frontend/.../hazards.ts`, provider mappings. | PARTIALLY_IMPLEMENTED |
| RQ-033 | Flood scenario exists as training behavior without validated physics or impact calibration — `frontend/.../floodModel.ts`. | PARTIALLY_IMPLEMENTED |
| RQ-034 | Fire scenario exists as a compact exercise without validated fire spread or exposure model — scenario library and tests. | PARTIALLY_IMPLEMENTED |
| RQ-035 | Earthquake observations are connected; earthquake training and structural-impact models are absent. | PARTIALLY_IMPLEMENTED |
| RQ-036 | Forecast context exists; official warning synthesis and warning-specific validation are absent. | PARTIALLY_IMPLEMENTED |
| RQ-037 | Facilities are mapped from OSM; completeness, service status, capacity and authoritative validation are absent. | PARTIALLY_IMPLEMENTED |
| RQ-038 | Roads can be closed by an operator in a scenario; verified live closure feeds are absent. | PARTIALLY_IMPLEMENTED |
| RQ-039 | One SIM UNIT can be demonstrated; multi-unit assignment, capacity constraints and allocation objective are absent. | PARTIALLY_IMPLEMENTED |
| RQ-040 | A* route recalculation works; measured travel times and live traffic are not established. | PARTIALLY_IMPLEMENTED |
| RQ-041 | Source times and health are surfaced; service-level freshness policy and stale-data UX need cross-provider qualification. | PARTIALLY_IMPLEMENTED |
| RQ-042 | Existing data governance, audit and role controls are foundations; end-to-end privacy, retention and operator threat model are incomplete. | PARTIALLY_IMPLEMENTED |
| RQ-043 | Existing `docs/ARCHITECTURE.md` and backend/frontend handover documents describe architecture but predate the current full integration and use INDRA legacy name. | DOCUMENTED_ONLY |
| RQ-044 | Saba specifications describe DPDP, field/offline, interoperability and sensor fusion goals; documents are not proof of implementation. | DOCUMENTED_ONLY |
| RQ-045 | Existing demo runbook and SIH evaluation matrix describe planned demonstration and targets, not current acceptance evidence. | DOCUMENTED_ONLY |
| RQ-046 | Alert-engine reality audit records intended notification behavior, including unfinished webhook, email, HMAC and expiry work. | DOCUMENTED_ONLY |
| RQ-047 | Native citizen mobile application and push notification workflow. No corresponding application is present in the audited repository. | NOT_IMPLEMENTED |
| RQ-048 | Field responder mobile/offline sync and secure field feedback lifecycle. | NOT_IMPLEMENTED |
| RQ-049 | Validated multi-hazard physical modelling and uncertainty assessment for operational use. | NOT_IMPLEMENTED |
| RQ-050 | Population, infrastructure vulnerability and scientifically validated impact estimation. | NOT_IMPLEMENTED |
| RQ-051 | Multi-agent rescue resource allocation with team/vehicle capacities and explainable objective. | NOT_IMPLEMENTED |
| RQ-052 | Approved command workflow for real dispatch with auditable agency integration. | NOT_IMPLEMENTED |
| RQ-053 | Independent production availability, restore, disaster recovery and load qualification. | NOT_IMPLEMENTED |
| RQ-054 | Verified national incident coverage and maintained multi-city OSM/elevation catalogue. | NOT_IMPLEMENTED |
| RQ-055 | Direct IMD connector — credentials or documented access were unavailable; UI/source state must remain `NEEDS_CREDENTIALS`. | BLOCKED_EXTERNAL_DEPENDENCY |
| RQ-056 | NASA FIRMS satellite hotspot connector — MAP_KEY/access not available; preserve `NEEDS_CREDENTIALS`. | BLOCKED_EXTERNAL_DEPENDENCY |
| RQ-057 | National SACHET RSS index — observed response was HTML despite XML Accept headers; upstream needs a compatible machine index or documented feed URL. | BLOCKED_EXTERNAL_DEPENDENCY |
| RQ-058 | CWC machine connector — no documented permitted machine endpoint was present in this checkout. | BLOCKED_EXTERNAL_DEPENDENCY |
| RQ-059 | INCOIS and NCS machine connectors — no documented supported API contract or access was present; official references remain links only. | BLOCKED_EXTERNAL_DEPENDENCY |
| RQ-060 | Automatic real-world dispatch is outside Target A training and demonstration scope. Target B requires a separate authorization and agency integration decision. | NOT_APPLICABLE |
| RQ-061 | Visible frontend product copy uses INDRAM; metadata title and description use the exact expansion “Intelligent National Disaster & Weather Platform.” Technical identifiers, API paths, database names and migration IDs remain unchanged. | IMPLEMENTED_AND_VERIFIED |
| RQ-062 | Version 1.0 canonical hazard event contract preserves source record, native type/category, source severity label, distinct timestamps, data class, freshness, source geometry/null, confidence meaning and review state — `backend/app/schemas/disaster_event.py`, provider/CAP tests. | IMPLEMENTED_AND_VERIFIED |
| RQ-063 | Protected GDACS/USGS source-candidate intake stores a versioned source receipt as PENDING_HUMAN_REVIEW in the existing `verified_events` lifecycle, with audit entry and provider/record idempotency. The existing RESQVERSE detail UI exposes the action only to ANALYST/COMMANDER/ADMIN. Unit-tested with fake persistence; real signed database/API flow is not yet qualified. | IMPLEMENTED_BUT_UNVERIFIED |

## Qualification evidence boundaries

Current evidence: RESQVERSE frontend unit tests **12 passed**; focused Phase 1 backend slice **48 passed, 1 skipped**; full backend command with `PYTHONUTF8=1` and `-m "not integration and not network and not objectstore"` **1421 passed, 19 skipped, 672 deselected, 1 warning**. The matched regression subset returned **131 passed, 4 skipped, 2 PostgreSQL connection errors**; its previously matched 40 failures are no longer present. The new review intake endpoint has mocked-persistence tests only. Fresh production-browser smoke at 1440x900 and 1366x768 verified cached WebGL2 city rendering, branding, attribution and no page errors. It did not verify live providers, signed-in submission or the guided demo.

Reclassify a row only with new path-specific evidence, an executed test or browser check where the requirement is visual, and an explicit record in the acceptance plan. Product name changes do not authorize path, API or database changes.
