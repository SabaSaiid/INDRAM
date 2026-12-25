'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Activity, AlertTriangle, ChevronDown, CircleDot, Clock3, Crosshair, Layers3, MapPinned,
  Pause, Play, RadioTower, RefreshCw, Route, ShieldCheck, SlidersHorizontal,
  Waves, Wifi, WifiOff, X,
} from 'lucide-react';
import { fetchEventDetail, fetchEvents, type ApiEvent, type EventDetail } from '@/lib/api';
import { useIndraWebSocket } from '@/lib/useIndraWebSocket';
import type { LiveSceneFocus } from './ResqverseScene';

import { DEFAULT_SCENARIO } from './lib/scenarioFixtures';
import { calculateFlood, deriveClosedRoadIds, isPointInundated } from './lib/floodModel';
import { BUILDINGS, DESTINATIONS, RESPONSE_ASSETS, ROAD_EDGES, ROAD_NODES } from './lib/roadGraph';
import { findRoute, indexRoadNodes } from './lib/pathfinding';
import type { ResponseAsset } from './lib/simulationTypes';

const ResqverseScene = dynamic(() => import('./ResqverseScene'), {
  ssr: false,
  loading: () => <div className="flex h-full min-h-[360px] items-center justify-center rounded-xl border border-white/10 bg-[#07111a] text-[11px] text-slate-400">Initialising 3D response scene…</div>,
});

const panel = 'rounded-xl border border-white/10 bg-[#0c1b26]';
const eyebrow = 'text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500';
const label = 'text-[11px] font-medium text-slate-300';
const metricNumber = 'font-mono text-[21px] font-semibold tracking-tight text-slate-100';

function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

function statusPill(status: string) {
  const normalized = status.toLowerCase();
  const critical = normalized.includes('critical') || normalized.includes('high');
  const positive = normalized.includes('verified') || normalized.includes('approved');
  return `inline-flex items-center rounded-md border px-2 py-1 text-[9px] font-bold uppercase tracking-wider ${critical ? 'border-rose-400/25 bg-rose-400/10 text-rose-300' : positive ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300' : 'border-amber-300/25 bg-amber-300/10 text-amber-200'}`;
}

