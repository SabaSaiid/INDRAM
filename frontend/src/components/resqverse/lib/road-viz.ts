import { firstPosition, inBounds, localProjection, splitGeometry, type MapFeature, type PatnaAsset, type Position } from './patna.ts';
import type { RoadEdge, RoadNode } from './simulationTypes';

export type PatnaEdge = RoadEdge & { wayId: string; tunnel: boolean; direction: 'both' | 'forward' | 'reverse' };

const restricted = new Set(['no', 'private', 'agricultural', 'forestry', 'emergency', 'permit']);
const motorRoad = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$/;

export function buildPatnaGraph(asset: PatnaAsset) {
  const { origin, bounds } = asset.manifest;
  const projection = localProjection(origin);
  const nodes = new Map<string, RoadNode>();
  const edges: PatnaEdge[] = [];
  const ways = new Map(asset.layers.roads.map((way) => [way.id, way]));
  for (const way of asset.layers.roads) {
    const { tags, geometry } = way;
    if (!way.nodes || geometry.type !== 'LineString' || !motorRoad.test(tags.highway ?? '')) continue;
    if (restricted.has(tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access ?? '')) continue;
    const direction = tags.oneway === '-1' ? 'reverse' : ['yes', '1', 'true'].includes(tags.oneway ?? '') ||
      (!tags.oneway && (tags.junction === 'roundabout' || tags.highway === 'motorway')) ? 'forward' : 'both';
    const { coordinates } = geometry;
    const sourceNodes = way.nodes;
    const nodeAt = (index: number) => {
      const id = String(sourceNodes[index]);
      const existing = nodes.get(id);
      if (existing) return existing;
      const [x, z] = projection.forward(coordinates[index]);
      const node: RoadNode = { id, x, z, label: tags.name ?? way.id, kind: 'intersection' };
      nodes.set(id, node);
      return node;
    };
    for (let index = 1; index < way.nodes.length; index += 1) {
      if (!inBounds(geometry.coordinates[index - 1], bounds) || !inBounds(geometry.coordinates[index], bounds)) continue;
      const from = nodeAt(index - 1);
      const to = nodeAt(index);
      const lengthMeters = Math.hypot(to.x - from.x, to.z - from.z);
      if (!lengthMeters) continue;
      edges.push({ id: `${way.id}:${index}`, from: from.id, to: to.id, lengthMeters, wayId: way.id, direction,
        bridge: Boolean(tags.bridge && tags.bridge !== 'no'), tunnel: Boolean(tags.tunnel && tags.tunnel !== 'no') });
    }
  }
  return { nodes, edges, ways, lengthMeters: edges.reduce((sum, edge) => sum + edge.lengthMeters, 0) };
}

export function areaPoint(ring: Position[], point: Position) {
  let inside = false;
  for (let index = 1; index < ring.length; index += 1) {
    const [ax, ay] = ring[index - 1];
    const [bx, by] = ring[index];
    if ((ay > point[1]) !== (by > point[1]) && point[0] < ax + (bx - ax) * (point[1] - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function crosses(a: Position, b: Position, c: Position, d: Position) {
  const orient = (p: Position, q: Position, r: Position) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
}

export function facilityPosition(feature: MapFeature) {
  return firstPosition(feature.geometry);
}

export function attachFacilities(asset: PatnaAsset, graph: ReturnType<typeof buildPatnaGraph>, maximum = 120) {
  const { forward, inverse } = localProjection(asset.manifest.origin);
  const water = asset.layers.water.map((feature) => splitGeometry(feature.geometry));
  const barriers = [...water.flatMap((feature) => feature.lines), ...water.flatMap((feature) => feature.polygons.flat())];
  return asset.layers.facilities.flatMap((feature) => {
    const position = facilityPosition(feature);
    if (!position || !inBounds(position, asset.manifest.bounds)) return [];
    const [x, z] = forward(position);
    const candidates = [...graph.nodes.values()].flatMap((node) => {
      const distance = Math.hypot(node.x - x, node.z - z);
      return distance <= maximum ? [{ node, distance }] : [];
    }).sort((a, b) => a.distance - b.distance || a.node.id.localeCompare(b.node.id));
    const match = candidates.find(({ node }) => {
      const point = inverse([node.x, node.z]);
      return !water.some(({ polygons }) => polygons.some(([outer, ...holes]) => areaPoint(outer, point) && !holes.some((hole) => areaPoint(hole, point)))) &&
        !barriers.some((line) => line.some((vertex, index) => index > 0 && crosses(position, point, line[index - 1], vertex)));
    });
    return match ? [{ feature, nodeId: match.node.id, distance: match.distance }] : [];
  });
}

export function osmName(feature: MapFeature) {
  return feature.tags['name:en'] ?? feature.tags.name ?? `${feature.tags.amenity?.replaceAll('_', ' ') ?? 'Mapped facility'} · ${feature.id}`;
}
