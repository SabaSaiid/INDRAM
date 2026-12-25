# INDRAM / RESQVERSE build status

[Final competition qualification](RESQVERSE_FINAL_QUALIFICATION.md) records the later WebGL, live-data, simulation and clean-baseline verification pass.

## Phase 1 update (2026-12-25)

This update supersedes earlier open BUG-124 and Windows regression statements below. Phase 1 restricts raw recent reports to operator roles, adds an additive version 1.0 event contract and GDACS/USGS review-intake route, fixes the Windows artifact/date defects, and updates visible brand copy to INDRAM. Current evidence and blockers are in [INDRAM implementation status](INDRAM_IMPLEMENTATION_STATUS.md). Fresh offline production-browser 3D smoke captures were inspected at both target sizes. Live feeds, signed-in review intake and the database write flow were unavailable for that browser run.

## Repository baseline

- At the initial repository inspection, `INDRAM` was on `main` tracking `origin/main` at `70050c5`; the tree was clean then. Later preserved work and Phase 1 evidence are recorded in `INDRAM_IMPLEMENTATION_STATUS.md`. No `AGENTS.md` was found in the checkout or its parent.
- The Phase 1 implementation was subsequently checkpointed on `feature/indram-cd-handoff`.
- The current product-facing brand is INDRAM and RESQVERSE stays at `/resqverse` in the existing Next.js 14 / React 18 shell. The legacy INDRA source paths and backend event pipeline remain compatible. The current view includes its cached Patna OSM scene, a source-backed GDACS/USGS hazard feed and Open-Meteo forecast context. Direct IMD/FIRMS access is credential-gated; CWC/INCOIS/NCS remain references unless a documented machine API is added.
- The complete superseding contract was supplied as an attachment. The named Markdown file was absent from the checkout.
- Windows verification entry points are `npm.cmd run lint`, `npm.cmd exec -- tsc --noEmit`, `npm.cmd run test:resqverse`, `npm.cmd run build`, and Playwright. Backend tests are run through pytest with the repository's dedicated test database safeguards.

## Patna geography

