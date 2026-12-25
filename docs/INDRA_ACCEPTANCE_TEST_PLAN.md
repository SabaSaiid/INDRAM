# INDRAM acceptance test plan

This plan is the verification gate for future work. It records the current evidence without upgrading a unit test into a production claim. Use the status taxonomy and IDs in the [traceability matrix](INDRA_REQUIREMENTS_TRACEABILITY.md).

## Current qualification evidence

| Check | Observed result |
|---|---|
| Earlier focused backend command | Historical run: 349 passed, 48 deselected. |
| RESQVERSE / CAP / poller focused Python tests | 59 passed in the existing qualification run. |
| Frontend RESQVERSE unit tests | 12 passed. |
| `npm.cmd run lint` | Passed with an existing `next/no-img-element` warning in `ForensicMediaModal.tsx`. |
| `npm.cmd exec -- tsc --noEmit --incremental false` | Passed. |
| `npm.cmd run build` | Passed with installed Next 14 / React 18. Static pages generated. Font optimization had previously reported Google Fonts network unavailability. |
| Browser | Production frontend with real FastAPI API. 3D scene, source-backed event view, planner, simulation separation and returning to live mode checked at 1440×900 and 1366×768. Captures under `docs/resqverse-screenshots/`. |
| Paired baseline scope | Six matched suites (`test_api_honesty`, `test_dedup`, `test_dedup_corroboration`, `test_media_rules`, `test_ml_phase26_integration`, `test_verification_demo`) on clean `70050c5` and current worktree each had 112 cases, 68 passed, 40 failed and 4 skipped. Same failures. |
| Phase 1 focused backend | From `backend`, with `PYTHONUTF8=1`, `.\.venv\Scripts\python.exe -m pytest --basetemp=..\tmp\phase1-qualification-focused-final -q tests/test_resqverse.py tests/test_reports_recent_access.py tests/test_empty_and_unavailable.py app/ml/tests/test_artifact_line_endings.py` - **48 passed, 1 skipped**. |
| Matched-suite rerun after Windows fixes | Six original suites plus artifact/access/RESQVERSE regressions - **131 passed, 4 skipped, 2 errors**. The prior 40 failures are absent. Both errors are ML pipeline integration tests blocked by refused local PostgreSQL (`WinError 1225`); exact failing-case baseline comparison has not been repeated. |
| Current production-browser smoke | Built app at 1440x900 and 1366x768: canvas and WebGL2 context present, cached Patna scene/ODbL copy visible, INDRAM kicker visible, no page errors. Screenshots inspected under `docs/resqverse-screenshots/phase1-live-city-*.png`. Local API was unavailable; signed-in review action and guided demo were not exercised. |

The marker-excluded full backend command with `PYTHONUTF8=1` completed with **1421 passed, 19 skipped, 672 deselected, 1 warning**. The earlier 40 failures matched clean baseline and current worktree. The two errors in the updated matched run remain blocked, not classified as pre-existing because the exact cases were not repeated on baseline. Object-store and network markers are intentionally not covered by the offline command. The live source-review write path has only mocked-database evidence and is not qualified until Postgres/PostGIS execution succeeds.

## Test matrix

