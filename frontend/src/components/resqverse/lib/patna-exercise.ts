import { calculateFlood, GRID_HEIGHT, GRID_WIDTH } from './floodModel.ts';
import { localProjection, splitGeometry, type Geometry, type PatnaAsset, type Position } from './patna.ts';
import { areaPoint, type buildPatnaGraph } from './road-viz.ts';

export function buildFloodExercise(asset: PatnaAsset) {
  const [west, south, east, north] = asset.manifest.bounds;
  const dx = (east - west) / GRID_WIDTH;
  const dy = (north - south) / GRID_HEIGHT;
  const rivers = asset.layers.water.filter((feature) => /ganga|ganges/i.test(feature.tags['name:en'] ?? feature.tags.name ?? ''))
    .flatMap((feature) => splitGeometry(feature.geometry).polygons);
  const sources = [];
  const projection = localProjection(asset.manifest.origin);
  const grid = Array.from({ length: GRID_WIDTH * GRID_HEIGHT }, (_, id) => {
    const col = id % GRID_WIDTH;
    const row = Math.floor(id / GRID_WIDTH);
    const centre: Position = [west + (col + 0.5) * dx, north - (row + 0.5) * dy];
    const riverSource = rivers.some(([outer, ...holes]) => areaPoint(outer, centre) && !holes.some((hole) => areaPoint(hole, centre)));
    const [x, z] = projection.forward(centre);
    return { id, x, z, col, row, elevation: 0, riverSource, inundated: false };
  });
  sources.push(...grid.filter((cell) => cell.riverSource));
  for (const cell of grid) {
    const nearest = sources.reduce((distance, source) => Math.min(distance, Math.hypot(cell.col - source.col, cell.row - source.row)), Infinity);
    cell.elevation = cell.riverSource ? 0.4 : 0.85 + nearest * 0.46 + 0.24 * Math.sin(cell.x * 0.003);
  }
  return { grid, west, north, dx, dy, projection, seedingAvailable: sources.length > 0 };
}

export function floodPlan(exercise: ReturnType<typeof buildFloodExercise>, graph: ReturnType<typeof buildPatnaGraph>, level: number) {
  const { west, north, dx, dy, projection, grid } = exercise;
  const flood = calculateFlood(level, grid);
  const dryLandCells = new Set(flood.cells.filter((cell) => cell.inundated && !cell.riverSource).map((cell) => cell.id));
  const coordinates: Position[][][] = [...dryLandCells].map((id) => {
    const { col, row } = grid[id];
    const left = west + col * dx;
    const top = north - row * dy;
    return [[[left, top], [left + dx, top], [left + dx, top - dy], [left, top - dy], [left, top]]];
  });
  const blocked = new Set(graph.edges.filter((edge) => {
    if (edge.bridge) return false;
    const from = graph.nodes.get(edge.from)!;
    const to = graph.nodes.get(edge.to)!;
    const steps = Math.max(2, Math.ceil(edge.lengthMeters / 45));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const [lon, lat] = projection.inverse([from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t]);
      const row = Math.floor((north - lat) / dy);
      const col = Math.floor((lon - west) / dx);
      if (row >= 0 && row < GRID_HEIGHT && col >= 0 && col < GRID_WIDTH && dryLandCells.has(row * GRID_WIDTH + col)) return true;
    }
    return false;
  }).map((edge) => edge.id));
  const geometry: Geometry = { type: 'MultiPolygon', coordinates };
  return { geometry, blocked, floodedLandCells: dryLandCells.size };
}
