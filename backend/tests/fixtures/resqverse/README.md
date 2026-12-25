# Provider fixtures

These payloads were captured on 2026-12-25 for deterministic parser testing. They are never loaded by the application at runtime.

- `gdacs-2026-12-25.json` was returned by `geteventlist/search` for 2026-11-25 to 2026-12-25, `country=IND`, `pageSize=5`, and `pageNumber=1`. The response included a Southeast Asian event. Scope filtering checks the feature’s actual geography and source fields. [Global Disaster Awareness and Coordination System](https://www.gdacs.org/Documents/2025/GDACS_API_quickstart_v2.pdf)
- `usgs-2026-12-25.json` was returned by the FDSN event query for M3+, starting 2026-11-25, with latitude 5–38° N and longitude 67–98° E and a five-record limit. Its GeoJSON metadata includes the full request and generation time. [USGS earthquake catalog and API](https://earthquake.usgs.gov/fdsnws/event/1/)
- CAP tests use the existing SACHET fixtures and explicit synthetic edge-case documents in `tests/test_resqverse.py`.
