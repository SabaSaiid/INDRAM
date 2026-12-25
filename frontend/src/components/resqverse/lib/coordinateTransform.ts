export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Convert real GeoJSON coordinates into a local visual frame around the event centre. */
export function geographicOffsetToScene(
  point: [number, number],
  centre: GeoPoint,
  worldUnitsPerKm = 0.045
): [number, number] {
  const [lng, lat] = point;
  const northKm = (lat - centre.lat) * 111.32;
  const eastKm = (lng - centre.lng) * 111.32 * Math.cos((centre.lat * Math.PI) / 180);
  return [eastKm * worldUnitsPerKm, -northKm * worldUnitsPerKm];
}

/** Extract only coordinates present in Polygon/MultiPolygon GeoJSON; invalid input stays absent. */
export function extractBoundaryRings(raw: string | null | undefined): Array<Array<[number, number]>> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { type?: string; coordinates?: unknown; geometry?: { type?: string; coordinates?: unknown } };
    const geometry = parsed.type === 'Feature' ? parsed.geometry : parsed;
    if (!geometry || !Array.isArray(geometry.coordinates)) return [];
    const coordinates = geometry.coordinates as unknown[];
    const rings: Array<Array<[number, number]>> = [];
    const append = (ring: unknown) => {
      if (!Array.isArray(ring)) return;
      const points = ring.filter((point): point is [number, number] =>
        Array.isArray(point) && typeof point[0] === 'number' && Number.isFinite(point[0]) && typeof point[1] === 'number' && Number.isFinite(point[1])
      );
      if (points.length >= 3) rings.push(points);
    };
    if (geometry.type === 'Polygon') coordinates.forEach(append);
    if (geometry.type === 'MultiPolygon') {
      coordinates.forEach((polygon) => Array.isArray(polygon) && polygon.forEach(append));
    }
    return rings;
  } catch {
    return [];
  }
}
