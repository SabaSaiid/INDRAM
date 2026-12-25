# INDRAM master completion programme

**Intelligent National Disaster & Weather Platform**
Repository audit date: 2026-12-25
Scope: audited programme plus the INDRAM Phase 1 implementation and qualification record; see `docs/INDRAM_IMPLEMENTATION_STATUS.md`.

## Product direction and compatibility

INDRAM turns fragmented information into attributable disaster intelligence and decision support. Its intended flow is ingestion, normalization, verification, geospatial analysis, hazard assessment, response planning, field feedback, and accountable command. RESQVERSE is the immersive operations subsystem. Patna is the first detailed city twin within a wider national operating picture.

Use **INDRAM** for new product-facing language, requirements, diagrams, UI labels, and Codex handoffs. The full name remains **Intelligent National Disaster & Weather Platform**. Preserve historical INDRA material as historical evidence. Keep existing paths, Python packages, API fields, database identifiers, migration history, environment names, event codes, topic names, and object-store buckets compatible. Examples include `indra_db`, `indra.*` streams, `/api`, `backend/app`, and `alert_engine`. Any future compatibility migration needs a separately reviewed API/schema plan, dual-read or dual-write strategy where applicable, rollback steps, and consumer inventory. The required `INDRA_*` document filenames are contract paths and do not change the current brand.

## Baseline and preservation record

- Phase 1 baseline: branch `main`, commit `70050c523f42504878e6a7dac6046289ce4f6ecd`, tracking `origin/main`. The implementation was checkpointed on `feature/indram-cd-handoff`.
- At audit start the tree already contained 20 modified tracked paths and 21 untracked paths, including RESQVERSE backend, OSM assets, tests, frontend and screenshots. Those changes were preserved. Phase 1 work continued in the same checkout; it added a schema module, additive response contract and protected source-review route without a database migration.
- No `AGENTS.md` was present at the repository root. No local `INDRAM-main.zip` was found. No baseline archive comparisons or claims are made.
- Stack evidence shows a FastAPI modular monolith with PostgreSQL/PostGIS, Redis, Redpanda, SeaweedFS, and a Next.js 14 / React 18 frontend using MapLibre and Three.js 0.170.0. Current Compose starts the data services, not the frontend or the separate alert-engine process.
- Existing migrations through `0024_resqverse_cap` and existing API modules are retained. Current API and event surfaces include reports, events, review, audit, auth, media, teams, stations, geo, alerts, RESQVERSE, `/ws/events`, and alert-engine APIs on its separate port.
- Visible frontend product copy and metadata use INDRAM and the exact full name. The RESQVERSE subsystem name remains. No technical identifiers or compatibility paths were renamed; presentation updates are included in the handoff checkpoint.

See [requirements traceability](INDRA_REQUIREMENTS_TRACEABILITY.md), [gap analysis](INDRA_GAP_ANALYSIS.md), and [architecture assessment](INDRA_ARCHITECTURE_ASSESSMENT.md) for scoped evidence and boundaries.

## Audited product shape

```mermaid
flowchart LR
  Sources[Official feeds, public APIs, citizen reports, sensors] --> Ingest[Existing FastAPI pollers and intake]
  Ingest --> Bus[Redpanda and persistence]
  Bus --> Intelligence[Normalize, classify, deduplicate, review, provenance]
  Intelligence --> APIs[Existing REST and WebSocket APIs]
  APIs --> Twin[INDRAM national picture and RESQVERSE Patna twin]
  APIs --> Plan[Human-reviewed response planning]
  Plan --> Field[Future authorized field workflows]
  Sources -. health, timestamps, licensing .-> Governance[Audit, privacy, source governance]
  Ingest -.-> Governance
  Plan -. approval and action record .-> Governance
```

This is a target-flow view assembled from current modules and explicit future work. It is not a claim that each connection is production-ready.

## Evidence snapshot

