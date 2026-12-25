'use client';

import { useEffect, useMemo, useState } from 'react';
import { HAZARDS, type HazardEvent, type Scope } from './lib/hazards';
import { splitGeometry, type Bounds, type Geometry, type Position } from './lib/patna';

interface StateFeature {
  properties: { ST_NM: string };
  geometry: Geometry;
}

function scopeBounds(scope: Scope, assetBounds: Bounds): Bounds {
  switch (scope) {
    case 'global': return [-180, -72, 180, 82];
    case 'india': return [66, 4, 99, 38];
    case 'bihar': return [82.8, 23.9, 88.8, 28.1];
    case 'region': {
      const [west, south, east, north] = assetBounds;
      return [(east + west) / 2 - 1.1, (north + south) / 2 - 1, (east + west) / 2 + 1.1, (north + south) / 2 + 1];
    }
    default: return assetBounds;
  }
}

export default function ContextMap({ scope, bounds, events, selectedId, onSelect }: { scope: Scope; bounds: Bounds;
  events: HazardEvent[]; selectedId?: string; onSelect: (id: string) => void }) {
  const [states, setStates] = useState<StateFeature[]>([]);
  const [land, setLand] = useState<Position[][][]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/geo/india_states_simplified.json', { signal: controller.signal }).then((response) => {
      if (!response.ok) throw new Error('Context boundaries unavailable');
      return response.json() as Promise<{ features: StateFeature[] }>;
    }).then((data) => setStates(data.features)).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (scope !== 'global' || land.length) return;
    const controller = new AbortController();
    fetch('/resqverse/world-land.geojson', { signal: controller.signal }).then((response) => {
      if (!response.ok) throw new Error('World land layer unavailable');
      return response.json() as Promise<{ features: { geometry: Geometry }[] }>;
    }).then((data) => setLand(data.features.flatMap((feature) => splitGeometry(feature.geometry).polygons))).catch(() => {});
    return () => controller.abort();
  }, [scope, land.length]);
  const [west, south, east, north] = scopeBounds(scope, bounds);
  const width = 800;
  const height = Math.min(560, Math.max(340, width * (north - south) / (east - west) * 0.9));
  const project = ([lon, lat]: Position): Position => [(lon - west) / (east - west) * width, (north - lat) / (north - south) * height];
  const trace = (points: Position[], close: boolean) => points.map((point, index) => `${index ? 'L' : 'M'}${project(point).map((coordinate) => coordinate.toFixed(2)).join(',')}`).join(' ') + (close ? ' Z' : '');
  const boundaries = useMemo(() => states.map((state) => ({ name: state.properties.ST_NM,
    polygons: splitGeometry(state.geometry).polygons })), [states]);
  const [left, top] = project([bounds[0], bounds[3]]);
  const [right, bottom] = project([bounds[2], bounds[1]]);
  const ordered = [...events.filter((item) => item.id !== selectedId), ...events.filter((item) => item.id === selectedId)];
  return <svg className="rv-context-map" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Geographic context of source event geometry and the Patna study area">
    <rect width={width} height={height} fill="#0f2434" />
    {scope === 'global' && land.map((polygon, index) => <path key={index} className="rv-world-land"
      d={polygon.map((ring) => trace(ring, true)).join(' ')} fill="#253d4d" fillRule="evenodd" stroke="#355364" strokeWidth={0.65} />)}
    {boundaries.map((state) => <path key={state.name} d={state.polygons.flatMap((polygon) => polygon.map((ring) => trace(ring, true))).join(' ')}
      fill={state.name === 'Bihar' ? '#2c544b' : '#213848'} fillRule="evenodd" stroke="#365263" strokeWidth={0.7} />)}
    <rect x={left} y={top} width={right - left} height={bottom - top} fill="none" stroke="#86eacf" strokeWidth={2} />
    <text x={right + 7} y={top - 4} fill="#b4f1e1" fontSize={12}>Patna</text>
    {ordered.map((event) => {
      const selected = event.id === selectedId;
      const color = (HAZARDS[event.hazard_type] ?? HAZARDS.other)[2];
      const { points, lines, polygons } = splitGeometry(event.geometry);
      return <g key={event.id} onClick={() => onSelect(event.id)} className="rv-context-event">
        <title>{event.title}</title>
        {points.map((point, index) => { const [x, y] = project(point); const size = selected ? 7 : 4;
          return <path key={index} d={`M${x},${y - size} l${size},${size} l${-size},${size} l${-size},${-size} z`}
            fill={color} stroke={selected ? '#fff' : '#0e202c'} strokeWidth={selected ? 2 : 1} />; })}
        {lines.map((line, index) => <path key={`line-${index}`} d={trace(line, false)} fill="none" stroke={color} strokeWidth={selected ? 3 : 1.5} />)}
        {polygons.map((polygon, index) => <path key={`polygon-${index}`} d={polygon.map((ring) => trace(ring, true)).join(' ')}
          fill={color} fillOpacity={0.26} fillRule="evenodd" stroke={color} strokeWidth={selected ? 2.5 : 1.25} />)}
      </g>;
    })}
  </svg>;
}
