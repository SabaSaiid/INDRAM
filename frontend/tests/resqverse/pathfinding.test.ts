import test from 'node:test';
import assert from 'node:assert/strict';
import { findRoute } from '../../src/components/resqverse/lib/pathfinding.ts';
import type { RoadEdge, RoadNode } from '../../src/components/resqverse/lib/simulationTypes.ts';

const nodes: RoadNode[] = [
  { id: 'a', label: 'A', x: 0, z: 0, kind: 'depot' },
  { id: 'b', label: 'B', x: 1, z: 0, kind: 'intersection' },
  { id: 'c', label: 'C', x: 0, z: 1, kind: 'intersection' },
  { id: 'd', label: 'D', x: 2, z: 0, kind: 'shelter' },
];
const edges: RoadEdge[] = [
  { id: 'ab', from: 'a', to: 'b', lengthMeters: 100 },
  { id: 'bd', from: 'b', to: 'd', lengthMeters: 100 },
  { id: 'ac', from: 'a', to: 'c', lengthMeters: 150 },
  { id: 'cd', from: 'c', to: 'd', lengthMeters: 150 },
];

test('Dijkstra returns the shortest path in a known graph', () => {
  const route = findRoute(nodes, edges, 'a', 'd');
  assert.equal(route.found, true);
  assert.deepEqual(route.nodeIds, ['a', 'b', 'd']);
  assert.equal(route.distanceMeters, 200);
});

test('pathfinding avoids a flooded edge when a safe alternative exists', () => {
  const route = findRoute(nodes, edges, 'a', 'd', new Set(['ab']));
  assert.equal(route.found, true);
  assert.deepEqual(route.nodeIds, ['a', 'c', 'd']);
  assert.equal(route.distanceMeters, 300);
});

test('pathfinding reports unreachable when all connecting edges are blocked', () => {
  const route = findRoute(nodes, edges, 'a', 'd', new Set(['ab', 'bd', 'ac', 'cd']));
  assert.equal(route.found, false);
  assert.deepEqual(route.nodeIds, []);
});

test('pathfinding is deterministic for repeated identical inputs', () => {
  const first = findRoute(nodes, edges, 'a', 'd', new Set(['ab']));
  const second = findRoute(nodes, edges, 'a', 'd', new Set(['ab']));
  assert.deepEqual(first, second);
});


test('default flood scenario produces a distinct safe route around closed roads', async () => {
  const { calculateFlood, deriveClosedRoadIds } = await import('../../src/components/resqverse/lib/floodModel.ts');
  const { ROAD_EDGES, ROAD_NODES } = await import('../../src/components/resqverse/lib/roadGraph.ts');
  const closed = deriveClosedRoadIds(ROAD_EDGES, new Map(ROAD_NODES.map((node) => [node.id, node])), calculateFlood(2.1));
  const baseline = findRoute(ROAD_NODES, ROAD_EDGES, 'west-depot', 'north-shelter');
  const safe = findRoute(ROAD_NODES, ROAD_EDGES, 'west-depot', 'north-shelter', closed);
  assert.equal(safe.found, true);
  assert.ok(baseline.edgeIds.some((id) => closed.has(id)));
  assert.ok(safe.edgeIds.every((id) => !closed.has(id)));
  assert.notDeepEqual(safe.edgeIds, baseline.edgeIds);
});