| Area | Audit evidence | Qualification |
|---|---|---|
| Patna geography and 3D | Cached bounded OSM asset records a 2026-12-25 snapshot, 2,790 road ways, 119 road ways tagged as bridges, 38 water features, 724 building footprints, 91 mapped facilities, 72 rail ways and 40 parks/grounds. Three.js scene and browser captures were inspected at 1440×900 and 1366×768. | Coverage is central Patna study area, not a municipal boundary or complete city inventory. Building heights can be estimated display values. OSM attribution and ODbL apply. |
| Hazards | Live qualification queried GDACS, USGS and Open-Meteo. GDACS returned five records, USGS 24 India-region M3+ records with four matching India, Open-Meteo returned forecast context and zero alerts. | Counts are time-specific observations from 2026-12-25, not stable service guarantees. Do not replay or label these as current without a new request. |
| SACHET | National RSS URL responded HTTP 200 as `text/html` for both default and explicit XML Accept headers. Strict ingestion correctly reports `UNAVAILABLE`. An official CAP detail URL responded `text/xml` and parsed as CAP 1.2. | The RSS/index response and record-detail response have different behavior. Do not loosen validation or claim working feed enumeration. |
| Historical tests | The earlier qualification recorded 349 targeted backend passes, 59 focused RESQVERSE/CAP/poller passes and 12 frontend RESQVERSE passes. Prior lint/typecheck/build and two-size browser evidence is retained as historical evidence. | The old paired run had 40 failures on both baseline and current worktree before Phase 1 fixes. |
| Phase 1 contract/privacy | Focused backend slice returned 48 passed, 1 skipped; full marker-excluded backend command returned 1421 passed, 19 skipped, 672 deselected, 1 warning. Frontend lint, typecheck, 12 RESQVERSE unit tests, theme checks and production build pass. Production-browser smoke rendered WebGL2 City Twin at 1440x900 and 1366x768 with no page errors; screenshots are inspected and linked from the status report. | The source review write path has only mocked persistence. Browser API calls were unavailable because the local backend was not running. The build could not download Google Fonts and used fallback behavior; lint retains an existing image warning. |
| Security and operations | BUG-124 is restricted to ANALYST/COMMANDER/ADMIN and has auth/log-minimization tests. Audit, review and API controls are present. Alert-engine reality audit still lists unfinished webhook/email/HMAC and TTL work. | Do not represent the system as production-hardened. Integration services, independent alert engine, outage recovery, retention and field operations need their own gates. |

The matched current six-suite rerun after the Windows fixes returned 131 passed, 4 skipped and 2 errors. The prior 40 failures are gone. The two errors are ML pipeline integration tests whose configured local PostgreSQL connection was refused (`WinError 1225`); no exact-case clean-baseline rerun has been made, so they are recorded as blocked, not pre-existing. The full offline run excluded integration, network and object-store markers. The fresh browser smoke verifies the new visible branding and cached 3D scene, but not live providers, authenticated queue writes or the guided demo. Exact commands and current blockers are recorded in `docs/INDRAM_IMPLEMENTATION_STATUS.md`.

## Completion targets

### Target A — IIT competition delivery

Demonstrate a coherent Patna-centered 3D scene, attributable multi-hazard feed, live-data health and freshness, meaningful source-category distinctions, real OSM-based response routes, manual route closure and recalculation, independently labeled flood and fire training scenarios, resource allocation in simulation, a reproducible guided walkthrough, and honest operation with feeds unavailable. A demo is not a national operational service. Use simulated units and state that estimates are unvalidated.

### Target B — complete INDRAM product

Complete the national and multi-city operating picture, interoperable trusted ingestion, validated hazard-specific analysis, transparent impact estimates, privacy-safe citizen workflows, field-responder workflows, multi-unit resource optimization, role-safe command, resilient deployment, governance, and independently qualified operational controls. Passing Target A never closes Target B.

## Dependency-led programme