| Gate | Required evidence and pass rule |
|---|---|
| CAP parsing | Valid CAP 1.2 XML parses required fields; malformed XML, HTML, wrong content type, missing timestamps and unsafe geometry fail closed with bounded diagnostics. Preserve unknown event names as `Other` plus original text. |
| Provider parsing | GDACS and USGS success fixtures, missing fields, invalid coordinates, null geometry, malformed records, pagination and response limits. Do not fabricate an event or geometry. |
| Canonical contract | Versioned v1.0 model preserves source record/id/type, data class, separate event/fetch/update/valid times, freshness, native/null geometry, original category and unassessed confidence. Unknown values remain `other` with original type retained. |
| Source review intake | Analyst/commander/admin submit only a GDACS/USGS source ID. Resolve it server-side, create an unconfirmed pending record, preserve its source receipt and audit it. Test live Postgres/PostGIS transaction, duplicate request, audit failure rollback, stale/unavailable source and existing human review actions before qualification. |
| Source freshness | Separate source event/issue time, valid time, observation time, forecast issue/valid time and fetch time. Stale and failed are distinguishable. Test boundary timezones and expiry. |
| Scope filtering | Patna, 100 km region, Bihar, India and global queries use actual source geometry only. Point events stay points. District polygons stay district-level. Out-of-scope records are excluded with stable boundary cases. |
| OSM import | Rebuild from cached raw data. Compare layer counts, IDs/tags, manifest, bounds, geometry validity, attribution and source hashes. Missing/malformed source files must fail visibly. |
| Coordinate transforms | Forward/inverse tests at extent center and all bounding corners, metre-to-scene scale and graph-node correspondence within declared tolerance. |
| Route graph | A* cost matches Dijkstra for deterministic graphs; one-way direction, disconnected components, bridge/grade separation, parallel roads and edge closure are covered. Route uses only imported OSM geometry. |
| Manual closure | Closure is written only in the active scenario. Route recomputes with explainable changed edges and before/after distance/time. Returning to Live Data removes the scenario closure. |
| Resource allocation | SIM UNIT label, unit position/status and simulated capacity inputs visible. Allocation reproducible and measured against baseline. No real dispatch request or API call. |
| Flood scenario | Independent seeded run, control-to-output trace, before/after metric, deterministic replay, bounds and explicit unvalidated label. No output persisted as live observation. |
| Fire scenario | Separate independent test, no flood-state coupling, deterministic replay, before/after metric and explicit unvalidated/simulated label. |
| Mode separation | Live feed cannot read/write scenario data. Scenario controls cannot alter source event, source-health or live road data. Test navigation and reload. |
| Unknown categories | Unrecognized CAP/provider category visible under Other while retaining native type and source link. |
| No fabricated geometry | Missing/null geometry remains absent. Rendering has no fallback marker or polygon. District geometry is not reduced to a precise incident; point is never expanded into a buffer as if source geometry. |
| Branding compatibility | New docs and new display text say INDRAM. Correct the RESQVERSE product kicker and metadata full-name expansion. Existing `/api`, package/import paths, environment names, database/table/column names, stream topics and migration IDs remain compatible. |
| Security/privacy | BUG-124 role boundary and log minimization pass focused tests. Verify broader privacy policy, owner/operator journeys, exact-coordinate minimization, upload limits/signatures, secret redaction, audit trail and retention before production acceptance. |
| Integration and recovery | Test clean migration upgrade, rollback rehearsal, PostGIS, Redis, Redpanda and object storage behavior, restart, outage, backup/restore and stale source handling. |
| Browser acceptance | Production build. Inspect 3D canvas rendering, camera, orbit, pan, zoom, reset, feeds, city/map layers, planner and scenarios. Capture and inspect 1440×900 and 1366×768. Complete the actual-state 90-second demo. |
| Full regression | Run lint, typecheck, frontend tests, all backend test markers with supported services, e2e, production build and browser. Compare any failure to a clean baseline worktree. No unexplained failures or skipped critical gate. |

## Commands and environment

Run from existing checkout without changing framework versions:

```powershell
cd backend
python -m pytest -q -m "not integration and not network and not objectstore"
cd ..\frontend
npm.cmd run lint
npm.cmd exec -- tsc --noEmit --incremental false
npm.cmd run test:resqverse
npm.cmd run build
```

Full backend integration, `make e2e-backend`, `make e2e`, and full-stack smoke require the configured disposable databases and services. The e2e backend must use port 8100 and `indra_e2e`, never a developer database. Inspect `backend/tests/conftest.py` and startup guards before running. The prior environment did not have a complete disposable stack for all integration tests.

## Release decision

Target A may pass only when the demo scenario is repeatable with honest source states and all geography, mode, route, simulation, security-boundary and browser gates pass. Target B additionally requires privacy resolution, validated methods, field workflows, multi-unit allocation, production integration and recovery evidence. A test suite result cannot waive a provider-access or scientific-validation blocker.
