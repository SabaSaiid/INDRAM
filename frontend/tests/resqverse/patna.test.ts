import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activeRecords, type HazardSnapshot } from '../../src/components/resqverse/lib/hazards.ts';
import { buildingHeight, localProjection, splitGeometry, type PatnaAsset } from '../../src/components/resqverse/lib/patna.ts';
import { buildFloodExercise, floodPlan } from '../../src/components/resqverse/lib/patna-exercise.ts';
import { findRoute } from '../../src/components/resqverse/lib/pathfinding.ts';
import { attachFacilities, buildPatnaGraph, osmName } from '../../src/components/resqverse/lib/road-viz.ts';

const asset = JSON.parse(readFileSync(new URL('../../public/resqverse/patna.json', import.meta.url), 'utf8')) as PatnaAsset;

test('Patna metric transform has a north-up sign, real scale and round-trips', () => {
  const { forward, inverse } = localProjection(asset.manifest.origin);
  const sample: [number, number] = [85.178, 25.635];
  const [x, z] = forward(sample);
  assert.ok(x > 500 && x < 600);
  assert.ok(z < -200);
  assert.deepEqual(inverse([x, z]), sample);
  assert.equal(buildingHeight({ height: '28 ft' }).estimated, false);
  assert.deepEqual(buildingHeight({ 'building:levels': '4' }), { metres: 12, estimated: true });
});

test('OSM route honors traversal direction and grade-separated geometry', () => {
  const fixture: PatnaAsset = { ...asset, layers: { ...asset.layers, roads: [
    { id: 'way/1', tags: { highway: 'primary', oneway: '-1', bridge: 'yes' }, nodes: [1, 2],
      geometry: { type: 'LineString', coordinates: [[85.16, 25.62], [85.17, 25.62]] } },
    { id: 'way/2', tags: { highway: 'residential', tunnel: 'yes' }, nodes: [3, 4],
      geometry: { type: 'LineString', coordinates: [[85.165, 25.61], [85.165, 25.63]] } },
    { id: 'way/3', tags: { highway: 'service', access: 'private' }, nodes: [1, 4],
      geometry: { type: 'LineString', coordinates: [[85.16, 25.62], [85.165, 25.63]] } },
  ] } };
  const graph = buildPatnaGraph(fixture);
  const nodes = Array.from(graph.nodes.values());
  assert.equal(graph.edges.length, 2);
  assert.ok(graph.edges[0].bridge && graph.edges[1].tunnel);
  assert.ok(findRoute(nodes, graph.edges, '2', '1').found);
  assert.equal(findRoute(nodes, graph.edges, '1', '2').found, false);
  assert.equal(findRoute(nodes, graph.edges, '4', '1').found, false);
});

test('cached Patna exercise and closure reroute are deterministic on mapped roads', () => {
  const graph = buildPatnaGraph(asset);
  const facilities = attachFacilities(asset, graph);
  const start = facilities.find((item) => osmName(item.feature).startsWith('Patna Medical'))!;
  const finish = facilities.find((item) => osmName(item.feature).startsWith('Tripolia'))!;
  assert.ok(start && finish);
  const nodes = Array.from(graph.nodes.values());
  const baseline = findRoute(nodes, graph.edges, start.nodeId, finish.nodeId);
  assert.ok(baseline.found && baseline.distanceMeters > 0);
  const choice = baseline.edgeIds[Math.floor(baseline.edgeIds.length / 2)];
  const reroute = findRoute(nodes, graph.edges, start.nodeId, finish.nodeId, new Set([choice]));
  assert.ok(reroute.found && reroute.distanceMeters > baseline.distanceMeters);
  const exercise = buildFloodExercise(asset);
  assert.ok(exercise.seedingAvailable);
  const low = floodPlan(exercise, graph, 1.25);
  const high = floodPlan(exercise, graph, 2.55);
  assert.ok(high.floodedLandCells > low.floodedLandCells && high.blocked.size > low.blocked.size);
  assert.ok(graph.edges.filter((edge) => edge.bridge).every((edge) => !high.blocked.has(edge.id)));
  assert.deepEqual(high, floodPlan(exercise, graph, 2.55));
});

test('scenario store never supplies records to the live feed and no geometry yields no shapes', () => {
  const record = { id: 'source:record' };
  const snapshot = { events: [record] } as HazardSnapshot;
  assert.deepEqual(activeRecords('live', null), []);
  assert.deepEqual(activeRecords('live', snapshot), [record]);
  assert.deepEqual(activeRecords('scenario', snapshot), []);
  assert.deepEqual(splitGeometry(null), { points: [], lines: [], polygons: [] });
  assert.deepEqual(splitGeometry({ type: 'Point', coordinates: [85.17, 25.62] }).polygons, []);
});
