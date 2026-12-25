# INDRAM / RESQVERSE final competition qualification

Run on December 25, 2026 against the existing Windows checkout. The production Next.js preview used the existing application at `/resqverse` and the running INDRAM FastAPI backend. The targeted code changes adjust the Three.js composition and release a simulated assignment when its route becomes unreachable.

> Phase 1 update: this file preserves the earlier browser/source qualification evidence. A fresh offline WebGL2 smoke at both required viewport sizes is recorded in [INDRAM implementation status](INDRAM_IMPLEMENTATION_STATUS.md). Current branding, BUG-124, Windows regression, canonical event contract and database-intake status are recorded there too. No signed-in review submission against a live database was performed.

## PASS

| Check | Evidence |
|---|---|
| Actual Three.js scene | Edge reported `WebGL 2.0 (OpenGL ES 3.0 Chromium)` through ANGLE/SwiftShader at both sizes. A stable frame submitted 10 draw calls and 166,953 vertex/index references. Toggling the building, road, waterway and bridge layers independently changed visible pixels and removed 40,716, 108,900, 5,544 and 4,356 references respectively. The zoomed capture shows roof and façade separation around Gandhi Maidan, raised bridge geometry, the road network and Ganga water. The lower riverfront camera, contrasting roofs and façades, edge-aware labels and labelled ×5 display height improve legibility. |
| WebGL controls and fallback | Left-drag orbit, right-drag pan and wheel zoom changed rendered pixels and landmark positions at both sizes. Reset restored the projected landmarks after each action. The view switched from 3D to 2D and back. A separate run with WebGL context creation disabled showed the labelled 2D fallback. |
| Live provider responses and geographic filtering | The running API returned no 30-day records in Patna, its 100 km region, or Bihar. India returned four USGS observations. Global context returned 24 USGS observations and five GDACS model-derived records. The selected USGS record `us7000u8c3` retained its source point and observation time of `2026-12-24 16:23:53.844 UTC`. GDACS record `DR:1027450` retained its source point and update time of `2026-12-25 05:57:22 UTC`. Both providers fetched successfully at about `08:13 UTC`. [USGS catalog](https://earthquake.usgs.gov/fdsnws/event/1/) · [GDACS API](https://www.gdacs.org/gdacsapi/swagger/index.html) |
| Forecast context and provider states | Open-Meteo returned a Patna forecast valid at `08:00 UTC` and fetched at `08:12:56 UTC`. Its response supplied temperature, precipitation and wind as forecast context. The live event list contained only source records, and both IMD and NASA FIRMS returned `NEEDS_CREDENTIALS`. [Open-Meteo forecast API](https://open-meteo.com/en/docs) |
| Official alert validation | The published SACHET detail link for identifier `1798164146899009` returned HTTP 200 `text/xml`. The existing parser recognized CAP 1.2 `IN-1798164146899009_9` as Actual and Public. It had expired at `04:58 UTC`, so the current-alert filter yielded zero eligible records. The probe ran outside the live store. [NDMA CAP integration guide](https://sachet.ndma.gov.in/docs/Integration_Guide_For_Agencies.pdf) |
| Real OSM routing | The cached graph has 13,887 nodes and 14,993 routable segments. For Patna Medical College and Hospital to Tripolia Social Service Hospital, A* reported 2,694.96 m and re-routed to 2,752.36 m when OSM segment `way/165473591:24` was closed. The increase was 57.40 m. The 6.7 and 6.9 minute estimates assume 24 km/h. |
| Riverfront flood exercise | At exercise water level 1.25, the model marked 38 land cells and 295 road segments. Adding the manual closure brought the count to 296 and changed the route from 2.69 km to 2.75 km. At level 2.55 the browser showed 312 inundated land cells, 4,877 blocked segments, and no valid exercise route. These are training-model values. |
| Facility fire exercise and manual allocation | The separate fire preset drew an additional WebGL point for the synthetic incident at the selected facility. Its manual closure raised the count from zero to one and changed the route from 2.69 km to 2.75 km. The planner allocated SIM UNIT 01 from 0/1 to 1/1 when requested. The flood exercise verified that losing its route cleared the assignment, disabled allocation, and left the unit released when access returned. Returning to Live Data cleared the scenario marks from view. |
| Complete timed demo and desktop layout | Playwright recorded automatic transitions at demo seconds 0, 10, 25, 40, 60 and 80 without using “Next step.” The complete runs took 92.0 seconds at 1440×900 and 91.8 seconds at 1366×768 by wall clock. Both returned to Live Data with zero page errors. All four competition views fit horizontally and their map panels remained in view. |
| Regression comparison | Ran the six files containing the 40 reported failures against detached baseline `70050c523f42504878e6a7dac6046289ce4f6ecd` and the working tree, using the same Python environment and `-m 'not integration'`. Each run yielded 68 passed, 40 failed, four skipped and two deselected. All 112 executed case IDs, their outcomes and their primary failure messages matched. The baseline worktree was clean after the run. |
| Build and focused tests | Production build, TypeScript check and lint passed. Lint retained the existing `next/no-img-element` warning in `ForensicMediaModal.tsx`. All 12 RESQVERSE frontend unit tests and 47 focused non-integration backend cases passed. |

## FAIL

The 40 backend cases remain failing under this Windows checkout. The paired baseline run reproduced every one, so this set contains zero failures introduced by RESQVERSE.

| Suite | Baseline failures | Current failures | Evidence |
|---|---:|---:|---|
| `test_api_honesty.py` | 2 | 2 | Duplicate matcher artifact hash mismatch. |
| `test_dedup.py` | 7 | 7 | Duplicate matcher artifact hash mismatch. |
| `test_dedup_corroboration.py` | 9 | 9 | Duplicate matcher artifact hash mismatch. |
| `test_media_rules.py` | 9 | 9 | Windows rejects the existing `strftime("%-d %b %Y")` call. |
| `test_ml_phase26_integration.py` | 9 | 9 | Frozen artifact unavailability changes expected prediction states and duplicate signals. |
| `test_verification_demo.py` | 4 | 4 | The frozen media replay reaches the same Windows date-format error. |

For four representative ML assets, including `duplicate_matcher_v1.json` and `nlp_classifier_v3.json`, the LF bytes stored in Git match the manifest digests. The files checked out in both working trees are byte-identical CRLF files under `core.autocrlf=true`, and those checked-out bytes fail the existing integrity check. The qualification used each checkout as created and left the original integrity checks in place.

## BLOCKED

| Check | Blocker |
|---|---|
| Live SACHET feed ingestion | The official national RSS URL returned HTTP 200 `text/html` with both a generic `Accept` header and explicit RSS/XML types. Its body begins with HTML and fails XML parsing. A linked CAP detail returned valid XML, so the incompatibility is at the discovery endpoint. RESQVERSE kept SACHET `UNAVAILABLE` and accepted no incidents from that HTML. The local production preview also lacked a running PostGIS instance. [Official SACHET feed](https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml) |
| Database-marked CAP tests in this pass | Twelve focused integration cases were deselected because PostGIS was unavailable. The non-integration CAP parser and source-state checks passed. |
| Multi-resource or moving-unit deployment | The existing exercises model one manually assigned SIM UNIT and an OSM route. Fleet optimization and travel playback have no implementation to verify in this pass. |

## Browser captures

I inspected the screenshots from the production browser, including the zoomed extrusions and the timed scenario states. The captures show the live no-match state in Patna, the live USGS observation in geographic context, and the synthetic exercise labels in the planner and lab.

| View | 1440×900 | 1366×768 |
|---|---|---|
| 3D City Twin | [Desktop](resqverse-screenshots/final-qualification/city-twin-webgl-1440x900.png) | [Compact desktop](resqverse-screenshots/final-qualification/city-twin-webgl-1366x768.png) |
| Hazard Feed | [Desktop](resqverse-screenshots/final-qualification/hazard-feed-1440x900.png) | [Compact desktop](resqverse-screenshots/final-qualification/hazard-feed-1366x768.png) |
| Response Planner | [Desktop](resqverse-screenshots/final-qualification/response-planner-1440x900.png) | [Compact desktop](resqverse-screenshots/final-qualification/response-planner-1366x768.png) |
| Scenario Lab | [Desktop](resqverse-screenshots/final-qualification/scenario-lab-1440x900.png) | [Compact desktop](resqverse-screenshots/final-qualification/scenario-lab-1366x768.png) |

[3D view before the camera refinement](resqverse-screenshots/final-qualification/city-before-refinement-1440x900.png) · [Zoomed Three.js building façades](resqverse-screenshots/final-qualification/city-detail-webgl-1440x900.png) · [Facility fire exercise and allocation](resqverse-screenshots/final-qualification/fire-exercise-1440x900.png)

## Reproduction

- Backend comparison used `python -m pytest -q -p no:cacheprovider -m 'not integration'` against `test_api_honesty.py`, `test_dedup.py`, `test_dedup_corroboration.py`, `test_media_rules.py`, `test_ml_phase26_integration.py` and `test_verification_demo.py`, with the same Python 3.14 environment and separate workspace `--basetemp` directories.
- The local API and paired JUnit evidence were recorded in `tmp/qualification-api.json`, `tmp/qualification-baseline.xml` and `tmp/qualification-current.xml`. The standalone Playwright production verification recorded per-layer draw deltas and timed transitions in `tmp/qualification-browser.json`. The isolated project Playwright spec was discovered with `--list`. Its dedicated PostGIS-backed suite was outside this run.