export default function ResqverseWorkspace() {
  const [mode, setMode] = useState<'simulation' | 'live'>('simulation');
  const [waterLevel, setWaterLevel] = useState(DEFAULT_SCENARIO.initialWaterLevel);
  const [isRunning, setIsRunning] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [elapsedTicks, setElapsedTicks] = useState(0);
  const [selectedAssetId, setSelectedAssetId] = useState(RESPONSE_ASSETS[0].id);
  const [assets, setAssets] = useState<ResponseAsset[]>(() => RESPONSE_ASSETS.map((asset) => ({ ...asset })));
  const [destinationId, setDestinationId] = useState(DESTINATIONS[0]?.id ?? 'north-shelter');
  const [routeOptimized, setRouteOptimized] = useState(false);
  const [showFlood, setShowFlood] = useState(true);
  const [showRoads, setShowRoads] = useState(true);
  const [showBuildings, setShowBuildings] = useState(true);
  const [showAssets, setShowAssets] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const flood = useMemo(() => calculateFlood(waterLevel), [waterLevel]);
  const nodeMap = useMemo(() => indexRoadNodes(ROAD_NODES), []);
  const closedRoadIds = useMemo(() => deriveClosedRoadIds(ROAD_EDGES, nodeMap, flood), [nodeMap, flood]);
  const affectedStructures = useMemo(() => BUILDINGS.filter((building) => isPointInundated(building.x, building.z, flood)).length, [flood]);
  const selectedAsset = assets.find((asset) => asset.id === selectedAssetId) ?? assets[0];
  const destination = DESTINATIONS.find((item) => item.id === destinationId) ?? DESTINATIONS[0];

  const baselineRoute = useMemo(() => selectedAsset && destination
    ? findRoute(ROAD_NODES, ROAD_EDGES, selectedAsset.nodeId, destination.id)
    : null, [selectedAsset, destination]);
  const safeRoute = useMemo(() => routeOptimized && selectedAsset && destination
    ? findRoute(ROAD_NODES, ROAD_EDGES, selectedAsset.nodeId, destination.id, closedRoadIds)
    : null, [routeOptimized, selectedAsset, destination, closedRoadIds]);

  useEffect(() => {
    if (waterLevel >= DEFAULT_SCENARIO.maxWaterLevel && isRunning) setIsRunning(false);
  }, [waterLevel, isRunning]);

  useEffect(() => {
    if (!isRunning || mode !== 'simulation') return;
    const timer = window.setInterval(() => {
      setWaterLevel((current) => {
        return Math.min(DEFAULT_SCENARIO.maxWaterLevel, current + 0.075 * speed);
      });
      setElapsedTicks((tick) => tick + 1);
    }, 1200 / speed);
    return () => window.clearInterval(timer);
  }, [isRunning, mode, speed]);

  const resetScenario = useCallback(() => {
    setIsRunning(false);
    setWaterLevel(DEFAULT_SCENARIO.initialWaterLevel);
    setSpeed(1);
    setElapsedTicks(0);
    setAssets(RESPONSE_ASSETS.map((asset) => ({ ...asset })));
    setSelectedAssetId(RESPONSE_ASSETS[0].id);
    setDestinationId(DESTINATIONS[0]?.id ?? 'north-shelter');
    setRouteOptimized(false);
    setNotice('Scenario reset to its deterministic starting state.');
  }, []);

  const deploySelectedAsset = useCallback(() => {
    if (!selectedAsset || !destination) return;
    if (!safeRoute?.found) {
      setNotice('No safe route is available. Select another destination or lower the simulated water level.');
      return;
    }
    setAssets((current) => current.map((asset) => asset.id === selectedAsset.id
      ? { ...asset, readiness: 'Deployed', task: `Assigned to ${destination.label}` }
      : asset));
    setNotice(`${selectedAsset.callsign} assigned in the local scenario to ${destination.label}. No real dispatch was made.`);
  }, [selectedAsset, destination, safeRoute]);

  const [liveEvents, setLiveEvents] = useState<ApiEvent[]>([]);
  const [liveStatus, setLiveStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [selectedLiveEventId, setSelectedLiveEventId] = useState<string | null>(null);
  const [liveDetail, setLiveDetail] = useState<EventDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [liveRefreshTick, setLiveRefreshTick] = useState(0);
  const { connected, subscribe } = useIndraWebSocket();

  useEffect(() => subscribe('resqverse-workspace', (message) => {
    if (message.type === 'VERIFIED_EVENT' || message.type === 'EVENT_REVIEWED') {
      setLiveRefreshTick((tick) => tick + 1);
    }
  }), [subscribe]);

  useEffect(() => {
    if (mode !== 'live') return;
    let cancelled = false;
    setLiveStatus('loading');
    setLiveError(null);
    fetchEvents({ time_range: '7d', limit: 50 })
      .then((events) => {
        if (cancelled) return;
        setLiveEvents(events);
        setLiveStatus('ready');
        setSelectedLiveEventId((current) => current && events.some((event) => event.id === current) ? current : events[0]?.id ?? null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLiveEvents([]);
        setSelectedLiveEventId(null);
        setLiveStatus('error');
        setLiveError(error instanceof Error ? error.message : 'The INDRAM event API could not be reached.');
      });
    return () => { cancelled = true; };
  }, [mode, liveRefreshTick]);

  useEffect(() => {
    if (mode !== 'live' || !selectedLiveEventId) {
      setLiveDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetchEventDetail(selectedLiveEventId).then((detail) => {
      if (!cancelled) setLiveDetail(detail);
    }).finally(() => {
      if (!cancelled) setDetailLoading(false);
    });
    return () => { cancelled = true; };
  }, [mode, selectedLiveEventId]);

  const selectedLiveEvent = liveEvents.find((event) => event.id === selectedLiveEventId) ?? null;
  const liveLatitude = liveDetail?.center?.lat ?? selectedLiveEvent?.lat;
  const liveLongitude = liveDetail?.center?.lng ?? selectedLiveEvent?.lng;
  const liveFocus: LiveSceneFocus | null = selectedLiveEvent
    && typeof liveLatitude === 'number' && Number.isFinite(liveLatitude)
    && typeof liveLongitude === 'number' && Number.isFinite(liveLongitude)
    ? {
        id: selectedLiveEvent.id,
        label: selectedLiveEvent.event_code || selectedLiveEvent.eventType,
        lat: liveLatitude,
        lng: liveLongitude,
        boundaryGeoJson: liveDetail?.boundary_geojson ?? null,
      }
    : null;

  const setModeSafely = (nextMode: 'simulation' | 'live') => {
    setIsRunning(false);
    setNotice(null);
    setMode(nextMode);
  };

  const layerToggle = (title: string, active: boolean, toggle: (value: boolean) => void, color: string) => (
    <button key={title} onClick={() => toggle(!active)} aria-pressed={active} className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/[0.045] focus:outline-none focus:ring-2 focus:ring-cyan-400">
      <span className="flex items-center gap-2 text-[11px] text-slate-300"><span className="h-2 w-2 rounded-full" style={{ background: active ? color : '#43515c' }} />{title}</span>
      <span className={`h-[17px] w-[30px] rounded-full border p-[2px] transition ${active ? 'border-cyan-300/50 bg-cyan-400/25' : 'border-white/10 bg-slate-800'}`}><span className={`block h-[11px] w-[11px] rounded-full bg-slate-100 transition ${active ? 'translate-x-[12px]' : ''}`} /></span>
    </button>
  );

  return (
    <div className="space-y-3 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#091722] px-4 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.12)]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/10 text-cyan-200"><Waves size={20} /></div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><p className="text-[15px] font-bold tracking-[0.12em] text-white">RESQVERSE</p><span className="rounded border border-white/10 px-1.5 py-0.5 text-[8px] font-bold tracking-[0.16em] text-slate-500">INDRAM WORKSPACE</span></div>
            <p className="mt-0.5 text-[10px] text-slate-400">3D Disaster Response &amp; Scenario Planning</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-white/10 bg-[#07121b] p-1" role="group" aria-label="Workspace mode">
            <button onClick={() => setModeSafely('simulation')} aria-pressed={mode === 'simulation'} className={`rounded-md px-3 py-1.5 text-[10px] font-semibold tracking-wide transition ${mode === 'simulation' ? 'bg-cyan-400/15 text-cyan-200 shadow-inner' : 'text-slate-500 hover:text-slate-200'}`}>SCENARIO SIMULATION</button>
            <button onClick={() => setModeSafely('live')} aria-pressed={mode === 'live'} className={`rounded-md px-3 py-1.5 text-[10px] font-semibold tracking-wide transition ${mode === 'live' ? 'bg-emerald-400/15 text-emerald-200 shadow-inner' : 'text-slate-500 hover:text-slate-200'}`}>LIVE INDRAM</button>
          </div>
          {mode === 'simulation' ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300/20 bg-amber-300/10 px-2.5 py-2 text-[9px] font-bold tracking-wide text-amber-200"><AlertTriangle size={11} /> SYNTHETIC DATA · NOT LIVE</span>
          ) : (
            <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-[9px] font-bold tracking-wide ${liveStatus === 'error' ? 'border-rose-300/25 bg-rose-300/10 text-rose-300' : 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200'}`}>
              {liveStatus === 'error' ? <WifiOff size={11} /> : <RadioTower size={11} />}{liveStatus === 'error' ? 'API UNAVAILABLE' : liveStatus === 'loading' ? 'FETCHING INDRAM' : 'INDRAM API'}
            </span>
          )}
        </div>
      </header>

      {mode === 'simulation' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-[10px] text-amber-100/90">
          <span className="flex items-center gap-2"><AlertTriangle size={12} className="shrink-0 text-amber-300" />SIMULATION · SYNTHETIC DATA · NOT LIVE FIELD CONDITIONS</span>
          <span className="text-amber-100/55">Illustrative model only — not an operational forecast or dispatch instruction.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_310px]">
        <section className={`${panel} min-w-0 p-2.5`} aria-label="Operational scene">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,.7)]" /><span className="text-[10px] font-bold tracking-[0.14em] text-slate-300">{mode === 'simulation' ? 'RIVERINE DISTRICT · PATNA / BIHAR INSPIRED' : 'LIVE EVENT GEOGRAPHIC FOCUS'}</span></div>
            <span className="text-[9px] font-mono text-slate-600">{mode === 'simulation' ? 'GRID 32 × 26 · PROCEDURAL' : selectedLiveEvent ? `${selectedLiveEvent.lat.toFixed(4)}° N / ${selectedLiveEvent.lng.toFixed(4)}° E` : 'NO EVENT SELECTED'}</span>
          </div>
          <div className="h-[clamp(370px,58vh,650px)] min-h-[370px]">
            <ResqverseScene
              mode={mode}
              flood={flood}
              nodes={ROAD_NODES}
              edges={ROAD_EDGES}
              closedRoadIds={closedRoadIds}
              buildings={BUILDINGS}
              assets={assets}
              selectedAssetId={selectedAssetId}
              baselineRoute={baselineRoute}
              safeRoute={safeRoute}
              showFlood={showFlood}
              showRoads={showRoads}
              showAssets={showAssets}
              showRoutes={showRoutes}
              showBuildings={showBuildings}
              liveFocus={liveFocus}
              onSelectAsset={setSelectedAssetId}
            />
          </div>
          {mode === 'live' && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-white/10 bg-[#07131d] px-3 py-2 text-[10px] leading-5 text-slate-400">
              <MapPinned size={13} className="mt-0.5 shrink-0 text-cyan-300" />
              {selectedLiveEvent
                ? 'The marker and any boundary outline come from the selected INDRAM event. This coordinate frame contains no synthetic streets, terrain, population or response assets.'
                : 'Live view contains no scenario fixtures. Select an event from the incident list when the INDRAM API returns one.'}
            </div>
          )}
        </section>

        <aside className="space-y-3" aria-label="Scenario and incident controls">
          {mode === 'simulation' ? (
            <>
              <section className={`${panel} p-3.5`}>
                <div className="mb-3 flex items-center justify-between"><div><p className={eyebrow}>Scenario controls</p><h2 className="mt-1 text-[13px] font-semibold text-white">Flood response</h2></div><span className="rounded-md border border-cyan-300/20 bg-cyan-300/10 px-2 py-1 text-[9px] font-bold text-cyan-200">LOCAL SIM</span></div>
                <label className="mb-2 flex items-center justify-between"><span className={label}>Water surface level</span><span className="font-mono text-[12px] font-semibold text-cyan-200">{waterLevel.toFixed(2)} m <span className="text-[9px] text-slate-500">SIM</span></span></label>
                <input aria-label="Simulated water level" type="range" min={DEFAULT_SCENARIO.minWaterLevel} max={DEFAULT_SCENARIO.maxWaterLevel} step="0.05" value={waterLevel} onChange={(event) => { setWaterLevel(Number(event.target.value)); setRouteOptimized(false); }} className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-cyan-300" />
                <div className="mt-1 flex justify-between text-[9px] text-slate-600"><span>{DEFAULT_SCENARIO.minWaterLevel.toFixed(1)} m · low</span><span>{DEFAULT_SCENARIO.maxWaterLevel.toFixed(1)} m · high</span></div>
                <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                  <button onClick={() => setIsRunning((running) => !running)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-300 px-3 py-2 text-[11px] font-bold text-[#06212b] transition hover:bg-cyan-200 focus:outline-none focus:ring-2 focus:ring-cyan-200">{isRunning ? <Pause size={13} /> : <Play size={13} />}{isRunning ? 'Pause' : 'Run Response Simulation'}</button>
                  <select aria-label="Simulation speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="rounded-lg border border-white/10 bg-[#07131d] px-2 text-[10px] text-slate-200 outline-none focus:ring-2 focus:ring-cyan-400"><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select>
                  <button onClick={resetScenario} aria-label="Reset scenario" title="Reset scenario" className="flex items-center justify-center rounded-lg border border-white/10 px-2.5 text-slate-300 transition hover:bg-white/5"><RefreshCw size={14} /></button>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-2.5"><span className="text-[9px] text-slate-500">SIMULATION CLOCK</span><span className="font-mono text-[10px] text-slate-300">T+{String(elapsedTicks).padStart(2, '0')} steps <span className="text-slate-600">· {(elapsedTicks * 2).toString().padStart(2, '0')} min est.</span></span></div>
              </section>

              <section className={`${panel} p-3.5`}>
                <div className="mb-2 flex items-center justify-between"><p className={eyebrow}>Computed impact · SIM</p><Activity size={14} className="text-cyan-300" /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><p data-testid="flood-cell-count" className={metricNumber}>{flood.inundatedCount.toLocaleString('en-IN')}</p><p className="mt-0.5 text-[9px] text-slate-500">Inundated cells</p></div>
                  <div><p data-testid="closed-road-count" className={metricNumber}>{closedRoadIds.size}</p><p className="mt-0.5 text-[9px] text-slate-500">Road segments closed</p></div>
                  <div><p className={metricNumber}>{affectedStructures}</p><p className="mt-0.5 text-[9px] text-slate-500">Scenario structures affected</p></div>
                  <div><p className={metricNumber}>{flood.inundatedPercent.toFixed(1)}%</p><p className="mt-0.5 text-[9px] text-slate-500">Grid area inundated</p></div>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all duration-300" style={{ width: `${flood.inundatedPercent}%` }} /></div>
              </section>

              <section className={`${panel} p-3.5`}>
                <div className="mb-2 flex items-center justify-between"><p className={eyebrow}>Scene layers</p><Layers3 size={14} className="text-slate-500" /></div>
                <div className="space-y-0.5">
                  {layerToggle('Flood extent', showFlood, setShowFlood, '#38bdf8')}
                  {layerToggle('Road network', showRoads, setShowRoads, '#94a3b8')}
                  {layerToggle('Scenario structures', showBuildings, setShowBuildings, '#64748b')}
                  {layerToggle('Response assets', showAssets, setShowAssets, '#34d399')}
                  {layerToggle('Route overlays', showRoutes, setShowRoutes, '#22d3ee')}
                </div>
              </section>

              <section className={`${panel} p-3.5`}>
                <div className="mb-3 flex items-center justify-between"><p className={eyebrow}>Response assets · simulated</p><CircleDot size={14} className="text-emerald-300" /></div>
                <div className="space-y-1.5">
                  {assets.map((asset) => (
                    <button key={asset.id} onClick={() => { setSelectedAssetId(asset.id); setRouteOptimized(false); }} aria-pressed={selectedAssetId === asset.id} className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition ${selectedAssetId === asset.id ? 'border-cyan-300/35 bg-cyan-300/[0.08]' : 'border-white/[0.07] bg-[#07131d] hover:bg-white/[0.04]'}`}>
                      <span><span className="block text-[10px] font-bold tracking-wide text-slate-100">{asset.callsign}</span><span className="mt-0.5 block text-[9px] text-slate-500">{asset.type}</span></span>
                      <span className={`rounded px-1.5 py-1 text-[8px] font-bold uppercase tracking-wide ${asset.readiness === 'Deployed' ? 'bg-amber-300/10 text-amber-200' : 'bg-emerald-300/10 text-emerald-200'}`}>{asset.readiness}</span>
                    </button>
                  ))}
                </div>
                {selectedAsset && (
                  <div className="mt-3 border-t border-white/[0.07] pt-3">
                    <div className="flex items-center justify-between"><span className={label}>{selectedAsset.callsign} assignment</span><span className="text-[9px] text-slate-500">{selectedAsset.task}</span></div>
                    <label className="mt-2 block text-[9px] text-slate-500" htmlFor="resqverse-destination">Safe destination</label>
                    <select id="resqverse-destination" value={destinationId} onChange={(event) => { setDestinationId(event.target.value); setRouteOptimized(false); }} className="mt-1 w-full rounded-lg border border-white/10 bg-[#07131d] px-2.5 py-2 text-[10px] text-slate-200 outline-none focus:ring-2 focus:ring-cyan-400">
                      {DESTINATIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                    <button onClick={() => setRouteOptimized(true)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-[10px] font-bold text-cyan-100 transition hover:bg-cyan-300/15 focus:outline-none focus:ring-2 focus:ring-cyan-400"><Route size={13} />Optimize safe routes</button>
                    <button onClick={deploySelectedAsset} disabled={!safeRoute?.found} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-[10px] font-bold text-emerald-100 transition hover:bg-emerald-300/15 disabled:cursor-not-allowed disabled:opacity-40"><ShieldCheck size={13} />Assign asset in simulation</button>
                    {safeRoute && <div className="mt-2 rounded-lg bg-[#07131d] px-2.5 py-2 text-[9px] text-slate-400">{safeRoute.found ? <><span className="font-semibold text-cyan-200">Safe route found</span><span className="mx-1 text-slate-600">·</span>{formatDistance(safeRoute.distanceMeters)}<span className="mx-1 text-slate-600">·</span>{safeRoute.etaMinutes.toFixed(1)} min est.</> : <span className="font-semibold text-rose-300">No safe route found</span>}<p className="mt-1 text-[8px] text-slate-600">Baseline path intersects {baselineRoute?.edgeIds.filter((id) => closedRoadIds.has(id)).length ?? 0} closed segments.</p></div>}
                  </div>
                )}
              </section>
            </>
          ) : (
            <>
              <section className={`${panel} p-3.5`}>
                <div className="mb-3 flex items-center justify-between"><div><p className={eyebrow}>INDRAM source of truth</p><h2 className="mt-1 text-[13px] font-semibold text-white">Incident events</h2></div><button onClick={() => setLiveRefreshTick((tick) => tick + 1)} title="Refresh live events" className="rounded-md border border-white/10 p-2 text-slate-300 hover:bg-white/5"><RefreshCw size={13} /></button></div>
                <div className="mb-3 flex items-center justify-between text-[9px] text-slate-500"><span className="inline-flex items-center gap-1.5">{connected ? <Wifi size={11} className="text-emerald-300" /> : <WifiOff size={11} className="text-slate-500" />}{connected ? 'Shared WebSocket connected' : 'WebSocket disconnected'}</span><span>API window · last 7 days</span></div>
                {liveStatus === 'loading' && <div className="rounded-lg border border-white/[0.07] bg-[#07131d] p-4 text-center text-[10px] text-slate-400">Loading events from the INDRAM API…</div>}
                {liveStatus === 'error' && <div className="rounded-lg border border-rose-300/20 bg-rose-300/[0.06] p-3"><p className="flex items-center gap-2 text-[11px] font-semibold text-rose-200"><WifiOff size={13} />Live INDRAM backend unavailable</p><p className="mt-1.5 break-words text-[10px] leading-5 text-rose-100/60">{liveError}</p><p className="mt-2 text-[9px] text-slate-500">No synthetic incidents have been substituted.</p></div>}
                {liveStatus === 'ready' && liveEvents.length === 0 && <div className="rounded-lg border border-white/[0.07] bg-[#07131d] p-4 text-center"><CircleDot size={17} className="mx-auto text-slate-600" /><p className="mt-2 text-[11px] font-medium text-slate-300">No events returned</p><p className="mt-1 text-[9px] text-slate-500">The INDRAM API returned an empty event list for this window.</p></div>}
                {liveStatus === 'ready' && liveEvents.length > 0 && <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
                  {liveEvents.map((event) => <button key={event.id} onClick={() => setSelectedLiveEventId(event.id)} aria-pressed={selectedLiveEventId === event.id} className={`w-full rounded-lg border p-2.5 text-left transition ${selectedLiveEventId === event.id ? 'border-cyan-300/35 bg-cyan-300/[0.08]' : 'border-white/[0.07] bg-[#07131d] hover:bg-white/[0.04]'}`}>
                    <div className="flex items-center justify-between gap-2"><span className="truncate text-[10px] font-semibold text-slate-100">{event.event_code || event.eventType}</span><span className={statusPill(event.severity)}>{event.severity}</span></div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[9px] text-slate-500"><span className="truncate">{event.city || event.state || 'Location unresolved'}</span><span className="shrink-0">{event.verification || event.review_status}</span></div>
                  </button>)}
                </div>}
              </section>

              <section className={`${panel} p-3.5`}>
                <div className="mb-2 flex items-center justify-between"><p className={eyebrow}>Selected event · API data</p><Crosshair size={14} className="text-cyan-300" /></div>
                {!selectedLiveEvent && <p className="text-[10px] leading-5 text-slate-500">Select an event returned by INDRAM to inspect its real identity, verification state and available geometry.</p>}
                {selectedLiveEvent && <>
                  <h3 className="text-[12px] font-semibold text-white">{selectedLiveEvent.eventType}</h3>
                  <p className="mt-1 font-mono text-[9px] text-slate-500">{selectedLiveEvent.event_code} · {selectedLiveEvent.id}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-[#07131d] p-2"><p className={eyebrow}>Severity</p><p className="mt-1 text-[11px] font-semibold text-slate-200">{selectedLiveEvent.severity}</p></div>
                    <div className="rounded-lg bg-[#07131d] p-2"><p className={eyebrow}>Confidence</p><p className="mt-1 font-mono text-[11px] font-semibold text-slate-200">{Number.isFinite(selectedLiveEvent.confidence_score) ? `${(selectedLiveEvent.confidence_score * 100).toFixed(1)}%` : 'Unavailable'}</p></div>
                    <div className="rounded-lg bg-[#07131d] p-2"><p className={eyebrow}>Verification</p><p className="mt-1 text-[10px] font-semibold text-slate-200">{selectedLiveEvent.verification || 'Unavailable'}</p></div>
                    <div className="rounded-lg bg-[#07131d] p-2"><p className={eyebrow}>Review status</p><p className="mt-1 text-[10px] font-semibold text-slate-200">{selectedLiveEvent.review_status || 'Unavailable'}</p></div>
                  </div>
                  <div className="mt-2 rounded-lg bg-[#07131d] p-2.5 text-[9px] leading-5 text-slate-400"><p><span className="text-slate-500">Coordinates:</span> {liveFocus ? `${liveFocus.lat.toFixed(5)}, ${liveFocus.lng.toFixed(5)}` : 'Unavailable — not plotted'}</p><p><span className="text-slate-500">Boundary:</span> {detailLoading ? 'Loading…' : !liveDetail ? 'Event detail unavailable' : liveDetail.boundary_geojson ? 'Geometry supplied by event detail' : 'Not supplied by API'}</p><p><span className="text-slate-500">Verification receipt:</span> {detailLoading ? 'Loading…' : !liveDetail ? 'Event detail unavailable' : liveDetail.verification_receipt ? 'Available from event detail' : 'Not available from event detail'}</p></div>
                  {liveDetail?.verification_receipt && <div className="mt-2 rounded-lg border border-white/[0.07] p-2.5"><p className={eyebrow}>Evidence summary · receipt fields</p><div className="mt-1 space-y-1">{Object.entries(liveDetail.verification_receipt).slice(0, 4).map(([key, value]) => <div key={key} className="flex items-start justify-between gap-2 text-[9px]"><span className="text-slate-500">{key.replace(/_/g, ' ')}</span><span className="max-w-[150px] break-words text-right text-slate-300">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</span></div>)}</div></div>}
                </>}
              </section>
            </>
          )}
        </aside>
      </div>

      {mode === 'simulation' ? (
        <section className={`${panel} p-3`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><Clock3 size={14} className="text-cyan-300" /><div><p className={eyebrow}>Scenario timeline</p><p className="mt-0.5 text-[10px] text-slate-300">Water-level progression · deterministic input</p></div></div>
            <span className="font-mono text-[10px] text-slate-400">{waterLevel.toFixed(2)} / {DEFAULT_SCENARIO.maxWaterLevel.toFixed(1)} m</span>
          </div>
          <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-slate-800"><div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-600 via-cyan-400 to-amber-300 transition-all duration-300" style={{ width: `${((waterLevel - DEFAULT_SCENARIO.minWaterLevel) / (DEFAULT_SCENARIO.maxWaterLevel - DEFAULT_SCENARIO.minWaterLevel)) * 100}%` }} /><div className="absolute inset-y-0 w-px bg-white/80" style={{ left: `${((DEFAULT_SCENARIO.initialWaterLevel - DEFAULT_SCENARIO.minWaterLevel) / (DEFAULT_SCENARIO.maxWaterLevel - DEFAULT_SCENARIO.minWaterLevel)) * 100}%` }} /></div>
          <div className="mt-2 flex justify-between text-[8px] uppercase tracking-wider text-slate-600"><span>Initial state</span><span>Rising river threshold</span><span>Maximum scenario level</span></div>
        </section>
      ) : (
        <section className={`${panel} flex flex-wrap items-center justify-between gap-2 p-3`}><span className="flex items-center gap-2 text-[10px] text-slate-400"><ShieldCheck size={13} className="text-emerald-300" />Live mode is read-only here. Simulation controls cannot mutate INDRAM event records.</span><span className="font-mono text-[9px] text-slate-600">SOURCE: EXISTING INDRAM API + SHARED /ws/events</span></section>
      )}

      {notice && mode === 'simulation' && <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-2 text-[10px] text-cyan-100"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss notice" className="shrink-0 text-cyan-200/60 hover:text-cyan-100"><X size={13} /></button></div>}

      <details className="rounded-xl border border-white/10 bg-[#091722] px-3 py-2.5 text-[10px] text-slate-400">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-slate-300"><span className="inline-flex items-center gap-2"><SlidersHorizontal size={13} className="text-cyan-300" />Simulation assumptions &amp; limitations</span><ChevronDown size={13} className="text-slate-500" /></summary>
        <div className="mt-2 grid gap-2 border-t border-white/[0.07] pt-2 sm:grid-cols-2">
          <p>Terrain is procedural with deterministic synthetic elevation values. A cell floods when its elevation is below the selected water level and it is connected to the fixed river-source mask.</p>
          <p>Road closure is derived from the same inundation grid. Two elevated crossings are marked as bridges and remain traversable in this simplified model.</p>
          <p>Route distance uses fixed graph edge lengths. ETA uses an assumed average speed of 24 km/h; it is a simulation estimate, not a field travel prediction.</p>
          <p>This model does not calculate hydraulic flow, velocity, depth at structures, structural damage, affected population, casualties, or actual rescue dispatch.</p>
        </div>
      </details>
    </div>
  );
}
