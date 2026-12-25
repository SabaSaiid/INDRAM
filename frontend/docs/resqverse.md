# RESQVERSE — 3D Disaster Response & Scenario Planning

RESQVERSE is a first-party INDRA workspace at `/resqverse`. It adds a close-range operational scene and a deterministic flood-response scenario without replacing INDRA's national live map or creating a second event pipeline.

## Run

From `frontend/`:

```bash
npm install
npm run dev
```

Open `http://localhost:3000/resqverse`.

The scenario mode runs entirely from locally embedded deterministic fixtures. It does not need the INDRA backend, Redis, a database, external data services or a paid AI API. Live INDRA mode reuses `fetchEvents`, `fetchEventDetail` and the shared `useIndraWebSocket()` subscription; it does not substitute sample events when the API is empty or unavailable.

## Data provenance

- **Scenario Simulation:** all terrain, road geometry, structures and response assets are deterministic synthetic fixtures. The interface permanently labels this mode `SIMULATION · SYNTHETIC DATA · NOT LIVE FIELD CONDITIONS`.
- **Live INDRA:** event identity, code, severity, verification state, review state, confidence, coordinates, optional boundary geometry and verification receipt are read from the existing API helpers. No synthetic event or replacement boundary is generated. The live scene shows a coordinate frame and only the selected event's supplied point/boundary; it does not invent terrain or response assets.
- Assigning a response asset changes only the local simulation state. It is not a real dispatch.

## Simulation model

`src/components/resqverse/lib/floodModel.ts` creates a fixed 32 × 26 procedural elevation grid. The simplified flood algorithm starts from a fixed river-source mask and uses breadth-first connectivity: a cell becomes inundated only when its synthetic elevation is at or below the selected water surface and it is connected to a river-source cell. Increasing the water level cannot reduce the inundated-cell set.

Road closures are derived by sampling the same inundation grid along graph edges. Two designated raised crossings remain open as illustrative bridges. This is a threshold-and-connectivity approximation, not a hydraulic solver. It does not model flow velocity, real depth, water volume, structural damage, population, casualties or operational warnings.

`src/components/resqverse/lib/pathfinding.ts` runs deterministic Dijkstra over the local weighted road graph. The baseline path ignores flood closures; the safe path excludes closed edges. Route length is based on illustrative edge lengths and ETA uses an assumed 24 km/h average speed. Both values are simulation estimates.

## Rendering and compatibility

The 3D scene is loaded client-side with `ssr: false`. It currently uses a small dependency-free WebGL 1 renderer with procedural geometry rather than Three.js. This preserves the existing React 18 / Next.js 14 dependency set and avoids introducing an uninstalled package: registry access was unavailable in the implementation environment. If WebGL is unavailable, an explicit fallback is shown while the surrounding controls and computed metrics remain usable.

The renderer has orbit, pan, zoom and reset-camera controls; scene layers are independently switchable. It uses bounded geometry and no remote 3D model downloads. The page also honours reduced-motion expectations by avoiding continuous camera movement or animation loops.

## Verification

Focused deterministic algorithm tests:

```bash
npm run test:resqverse
```

The test command uses Node's built-in test runner and TypeScript type stripping (Node 22.6+). It covers deterministic flood output, monotonic inundation, flood-derived closures, passable bridge edges, shortest path, flooded-edge rerouting, unreachable destinations and repeatability.

The complete frontend lint, typecheck, Next.js production build and Playwright suite should be run in an environment with the project's npm dependencies installed. The source ZIP did not include `node_modules`, and package-registry access was unavailable during this implementation, so those checks could not be run here.
