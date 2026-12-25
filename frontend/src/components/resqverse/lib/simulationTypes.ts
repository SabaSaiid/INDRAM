export interface GridCell {
  id: number;
  x: number;
  z: number;
  elevation: number;
  riverSource: boolean;
  inundated: boolean;
}

export interface FloodResult {
  waterLevel: number;
  cells: GridCell[];
  inundatedCellIds: Set<number>;
  inundatedCount: number;
  inundatedPercent: number;
}

export interface RoadNode {
  id: string;
  label: string;
  x: number;
  z: number;
  kind: 'intersection' | 'depot' | 'shelter' | 'hospital';
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  lengthMeters: number;
  bridge?: boolean;
  direction?: 'both' | 'forward' | 'reverse';
}

export interface RouteResult {
  found: boolean;
  nodeIds: string[];
  edgeIds: string[];
  distanceMeters: number;
  etaMinutes: number;
}

export interface ResponseAsset {
  id: string;
  callsign: string;
  type: 'Rescue boat' | 'Ambulance' | 'Relief unit';
  nodeId: string;
  readiness: 'Available' | 'Deployed';
  task: string;
}

export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}
