import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFlood, deriveClosedRoadIds } from '../../src/components/resqverse/lib/floodModel.ts';
import { ROAD_EDGES, ROAD_NODES } from '../../src/components/resqverse/lib/roadGraph.ts';
import { indexRoadNodes } from '../../src/components/resqverse/lib/pathfinding.ts';

test('flood output is deterministic for a fixed water level', () => {
  const first = calculateFlood(2.1);
  const second = calculateFlood(2.1);
  assert.equal(first.inundatedCount, second.inundatedCount);
  assert.deepEqual([...first.inundatedCellIds], [...second.inundatedCellIds]);
  assert.deepEqual(first.cells.map((cell) => cell.elevation), second.cells.map((cell) => cell.elevation));
});

test('inundated cells are monotonic as water level rises', () => {
  const low = calculateFlood(1.2);
  const medium = calculateFlood(2.1);
  const high = calculateFlood(3.2);
  assert.ok(low.inundatedCount <= medium.inundatedCount);
  assert.ok(medium.inundatedCount <= high.inundatedCount);
  for (const id of low.inundatedCellIds) assert.ok(medium.inundatedCellIds.has(id));
  for (const id of medium.inundatedCellIds) assert.ok(high.inundatedCellIds.has(id));
});

test('road closures are derived from the flood grid and bridges remain open', () => {
  const flood = calculateFlood(2.1);
  const closed = deriveClosedRoadIds(ROAD_EDGES, indexRoadNodes(ROAD_NODES), flood);
  for (const edge of ROAD_EDGES) {
    if (edge.bridge) assert.equal(closed.has(edge.id), false);
  }
  assert.ok(closed.size > 0);
  assert.ok(closed.size < ROAD_EDGES.length);
});