- **Extent:** Patna Central Study Area, `85.137°–85.208° E`, `25.598°–25.653° N`. The rectangular extent covers central and eastern Patna, the Ganga riverfront and the rail corridor. Feature coverage varies.
- **Source:** OSM snapshot `2026-12-25 07:43:02 UTC`, extracted `2026-12-25 07:45:24 UTC` from the public Overpass instance at `maps.mail.ru`. The exact query, layer counts and source SHA-256 are in the browser asset. [OpenStreetMap attribution and ODbL](https://www.openstreetmap.org/copyright)
- **Counts:** 2,790 road ways, 119 road ways tagged as bridges, 38 water features, 724 building footprints, 91 mapped facilities, 72 rail ways, and 40 parks or grounds. Bridges are also counted in roads.
- **Trace checks:** Ganga polygon `way/44448782`, Ashok Raj Path bridge segment `way/28736903`, and Patna Medical College and Hospital `way/688919783` were found in the source cache. [Ganga way](https://www.openstreetmap.org/way/44448782) · [Ashok Raj Path way](https://www.openstreetmap.org/way/28736903) · [Hospital way](https://www.openstreetmap.org/way/688919783)
- **Rendering:** Three.js 0.170.0 renders batched OSM polygons, road ribbons and facility symbols. The app uses a local equirectangular plane in metres, centred on `85.1725° E, 25.6255° N`. Buildings use tagged heights or explicitly estimated display heights. Cached city assets and the 2D fallback are served locally.

## Live data and response checkpoints

- **SACHET:** Alembic reached `0024_resqverse_cap` in a disposable PostgreSQL 17 / PostGIS 3.7 cluster. The focused suite verified writing and reading CAP records through the existing poller and store. The live national RSS URL returned HTTP 200 with `Content-Type: text/html` even when requested with `Accept: application/rss+xml, application/xml, text/xml`. The backend reports `UNAVAILABLE` with a format diagnostic. The official portal’s Bihar link could not be resolved from the subscribed page during this run. [SACHET portal](https://sachet.ndma.gov.in/CapFeed) · [NDMA CAP integration guide](https://sachet.ndma.gov.in/docs/Integration_Guide_For_Agencies.pdf)
- **USGS:** The running FastAPI endpoint returned 24 M3+ earthquake observations in its 30-day regional query, with four matching India at `07:48 UTC` on December 25. The browser displayed `us7000u8c3` and its source record. [USGS GeoJSON fields](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php)
- **GDACS:** The same run returned five records. None matched India and all five matched the Global view, including four drought records and one earthquake. The connector preserves source alert levels and source geometry. [GDACS Swagger](https://www.gdacs.org/gdacsapi/swagger/index.html)
- **Open-Meteo:** The running API returned forecast context for Patna. Its model time was `07:45 UTC` on December 25 and the response produced no alert records. [Open-Meteo forecast API](https://open-meteo.com/en/docs)
- **Optional sources:** Direct IMD and NASA FIRMS show `NEEDS_CREDENTIALS`. CWC, INCOIS and NCS are official web references. [IMD API portal](https://api.imd.gov.in/public/) · [FIRMS MAP_KEY](https://firms.modaps.eosdis.nasa.gov/api/map_key/)
- **Response:** The planner uses A* over real OSM nodes and directed road segments, with a 24 km/h travel-time assumption. The verified exercise route from Patna Medical College and Hospital to Tripolia Social Service Hospital changed from **2.69 km** to **2.75 km** after a manual segment closure. Flood and fire exercises and the `SIM UNIT 01` assignment stay local to Scenario Lab. Live routing is a reference path because verified street closures are unavailable.

## Qualification

| Check | Result |
|---|---|
| `python scripts/fetch_patna_osm.py --rebuild` | Rebuilt the asset locally. The importer test reproduced its features, tags and manifest from the raw cache. |
| `npm.cmd run lint` | Passed with one existing `next/no-img-element` warning in `ForensicMediaModal.tsx`. |
| `npm.cmd exec -- tsc --noEmit --incremental false` | Passed. |
| `npm.cmd run test:resqverse` | 12 passed, including direction, grade separation, deterministic flood closures, real-street rerouting, mode separation and source geometry guards. |
| `npm.cmd run theme:check` | 50 passed. |
| `npm.cmd run build` | Passed with Next 14.2.35 / React 18.3.1. All 16 static pages generated. The final isolated build used `NEXT_DIST_DIR=.next-verify`. A prior build reported Google Fonts unavailable during optimization. |
| `python -m pytest -q tests/test_resqverse.py tests/test_cap_parser.py tests/test_sachet_poller.py` | 59 passed against `indra_test_resqverse`, including the SACHET poller integration cases. |
| Earlier broad pre-fix run | 1,369 passed, 40 failed, 19 skipped, 670 deselected; these failures were matched against baseline at that time. Latest Phase 1 marker-excluded run: 1,421 passed, 19 skipped, 672 deselected, 1 warning. Latest matched regression subset: 131 passed, 4 skipped, 2 local PostgreSQL connection errors. |
| Browser smoke | Playwright with installed Edge, against the locally served Next production build and real FastAPI API. Verified 3D, 2D, live USGS and GDACS selection, source status, synthetic flood controls, manual route change, SIM UNIT assignment and returning to live mode at both requested sizes. With outbound browser requests blocked, the city, exercises and guided demo worked through the local frontend and Live Data showed its unavailable state. |

The qualification fixes align the existing color-vision developer page with current shell and settings props, use Tailwind’s alpha placeholder for existing color tokens, and set the TypeScript target for iterable collections. React and Next remain on the checked-out versions.

The opening-view screenshots were captured and visually inspected at both target sizes. The canvas occupies about 71% of the main workspace width. The OSM attribution and decision-support notice are visible. The additional captures show source-provided GDACS points on the cached Natural Earth land layer and the synthetic reroute with the `SIM UNIT` label.

- [Patna opening view, 1440×900](resqverse-screenshots/patna-1440x900.png)
- [Patna opening view, 1366×768](resqverse-screenshots/patna-1366x768.png)
- [Global hazards, 1440×900](resqverse-screenshots/global-hazards-1440x900.png)
- [Scenario route comparison, 1366×768](resqverse-screenshots/scenario-route-1366x768.png)

## 90-second demo

1. **0–10 s.** Open Patna and inspect the Ganga, roads, buildings, bridges and OSM snapshot attribution.
2. **10–25 s.** Open the live India feed and inspect an available record and its original source geometry type.
3. **25–40 s.** Review source freshness and provider availability in Data Sources.
4. **40–60 s.** Enter Scenario Lab and compare routes between two mapped facilities.
5. **60–80 s.** Increase the simulated water level and inspect recalculated closures and access.
6. **80–90 s.** Return to Live Data and show the source status panel.
