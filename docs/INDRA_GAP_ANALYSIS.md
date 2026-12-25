# INDRAM gap analysis

Evidence date 2026-12-25. Status totals and IDs are governed by the [traceability matrix](INDRA_REQUIREMENTS_TRACEABILITY.md). This analysis distinguishes capability that exists from its operational completeness.

## Implemented and verified foundation

- **Platform:** FastAPI modular monolith, existing React/Next shell, PostgreSQL/PostGIS, Redis, Redpanda, object storage integration, migrations and REST/WebSocket surfaces. Preserve rather than replace these.
- **Intelligence foundation:** report intake, CAP parser and poller, event review and provenance, audit, teams, media and source-health surfaces.
- **RESQVERSE:** bounded real OSM Patna extract, cached Three.js geometry, source-backed USGS and GDACS event views, Open-Meteo forecast context, A* routing, local flood/fire exercises and mode separation.
- **Evidence:** The current marker-excluded backend run passed 1419 with 19 skipped and 672 intentionally deselected; Phase 1 focused privacy/provider/artifact tests passed 46 with 1 skipped. The matched regression subset has two local PostgreSQL connection errors. Frontend lint, typecheck, RESQVERSE unit tests and production build pass. See the implementation status report for exact commands and boundaries.

These are verified slices, not a platform-wide acceptance claim.

## Incomplete and blocked capabilities

### Geography and twin

The current OSM extent is a documented central Patna rectangle. It is not an administrative boundary. Mapped features are incomplete by nature and source edits. The scene needs an explicit coverage boundary, controlled asset versioning, import checks, camera/browser regression, and performance checks as the extent grows. Elevation, authoritative facility capacity, population exposure and verified closure layers are missing. OSM attribution and ODbL must accompany redistribution. Estimated heights are a display aid only.

### Hazards and source integrity

Only a small public provider set is machine-connected in RESQVERSE. A forecast remains a forecast; USGS records remain earthquake observations; GDACS remains a source record with its own classification; CAP content retains issuer and alert semantics. SACHET CAP parsing should remain strict. The observed RSS index failure prevents claiming live national CAP enumeration, even though a CAP detail XML document parses. Missing providers must display their real state instead of empty success or fixture records. National coverage and per-hazard completeness are not established.

The existing API now adds a typed v1.0 canonical contract for adapters and retains legacy response fields. GDACS/USGS source IDs can enter the pending human-review lifecycle through protected intake, but its SQL transaction has only mocked-database evidence. Broader source and cross-provider deduplication qualification remains open.

### Analysis and response

Current flood and fire behavior is training simulation. There is no validated propagation, uncertainty, exposure or impact method. Current OSM A* route calculations prove a path over the local graph under configured assumptions. They do not establish actual traffic, passability, vehicle constraints or operational arrival time. Operator closures are scenario inputs and do not become live incident truth. One `SIM UNIT` demonstration is not multi-unit optimization, capacity-aware allocation, field state or dispatch.

### Privacy and operations

BUG-124's `/api/reports/recent` raw report response is restricted to ANALYST, COMMANDER and ADMIN, the frontend uses an authenticated request, and authorization/log-minimization tests pass. The change is included in the `feature/indram-cd-handoff` checkpoint. Broader privacy policy, retention/deletion, upload review, secret management and production authorization remain unqualified. The alert-engine audit documents incomplete TTL expiry, webhook delivery, email delivery and HMAC signing. Its demo mode and separate run path must be explicit in any operator acceptance. Integration services and restore/availability behavior lack qualification.

### Brand transition

Visible frontend copy now uses INDRAM, and page metadata uses **Intelligent National Disaster & Weather Platform**. The existing product-copy paths and all technical identifiers remain unchanged. The Phase 1 changes are included in the `feature/indram-cd-handoff` checkpoint; frontend lint, typecheck and build evidence is tracked in `docs/INDRAM_IMPLEMENTATION_STATUS.md`.

## Historical proposal material

`docs/ARCHITECTURE.md`, `docs/backend-architecture.md`, `docs/api-contract.md`, `docs/frontend-handover.md`, `docs/demo-runbook.md`, `docs/bug-register.md`, `docs/ML_*`, the Alert Engine documents, and Saba planning/specification documents are useful inventory sources. They contain material at different dates and maturity. Treat claims as hypotheses until their path and behavior are checked. The SIH matrix and feature proposals are not runtime proof. No `INDRAM-main.zip` archive was found, so this audit cannot reconcile older archive differences.

## Target A gap closure

1. Freeze a reproducible demo environment and dataset/source-time record. Keep OSM assets cached.
2. Re-run live-source probes and show stale, unavailable and credential-needed states without losing cached provenance.
3. Verify normalized category, data-class, original geometry, event time, freshness, and filter scope for every displayed event.
4. Verify real graph route, operator closure, recalculation, route explanation and deterministic repeatability.
5. Compare route distance/time and simulation outcomes before and after a scenario input. Mark output as simulated and unvalidated.
6. Demonstrate SIM UNIT allocation as simulation only and ensure no dispatch action reaches a real agency.
7. Rehearse guided demo at 1440×900 and 1366×768 and retain inspected screenshots.

## Target B gap closure

Target B additionally requires validated provider access, trusted hazard-by-hazard methods, multi-city data lifecycle, privacy-safe citizen and offline field workflows, role authorization and audit, multi-unit resource optimization, approved agency integrations, and production-level observability, availability and recovery. Do not fold this work into Target A sign-off.

## Priority ordering

Resolve source truth and security defects before expanding hazard claims. Resolve geographic data provenance and graph correctness before multi-unit optimization. Establish scientific methods before impact metrics. Establish human approval and audit before agency actions. The ordered tasks and dependencies are in [the execution backlog](INDRA_EXECUTION_BACKLOG.md).
