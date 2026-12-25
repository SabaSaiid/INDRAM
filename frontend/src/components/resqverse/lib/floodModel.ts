import type { FloodResult, GridCell, RoadEdge } from './simulationTypes';

export const GRID_WIDTH = 32;
export const GRID_HEIGHT = 26;
export const GRID_CELL_SIZE = 0.72;
export const WORLD_ORIGIN_X = -((GRID_WIDTH - 1) * GRID_CELL_SIZE) / 2;
export const WORLD_ORIGIN_Z = -((GRID_HEIGHT - 1) * GRID_CELL_SIZE) / 2;

function riverCenterline(x: number): number {
  return -2.25 + 0.13 * x + 1.15 * Math.sin(x * 0.19);
}

/** Fixed, deterministic synthetic terrain. It is not a surveyed elevation model. */
export function createTerrainGrid(): GridCell[] {
  const cells: GridCell[] = [];
  for (let row = 0; row < GRID_HEIGHT; row += 1) {
    for (let col = 0; col < GRID_WIDTH; col += 1) {
      const x = WORLD_ORIGIN_X + col * GRID_CELL_SIZE;
      const z = WORLD_ORIGIN_Z + row * GRID_CELL_SIZE;
      const distance = Math.abs(z - riverCenterline(x));
      const gentleRelief = 0.22 * Math.sin(x * 0.31) + 0.16 * Math.cos(z * 0.27);
      const urbanRise = 0.012 * (Math.abs(x) + Math.abs(z));
      const elevation = Math.max(0.25, 0.85 + distance * 0.29 + gentleRelief + urbanRise);
      cells.push({
        id: row * GRID_WIDTH + col,
        x,
        z,
        elevation,
        riverSource: distance <= 0.78,
        inundated: false,
      });
    }
  }
  return cells;
}

const TERRAIN = createTerrainGrid();

function neighbours(index: number): number[] {
  const row = Math.floor(index / GRID_WIDTH);
  const col = index % GRID_WIDTH;
  const result: number[] = [];
  if (row > 0) result.push(index - GRID_WIDTH);
  if (row < GRID_HEIGHT - 1) result.push(index + GRID_WIDTH);
  if (col > 0) result.push(index - 1);
  if (col < GRID_WIDTH - 1) result.push(index + 1);
  return result;
}

/**
 * Deterministic threshold-and-connectivity flood approximation.
 * Cells can flood only when below the water surface and connected to the fixed
 * river-source mask. This is intentionally not a hydraulic solver.
 */
export function calculateFlood(waterLevel: number, terrain: GridCell[] = TERRAIN): FloodResult {
  const level = Math.max(0, Math.min(6, Number.isFinite(waterLevel) ? waterLevel : 0));
  const flooded = new Set<number>();
  const queue: number[] = [];

  for (const cell of terrain) {
    if (cell.riverSource && cell.elevation <= level) {
      flooded.add(cell.id);
      queue.push(cell.id);
    }
  }

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of neighbours(current)) {
      if (flooded.has(next)) continue;
      if (terrain[next].elevation <= level) {
        flooded.add(next);
        queue.push(next);
      }
    }
  }

  const cells = terrain.map((cell) => ({ ...cell, inundated: flooded.has(cell.id) }));
  return {
    waterLevel: level,
    cells,
    inundatedCellIds: flooded,
    inundatedCount: flooded.size,
    inundatedPercent: (flooded.size / terrain.length) * 100,
  };
}

export function cellAtWorld(x: number, z: number): GridCell | undefined {
  const col = Math.round((x - WORLD_ORIGIN_X) / GRID_CELL_SIZE);
  const row = Math.round((z - WORLD_ORIGIN_Z) / GRID_CELL_SIZE);
  if (col < 0 || col >= GRID_WIDTH || row < 0 || row >= GRID_HEIGHT) return undefined;
  return TERRAIN[row * GRID_WIDTH + col];
}

export function isPointInundated(x: number, z: number, flood: FloodResult): boolean {
  const cell = cellAtWorld(x, z);
  return Boolean(cell && flood.inundatedCellIds.has(cell.id));
}

function segmentIsInundated(edge: RoadEdge, nodes: Map<string, { x: number; z: number }>, flood: FloodResult): boolean {
  if (edge.bridge) return false;
  const from = nodes.get(edge.from);
  const to = nodes.get(edge.to);
  if (!from || !to) return false;
  const samples = Math.max(2, Math.ceil(edge.lengthMeters / 45));
  for (let step = 0; step <= samples; step += 1) {
    const t = step / samples;
    if (isPointInundated(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, flood)) {
      return true;
    }
  }
  return false;
}

export function deriveClosedRoadIds(
  edges: RoadEdge[],
  nodes: Map<string, { x: number; z: number }>,
  flood: FloodResult
): Set<string> {
  return new Set(edges.filter((edge) => segmentIsInundated(edge, nodes, flood)).map((edge) => edge.id));
}

export function getTerrainSnapshot(): GridCell[] {
  return TERRAIN.map((cell) => ({ ...cell }));
}
