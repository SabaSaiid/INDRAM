# INDRAM architecture assessment

## Current system

The checked-out repository is a modular monolith. `backend/app/main.py` registers FastAPI routers and the `/ws/events` socket. Backend modules include ingestion workers, service logic, ORM models and Alembic migrations. PostgreSQL/PostGIS stores relational and geospatial records. Redis supplies cache/pubsub behavior. Redpanda carries streams such as `indra.raw.reports` and `indra.verified.events`. SeaweedFS supplies S3-compatible object storage. The Next.js 14 / React 18 frontend consumes APIs and uses MapLibre for maps and Three.js 0.170.0 for the RESQVERSE city scene. The `alert_engine/` package is a separate process with its own API, persistence and WebSocket. Compose lists the data services but does not launch the frontend or alert engine.

Current paths, topic names, database names, API payloads and migration history are compatibility contracts. The full name INDRAM is a product-label update; it is not a migration instruction. Preserve `indra_db`, `indra.*`, `backend/app`, `alert_engine`, existing `/api` paths and migration numbering. New docs and product copy use INDRAM. Keep historical source strings untouched unless a dedicated compatibility change is approved.

## Existing integration flow

```mermaid
flowchart LR
  CAP[SACHET CAP poller] --> API[FastAPI ingestion and event services]
  Reports[Citizen and official reports] --> API
  Weather[Open-Meteo and METAR workers] --> API
  Social[Optional Mastodon and news workers] --> API
  Public[GDACS and USGS RESQVERSE providers] --> API
  API --> PG[(PostgreSQL / PostGIS)]
  API <--> Redis[(Redis)]
  API <--> RP[(Redpanda)]
  API --> S3[(SeaweedFS S3 API)]
  API --> Web[Next.js shell, MapLibre and Three.js]
  API -. events .-> Engine[Separate alert-engine process]
```

The diagram shows code-level components and intended connections. It does not assert that all optional workers or the alert-engine process run in the default environment.

## Architecture decisions

1. **Extend the existing monolith first.** Current services already expose provider health, API contracts, persistence and test fixtures. A new microservice is not justified by this audit. Keep provider parsers isolated in service modules and orchestration in the existing API/worker boundary.
2. **Use one normalized hazard DTO at the RESQVERSE boundary.** Carry provider ID, native ID, category, data class, title, source-issued time, observation/model time, retrieval time, freshness, source URL, native geometry, and limitations. Preserve raw source payload safely for audit. Never infer geometry or stronger alert semantics during normalization.
3. **Separate records, official alerts, forecasts, observations, satellite detections, model-derived output and simulations.** Keep mode, provenance and data-class distinctions all the way through API, UI and export. Unknown categories remain `Other` with their original event string.
4. **Keep source adapters independently failing.** Per-source status is one of connected, connected with no matching records, stale, needs credentials, not configured, unavailable, or error. A provider failure does not erase another provider's valid records. Bound response size, timeout, pagination and parser expectations.
5. **Keep OSM assets offline-capable and versioned.** The extract manifest carries date, extract query, bounds, counts, source and licensing. Import from cached source bytes. Avoid unlicensed basemap or building tiles. Any added elevation or demographics require a separately identified and licensed source.
6. **Keep simulation local and reversible.** Scenario state does not mutate live events, live road state or provider records. Scenario outputs are named as simulated, include assumptions and are not validated impact estimates. Real response actions require a separate authorization design.
7. **No branding-only DB/API rename.** If identifiers must eventually change, define compatibility aliases, rollout order, mixed-version support, migration rollback, stream consumers and external consumer notice before implementation.

## Target architecture increments

- **Contracts:** shared typed source-health and hazard-event schema, documented versioning and fixture validation. Preserve existing API models during additive rollout.
- **Geospatial:** bounded region catalogue and import manifest, source-native event geometries, graph version references, OSM license records and explicit `study area` metadata.
- **Hazard methods:** per-hazard adapter and method registry. Each method states evidence, spatial resolution, uncertainty, validation status and prohibited interpretation. No one-model-fits-all module.
- **Response planning:** a graph service using verified OSM nodes/edges, configurable vehicle and route constraints, operator closure record, reproducible solver input, before/after result and human decision record. Scenario and live views use separate state stores.
- **User workflows:** existing shell hosts city twin, hazard feed, response planner, scenario lab and data sources. Future citizen and field tools use existing API and identity contracts only after privacy and offline design acceptance.
- **Operations:** deploy only measured needs. Add monitoring, backup/restore and disaster recovery controls around current data services before introducing service decomposition.

## Bottlenecks and decisions still needed

- Default provider behavior is constrained by external feed format and missing access. Verify official provider contracts before adding adapters.
- Windows artifact verification now normalizes CRLF only for JSON files under the artifact directory and only accepts the result when it equals the manifest digest. Media/demo day formatting uses portable date access. The matched current suite no longer has the 40 paired baseline failures; two database-dependent integration cases still fail to connect and are blocked.
- `GET /api/reports/recent` now has an ANALYST/COMMANDER/ADMIN boundary, authenticated frontend use and tests proving denial before query plus log minimization. Broader privacy, retention and deletion controls still need review.
- Hazard responses add a versioned canonical contract. GDACS/USGS records can be submitted by source ID through a protected route into the existing pending-review lifecycle. Persistence is unit-tested with a fake database only; validate against Postgres/PostGIS before calling it qualified.
- Separate alert-engine persistence, launch mode, auth boundaries, event contract and notification lifecycle need explicit operational integration acceptance.
- Compose data services alone do not establish a complete application deployment. Production topology, secrets, upgrades and recovery have no qualification evidence in this pass.
- Existing docs vary in date and claims. Keep this assessment as a dated audit and revise claims through evidence, not global find/replace.

## Safe migration sequence

1. Inventory consumers and capture current contracts and migration head.
2. Add contract fixtures and compatibility tests before changing producers.
3. Additive schema and DTO changes only, with explicit nullable/default behavior.
4. Deploy readers that accept old and new forms before producers emit the new form.
5. Backfill with provenance and integrity checks. Preserve historical identifiers.
6. Measure, roll back if thresholds fail, and remove compatibility only after consumer evidence.
7. Treat any external name or ID change as a versioned change. Keep product branding independent.

See the [source registry](INDRA_DATA_SOURCE_REGISTRY.md), [acceptance plan](INDRA_ACCEPTANCE_TEST_PLAN.md) and [risk register](INDRA_RISK_REGISTER.md) for gate details.
