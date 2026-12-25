# INDRAM Phase 1 implementation status

Evidence date: 2026-12-25 (Asia/Kolkata). Product name: INDRAM — Intelligent National Disaster & Weather Platform. RESQVERSE remains its subsystem. Legacy filenames, module paths, API paths, database identifiers and migration IDs remain intact for compatibility.

## Preservation record

- Phase 1 baseline: repository `D:\INDRAM`, branch `main`, commit `70050c523f42504878e6a7dac6046289ce4f6ecd` (`70050c5`), tracking `origin/main`.
- Before Phase 1 edits, the working tree had 20 modified tracked files and 21 untracked files from prior team work. Those changes were preserved; work stayed in the same checkout. No reset, clean, checkout or destructive Git command was run.
- Phase 1 changes were uncommitted when this qualification evidence was captured; they are included in the `feature/indram-cd-handoff` checkpoint. `docs/INDRA_*` names are retained as compatibility paths; new report text and user-visible branding use INDRAM.

## Qualification report

### PASS

- **BUG-124 access boundary:** `/api/reports/recent` now requires ANALYST, COMMANDER or ADMIN. Anonymous, CITIZEN and FIELD_RESPONDER requests are denied before the database query. Authorized roles retain the report fields needed by the existing operator view. Access logs record only operator, role and row count. `frontend/src/lib/api.ts` now uses the authenticated client for this route. Evidence: `backend/tests/test_reports_recent_access.py`.
- **Versioned event contract:** `backend/app/schemas/disaster_event.py` defines contract version 1.0. It preserves native source IDs/types, source record, source severity as a source label, data class, separate timestamps, freshness, actual geometry or null, and explicit unassessed confidence. Unknown hazard values normalize to `other` while their source values remain available.
- **GDACS/USGS review intake implementation:** protected `POST /api/resqverse/review-queue` accepts only a provider and native record ID; the server resolves the source record from its bounded provider cache. It creates an existing `verified_events` row as `PENDING_HUMAN_REVIEW`, keeps confidence unassessed, records source evidence, adds an audit row and serializes duplicate intake by provider/record. Evidence is a mocked persistence unit test. **Real PostgreSQL/PostGIS transaction behavior is not yet verified.**
- **Windows date formatting:** media and verification-demo paths no longer use the Windows-incompatible `%-d` directive.
- **Windows artifact integrity:** manifest-aware JSON line-ending normalization is accepted only when the normalized digest equals the manifest hash; exact-byte behavior remains for non-JSON and other files. A semantic edit still fails the check. Existing artifact working copies were restored to their pre-existing bytes.
- **Focused backend evidence:** with `PYTHONUTF8=1`, from `backend`, `.\.venv\Scripts\python.exe -m pytest --basetemp=..\tmp\phase1-qualification-focused-final -q tests/test_resqverse.py tests/test_reports_recent_access.py tests/test_empty_and_unavailable.py app/ml/tests/test_artifact_line_endings.py` completed with **48 passed, 1 skipped**.
- **Full marker-excluded backend evidence:** with `PYTHONUTF8=1`, `.\.venv\Scripts\python.exe -m pytest --basetemp=..\tmp\phase1-qualification-full -q -m "not integration and not network and not objectstore"` completed with **1421 passed, 19 skipped, 672 deselected, 1 warning**. The environment flag avoids a Windows CP1252 fixture-decoding error during collection.
- **Frontend evidence:** `npm.cmd run lint` passed with one existing `next/no-img-element` warning; `npm.cmd exec -- tsc --noEmit --incremental false` passed; `npm.cmd run test:resqverse` passed **12/12**; and `npm.cmd run build` passed. Next could not download Google Fonts and used its fallback; all 16 static pages generated.
- **Product branding:** visible uppercase brand copy in `frontend/src` now says INDRAM. Page metadata uses the exact full-name expansion. API routes, database/table/column identifiers, source paths, environment names, topic names and migration IDs were not renamed.
- **Operator interface:** authorized ANALYST/COMMANDER/ADMIN sessions see an “Add to review queue” action on GDACS/USGS source details. The browser smoke verified the control stays hidden when signed out; its live submission was not tested because the backend database was unavailable.

### FAIL / incomplete

- The source-candidate database path has no live Postgres/PostGIS integration run in this Phase 1 evidence. It remains implemented but unverified, not a qualified review workflow.
- A complete product, operational or national-coverage release has not been qualified by this pass. The source-review flow, all role journeys, service recovery, data retention and production operations need separate evidence.
- The production-browser smoke at 1440x900 and 1366x768 rendered the cached Patna scene with WebGL2, showed INDRAM branding, and produced no page errors. Both screenshots were visually inspected. The local API was unavailable, so live feeds and signed-in queue submission were not exercised. The actual-state 90-second guided demo was not replayed in this pass; earlier qualification evidence remains historical.

### BLOCKED

- With `PYTHONUTF8=1`, the final matched-suite command from `backend`, `.\.venv\Scripts\python.exe -m pytest --basetemp=..\tmp\phase1-qualification-matched-final -q tests/test_api_honesty.py tests/test_dedup.py tests/test_dedup_corroboration.py tests/test_media_rules.py tests/test_ml_phase26_integration.py tests/test_verification_demo.py app/ml/tests/test_artifact_line_endings.py tests/test_reports_recent_access.py tests/test_resqverse.py`, returned **131 passed, 4 skipped, 2 errors**. The earlier paired baseline/current six-suite run reproduced 40 failures on both sides; those failures are gone after the Windows fixes. Both current errors are ML pipeline integration cases that could not connect to the configured local PostgreSQL endpoint (`WinError 1225`). This report does not label those database errors pre-existing without a matching baseline run of those exact cases.
- The configured SACHET RSS/index endpoint previously responded with HTML where the strict poller expects a machine-readable feed. CAP detail XML parsing works in fixtures; parser validation was not weakened. A compatible official index/feed is still needed for live enumeration.
- IMD and NASA FIRMS direct connectors remain `NEEDS_CREDENTIALS`. CWC, INCOIS and NCS remain official reference links only without a documented permitted machine endpoint in this checkout.

## Source and scenario honesty

GDACS records remain model-derived source records. USGS records remain earthquake observations, not official Indian alerts. Open-Meteo remains forecast context. SACHET remains the existing official-alert path when records are available. Source data class, source timestamps, fetch time, freshness and source URL remain distinct. The review-intake endpoint uses real cached records only and does not accept client-supplied geometry. Missing geometry stays null. Intake uses an explicitly documented `ADVISORY` placeholder only because the legacy event table requires a severity enum; the canonical receipt states that platform severity is not assessed. No score, dispatch, life-saved or impact claim is produced by intake.

## Remaining qualification steps

1. With a supported local Postgres/PostGIS service, test `/api/resqverse/review-queue` end to end, including idempotency, audit rollback, source failure, and existing human review actions.
2. Replay the actual-state 90-second guided demo and signed-in queue action against a supported database; current screenshots are linked below.
3. Re-run integration/network/object-store checks when their services and credentials are available. The offline run above does not cover those markers.

## Current browser captures

- [Production 3D city smoke at 1440x900](resqverse-screenshots/phase1-live-city-1440x900.png): WebGL2 available, cached OSM scene and INDRAM/RESQVERSE branding visible, no page errors. Provider status displayed unavailable because the local backend was not running.
- [Production 3D city smoke at 1366x768](resqverse-screenshots/phase1-live-city-1366x768.png): WebGL2 available, cached OSM scene and ODbL attribution visible, no page errors. Queue control hidden while signed out.