1. **P0 Preservation and evidence.** Keep `70050c5` as baseline, preserve every pre-existing change, inventory contracts and migrations, and record Windows and Linux test environments. Close this audit with an archive limitation stated explicitly.
2. **P1 Core contracts and integrity.** Approve source/event taxonomy, provenance, freshness, unknown-category behavior, data-class labels, error-state vocabulary, and compatibility policy. Fix only measured security and platform regressions with paired baseline tests.
3. **P2 Geography and digital twin.** Retain cached OSM and the Three.js city scene. Improve coverage labels, repeatable imports, accessibility, large-scene performance and multi-city data boundaries. Add elevation only from a named, licensed, verified source.
4. **P3 Multi-hazard ingestion.** Preserve strict SACHET CAP parsing. Add credentialed sources only after documented access, schema fixtures and source-health behavior exist. Retain separate source adapters and normalize supported properties without inventing geometry.
5. **P4 Hazard analysis and impact.** Define and independently validate a method for each hazard. Keep simplified flood and fire exercises in scenario mode. Do not promote them to operational estimates without scientific validation.
6. **P5 Response optimization.** Extend real OSM graph routing to multiple units, constraints, capacity and allocation. Support evidence-based or operator-entered closures, approval, route explanation and response audit. Do not dispatch real assets.
7. **P6 RESQVERSE integration.** Keep the existing shell and route. Connect live feed, city selection, evidence inspection, response planner, scenario lab and guided demo to real application state while keeping LIVE DATA and SCENARIO LAB isolated.
8. **P7 Citizen and field workflows.** Define consent, identity, privacy, retention, moderation, offline sync, evidence provenance and agency authorization before broad implementation.
9. **P8 Security, governance and reliability.** Resolve privacy defects; threat-model ingestion, uploads and operator actions; implement tested retention, key handling, audit, recovery, monitoring and availability objectives.
10. **P9 Integration qualification.** Run full backend and frontend suites in supported environments, migration upgrade/rollback, external-source contract tests, API compatibility, load/accessibility checks and browser capture at both requested sizes.
11. **P10 Operational demonstration.** Rehearse the exact competition scenario with repeatable seed-free data evidence and explicit simulation boundaries. Record blockers. Target B receives its own release decision.

The detailed task ordering and acceptance gates are in [execution backlog](INDRA_EXECUTION_BACKLOG.md). Do not reorder provider work ahead of access, contract fixtures and provenance. Do not reorder multi-unit allocation ahead of graph and closure correctness.

## Final audit disposition

**PASS** — repository and dirty-tree preservation recorded; BUG-124 authorization/log-minimization tests pass; version 1.0 event contract fixtures pass; Windows artifact/date defects are fixed in the handoff checkpoint; prior matched 40 failures are absent from the current rerun.
**FAIL** — product completion, production readiness, real database review intake, full end-to-end workflows, validated hazard impact and multi-unit operational response are not established.
**BLOCKED** — SACHET feed enumeration is upstream-format incompatible at the observed URL; IMD and FIRMS require access credentials; CWC, INCOIS and NCS have no documented permitted machine endpoint in this checkout; full-service integration depends on unavailable local services.
**NOT CLAIMED** — complete national coverage, live emergency dispatch, reliable city-wide OSM completeness, scientifically validated scenario outcomes, current live counts, or Target B completion.

## Required handoff

Use this programme with the [traceability matrix](INDRA_REQUIREMENTS_TRACEABILITY.md), [source registry](INDRA_DATA_SOURCE_REGISTRY.md), [acceptance plan](INDRA_ACCEPTANCE_TEST_PLAN.md), [backlog](INDRA_EXECUTION_BACKLOG.md), and [risk register](INDRA_RISK_REGISTER.md). A later Codex session must first read these documents and the existing root `AGENTS.md` if one has since been added, then re-check status and preserve the current working tree. It must verify sources and tests before changing status labels. New product copy says INDRAM. Existing interface and technical identifiers change only through a reviewed compatibility task.
