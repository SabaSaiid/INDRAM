import type { RoadEdge, RoadNode, RouteResult } from './simulationTypes';

/** Deterministic shortest path with edge length as cost and straight-line distance as a lower bound. */
export function findRoute(
  nodes: RoadNode[],
  edges: RoadEdge[],
  startId: string,
  destinationId: string,
  closedEdgeIds: ReadonlySet<string> = new Set(),
  averageSpeedKmh = 24
): RouteResult {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  if (!nodeById.has(startId) || !nodeById.has(destinationId)) {
    return { found: false, nodeIds: [], edgeIds: [], distanceMeters: 0, etaMinutes: 0 };
  }
  if (startId === destinationId) {
    return { found: true, nodeIds: [startId], edgeIds: [], distanceMeters: 0, etaMinutes: 0 };
  }

  const destination = nodeById.get(destinationId)!;
  // The legacy exercise uses a different scale. Bound the heuristic by every
  // edge's cost per coordinate unit so it remains admissible on both graphs.
  let scale = 1;
  const adjacency = new Map<string, Array<{ to: string; edge: RoadEdge }>>();
  nodes.forEach((node) => adjacency.set(node.id, []));
  edges.forEach((edge) => {
    if (edge.direction !== 'reverse') adjacency.get(edge.from)?.push({ to: edge.to, edge });
    if (edge.direction !== 'forward') adjacency.get(edge.to)?.push({ to: edge.from, edge });
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    if (from && to) {
      const extent = Math.hypot(to.x - from.x, to.z - from.z);
      if (extent > 0) scale = Math.min(scale, edge.lengthMeters / extent);
    }
  });
  adjacency.forEach((list) => list.sort((a, b) => a.edge.id.localeCompare(b.edge.id)));

  const distances = new Map(nodes.map((node) => [node.id, Number.POSITIVE_INFINITY]));
  const previous = new Map<string, { nodeId: string; edgeId: string }>();
  const visited = new Set<string>();
  distances.set(startId, 0);

  while (visited.size < nodes.length) {
    let current: string | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const node of nodes) {
      const candidate = (distances.get(node.id) ?? Number.POSITIVE_INFINITY) + scale * Math.hypot(destination.x - node.x, destination.z - node.z);
      if (!visited.has(node.id) && candidate < best) {
        best = candidate;
        current = node.id;
      }
    }
    if (current === null || !Number.isFinite(best)) break;
    if (current === destinationId) break;
    visited.add(current);

    for (const neighbour of adjacency.get(current) ?? []) {
      if (visited.has(neighbour.to) || closedEdgeIds.has(neighbour.edge.id)) continue;
      const candidate = distances.get(current)! + neighbour.edge.lengthMeters;
      if (candidate < (distances.get(neighbour.to) ?? Number.POSITIVE_INFINITY)) {
        distances.set(neighbour.to, candidate);
        previous.set(neighbour.to, { nodeId: current, edgeId: neighbour.edge.id });
      }
    }
  }

  const distanceMeters = distances.get(destinationId) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(distanceMeters)) {
    return { found: false, nodeIds: [], edgeIds: [], distanceMeters: 0, etaMinutes: 0 };
  }

  const nodeIds = [destinationId];
  const edgeIds: string[] = [];
  let cursor = destinationId;
  while (cursor !== startId) {
    const step = previous.get(cursor);
    if (!step) return { found: false, nodeIds: [], edgeIds: [], distanceMeters: 0, etaMinutes: 0 };
    edgeIds.push(step.edgeId);
    cursor = step.nodeId;
    nodeIds.push(cursor);
  }
  nodeIds.reverse();
  edgeIds.reverse();
  const safeSpeed = Math.max(1, averageSpeedKmh);
  return {
    found: true,
    nodeIds,
    edgeIds,
    distanceMeters,
    etaMinutes: (distanceMeters / 1000 / safeSpeed) * 60,
  };
}

export function indexRoadNodes(nodes: RoadNode[]): Map<string, RoadNode> {
  return new Map(nodes.map((node) => [node.id, node]));
}
