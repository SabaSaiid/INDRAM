import type { BuildingFootprint, ResponseAsset, RoadEdge, RoadNode } from './simulationTypes';

const xs = [-10.8, -3.6, 3.6, 10.8];
const zs = [-7.2, -2.4, 2.4, 7.2];

export const ROAD_NODES: RoadNode[] = zs.flatMap((z, row) =>
  xs.map((x, col) => {
    const id = `n-${row}-${col}`;
    const special = row === 3 && col === 0
      ? { id: 'west-depot', label: 'West staging area', kind: 'depot' as const }
      : row === 0 && col === 3
        ? { id: 'north-shelter', label: 'North relief shelter', kind: 'shelter' as const }
        : row === 3 && col === 3
          ? { id: 'east-hospital', label: 'East district hospital', kind: 'hospital' as const }
          : row === 0 && col === 0
            ? { id: 'south-depot', label: 'South staging area', kind: 'depot' as const }
            : { id, label: `Intersection ${row * 4 + col + 1}`, kind: 'intersection' as const };
    return { ...special, x, z };
  })
);

const nodeId = (row: number, col: number) => {
  if (row === 3 && col === 0) return 'west-depot';
  if (row === 0 && col === 3) return 'north-shelter';
  if (row === 3 && col === 3) return 'east-hospital';
  if (row === 0 && col === 0) return 'south-depot';
  return `n-${row}-${col}`;
};

export const ROAD_EDGES: RoadEdge[] = (() => {
  const edges: RoadEdge[] = [];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const from = nodeId(row, col);
      if (col < 3) {
        const to = nodeId(row, col + 1);
        edges.push({ id: `h-${row}-${col}`, from, to, lengthMeters: 720 });
      }
      if (row < 3) {
        const to = nodeId(row + 1, col);
        // Two raised crossings are represented as bridges; they remain passable
        // in this simplified surface-water model.
        const bridge = ((row === 0 || row === 1) && (col === 1 || col === 2));
        edges.push({ id: `v-${row}-${col}`, from, to, lengthMeters: 480, bridge });
      }
    }
  }
  return edges;
})();

export const RESPONSE_ASSETS: ResponseAsset[] = [
  { id: 'boat-04', callsign: 'RESCUE 04', type: 'Rescue boat', nodeId: 'west-depot', readiness: 'Available', task: 'Standby at west staging area' },
  { id: 'med-02', callsign: 'MEDIC 02', type: 'Ambulance', nodeId: 'south-depot', readiness: 'Available', task: 'Standby at south staging area' },
  { id: 'relief-01', callsign: 'RELIEF 01', type: 'Relief unit', nodeId: 'east-hospital', readiness: 'Available', task: 'Standby at east district hospital' },
];

export const DESTINATIONS = ROAD_NODES.filter((node) => node.kind === 'shelter' || node.kind === 'hospital');

export const BUILDINGS: BuildingFootprint[] = (() => {
  const result: BuildingFootprint[] = [];
  let index = 0;
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const x = -9.2 + col * 2.95 + (row % 2) * 0.3;
      const z = -6.1 + row * 2.75;
      // Keep the main street corridors open and give buildings a fixed footprint.
      if (Math.abs(x - Math.round(x / 3.6) * 3.6) < 0.72) continue;
      if (Math.abs(z - Math.round(z / 2.4) * 2.4) < 0.52) continue;
      index += 1;
      result.push({
        id: `structure-${index}`,
        x,
        z,
        width: 0.95 + (index % 3) * 0.18,
        depth: 0.8 + (index % 2) * 0.2,
        height: 0.7 + (index % 5) * 0.34,
      });
    }
  }
  return result;
})();
