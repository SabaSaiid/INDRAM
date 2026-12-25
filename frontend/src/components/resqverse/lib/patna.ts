export type Position = [longitude: number, latitude: number];
export type Bounds = [west: number, south: number, east: number, north: number];
export type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'MultiPoint' | 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString' | 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] }
  | { type: 'GeometryCollection'; geometries: Geometry[] };

export interface MapFeature {
  id: string;
  tags: Record<string, string | undefined>;
  geometry: Geometry;
  nodes?: number[];
}

export const LAYERS = ['roads', 'bridges', 'water', 'buildings', 'facilities', 'rail', 'parks'] as const;
export type Layer = typeof LAYERS[number];

export interface PatnaAsset {
  manifest: {
    name: string;
    bounds: Bounds;
    origin: Position;
    coverage: string;
    extractedAt: string;
    osmTimestamp: string;
    providerUrl: string;
    attributionUrl: string;
    license: string;
    counts: Record<Layer, number>;
    projection: string;
  };
  layers: Record<Layer, MapFeature[]>;
}

const radians = Math.PI / 180;
const metresPerDegree = 6371008.8 * radians;

export function localProjection([originLon, originLat]: Position) {
  const eastMetres = metresPerDegree * Math.cos(originLat * radians);
  return {
    forward: ([lon, lat]: Position): [number, number] => [(lon - originLon) * eastMetres, (originLat - lat) * metresPerDegree],
    inverse: ([x, z]: [number, number]): Position => [originLon + x / eastMetres, originLat - z / metresPerDegree],
  };
}

export function inBounds([lon, lat]: Position, [west, south, east, north]: Bounds) {
  return lon >= west && lon <= east && lat >= south && lat <= north;
}

export function splitGeometry(geometry: Geometry | null | undefined) {
  const points: Position[] = [];
  const lines: Position[][] = [];
  const polygons: Position[][][] = [];
  function visit(part: Geometry) {
    switch (part.type) {
      case 'Point': points.push(part.coordinates); break;
      case 'MultiPoint': points.push(...part.coordinates); break;
      case 'LineString': lines.push(part.coordinates); break;
      case 'MultiLineString': lines.push(...part.coordinates); break;
      case 'Polygon': polygons.push(part.coordinates); break;
      case 'MultiPolygon': polygons.push(...part.coordinates); break;
      case 'GeometryCollection': part.geometries.forEach(visit); break;
    }
  }
  if (geometry) visit(geometry);
  return { points, lines, polygons };
}

export function buildingHeight(tags: MapFeature['tags']) {
  const height = /^([\d.]+)\s*(m|ft)?$/.exec(tags.height?.trim() ?? '');
  const metres = height ? Number(height[1]) * (height[2] === 'ft' ? 0.3048 : 1) : 0;
  if (Number.isFinite(metres) && metres > 0) return { metres, estimated: false };
  const levels = Number(tags['building:levels']);
  return { metres: Number.isFinite(levels) && levels > 0 ? levels * 3 : tags.building === 'shed' ? 3 : 8, estimated: true };
}

/** First supplied position is useful for navigation without creating a new geometry. */
export function firstPosition(geometry: Geometry | null | undefined): Position | undefined {
  const { points, lines, polygons } = splitGeometry(geometry);
  return points[0] ?? lines[0]?.[0] ?? polygons[0]?.[0]?.[0];
}
