# RESQVERSE · Patna City Twin

RESQVERSE runs at `/resqverse` inside the INDRA shell. It renders a cached OpenStreetMap study area, reads public hazard records through the existing FastAPI application, and supports local response exercises.

## Run

From `frontend/` on Windows, run `npm.cmd ci --ignore-scripts`, `npm.cmd run build`, and `npm.cmd run start`. During development, `npm.cmd exec -- next dev` starts Next directly without the repository’s Unix-specific `predev` script. Open `http://localhost:3000/resqverse`.

The city twin and exercises use same-origin assets and work with the local frontend server offline. Live Data uses `NEXT_PUBLIC_API_BASE_URL` from the existing INDRA API client. For SACHET, start the existing backend with PostGIS, apply `alembic upgrade head` from `backend/`, and keep its SACHET poller enabled. GDACS, USGS and Open-Meteo require outbound HTTPS on the server.

## City data

The configured rectangle defines the Patna Central Study Area. The manifest in `frontend/public/resqverse/patna.json` contains the extraction time, source timestamp, provider, exact query, bounds, attribution, checksum and per-layer counts. Original IDs and tags remain with the geometry. Extracted ways may extend past the study bounding box. The renderer clips the display at the study boundary, and the road graph admits only segments whose source endpoints lie inside it.

The source cache is `data/geospatial/patna/overpass.json.gz`. `python scripts/fetch_patna_osm.py` uses the cache by default. Use `--rebuild` to regenerate the browser file locally and `--refresh` to fetch a new snapshot. The importer supports `--bounds WEST SOUTH EAST NORTH` and `--provider` for a bounded refresh. Restart the backend after changing the asset extent so its scope filter reads the new manifest.

Geometry is projected to a local equirectangular plane in metres, with longitude scaled by the cosine of the asset origin latitude. Three.js uses east as `+X` and south as `+Z`. The default origin is `85.1725° E, 25.6255° N`. The national and state views use the repo’s simplified geographic context boundary dataset. It supplies no warning footprints.

Global context uses the cached public-domain 1:110m Natural Earth land polygons from the Natural Earth vector repository tag `v5.1.2`. [Natural Earth land layer](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/) · [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)

Tagged heights supply the nominal building dimensions. Buildings with levels use an estimated 3 m per level, and other footprints use estimates of 8 m or 3 m for sheds. The 3D map scales building heights by five for legibility and labels the scale on-screen. The scene uses a flat base and partial OSM building coverage. The OpenStreetMap layers and extract are available under ODbL 1.0. [OpenStreetMap contributors and licence](https://www.openstreetmap.org/copyright)

## Live hazard records

`GET /api/resqverse/hazards` reads official warnings from SACHET’s existing store. It also aggregates GDACS model-derived events and USGS earthquake observations using bounded server-side caches. Open-Meteo supplies forecast context only. IMD and FIRMS show the credential requirement, and CWC, INCOIS and NCS link to official web references. District-only warnings remain in the feed as text and metadata. CAP circles use the source centre and radius, with a 96-vertex geodesic display ring. A missing or invalid geometry produces no map layer. Off-city events can be explored in the geographic context view.

## Response plans and exercises

- The road graph joins only shared OSM node IDs and observes mapped direction and restricted motor access tags. It keeps bridges and tunnels explicit. Facilities snap to a valid graph node within 120 m. Snap candidates crossing mapped water are excluded. OSM turn restrictions, every barrier type and current traffic are outside this graph’s coverage.
- A* minimizes distance and estimates travel time using an assumed 24 km/h. Live Data offers a reference route. Real-time closure verification is unavailable. Scenario Lab lets the operator close a segment of the baseline and compare the resulting route. The selected segment reroute or no-access state updates immediately.
- The flood exercise reuses threshold-and-connectivity logic on a synthetic terrain grid seeded by OSM Ganga water cells. Simulated wet land cells close sampled, non-bridge road segments. The fire exercise supplies a synthetic point at the selected destination and supports manual exercise closures. The local scenario tracks allocation of `SIM UNIT 01` and clears the assignment if the planned exercise route becomes unreachable.

## Guided demo

The 90-second control opens the city, switches to live India records, reviews source health, computes a route in Scenario Lab, increases the exercise water level, then returns to Live Data. `Next step` advances the active demo. Every step uses the current application state.

[Build evidence and verification](../../docs/RESQVERSE_BUILD_STATUS.md)
