'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Box, Crosshair, Database, Globe2, Layers3, MapPin, Navigation, Play, RefreshCw, Route, ScanLine, Timer, X } from 'lucide-react';
import { fetchHazardSnapshot } from '@/lib/api';
import { Badge, CitySummary, EmptyFeed, EventDetail, LAYER_NAMES, SourcesPanel, timeLabel } from './HazardPanels';
import ContextMap from './ContextMap';
import type { SceneOverlay } from '@/components/client-only/PatnaCityScene';
import { activeRecords, DATA_CLASS, geometryLabel, HAZARDS, type Days, type HazardSnapshot, type HazardType, type Scope } from './lib/hazards';
import { LAYERS, firstPosition, inBounds, localProjection, type Layer, type PatnaAsset, type Position } from './lib/patna';
import { attachFacilities, buildPatnaGraph, facilityPosition, osmName } from './lib/road-viz';
import { buildFloodExercise, floodPlan } from './lib/patna-exercise';
import { findRoute } from './lib/pathfinding';
import './resqverse.css';

const PatnaCityScene = dynamic(() => import('@/components/client-only/PatnaCityScene'), { ssr: false, loading: () => <div className="rv-map-loading">Preparing city view…</div> });
const tabs = [['city', 'City Twin', Box], ['feed', 'Hazard Feed', Activity], ['planner', 'Response Planner', Route],
  ['scenario', 'Scenario Lab', ScanLine], ['sources', 'Data Sources', Database]] as const;
type Tab = typeof tabs[number][0];
type PlanSelection = { startId: string; finishId: string; planned: boolean };
const emptySelection: PlanSelection = { startId: '', finishId: '', planned: false };
const scopes = { patna: 'Patna study area', region: 'Patna · 100 km region', bihar: 'Bihar', india: 'India', global: 'Global context' } as const;
const initialLevel = 1.25;
const speed = 24;
const demoSteps = [[0, 'Explore the cached Patna geometry and OSM attribution.'], [10, 'Browse live hazards in India and inspect a source record if available.'],
  [25, 'Review provider health, freshness and collection coverage.'], [40, 'Compare two routes between mapped facilities in a flood exercise.'],
  [60, 'Raise the exercise water level and watch street access change.'], [80, 'Return to Live Data and review the source panel.']] as const;

export default function ResqverseWorkspace() {
  const [asset, setAsset] = useState<PatnaAsset | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>('patna');
  const [days, setDays] = useState<Days>(7);
  const [tab, setTab] = useState<Tab>('city');
  const [mode, setMode] = useState<'live' | 'scenario'>('live');
  const [view, setView] = useState<'2d' | '3d'>('3d');
  const [context, setContext] = useState(false);
  const [layers, setLayers] = useState<ReadonlySet<Layer>>(new Set(LAYERS));
  const [focus, setFocus] = useState<{ position?: Position; revision: number }>({ revision: 0 });
  const [snapshot, setSnapshot] = useState<HazardSnapshot | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [hazard, setHazard] = useState<HazardType | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preset, setPreset] = useState<'flood' | 'fire'>('flood');
  const [waterLevel, setWaterLevel] = useState(initialLevel);
  const [manual, setManual] = useState<string | null>(null);
  const [livePlan, setLivePlan] = useState<PlanSelection>(emptySelection);
  const [scenarioPlan, setScenarioPlan] = useState<PlanSelection>(emptySelection);
  const [assigned, setAssigned] = useState(false);
  const [demo, setDemo] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/resqverse/patna.json', { signal: controller.signal }).then((response) => {
      if (!response.ok) throw new Error('The cached OpenStreetMap asset could not be loaded.');
      return response.json() as Promise<PatnaAsset>;
    }).then(setAsset).catch((error: Error) => {
      if (!controller.signal.aborted) setAssetError(error.message);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (mode !== 'live') return;
    let active = true;
    const check = () => {
      setLoading(true);
      setSourceError(null);
      fetchHazardSnapshot(scope, days).then((data) => {
        if (!active) return;
        setSnapshot(data);
      }).catch(() => {
        if (!active) return;
        setSnapshot(null);
        setSourceError('INDRAM could not reach the live hazard API. The offline Patna city snapshot is still available.');
      }).finally(() => { if (active) setLoading(false); });
    };
    check();
    const timer = window.setInterval(check, 180_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [scope, days, refresh, mode]);

  const currentSnapshot = snapshot?.scope === scope && snapshot.days === days ? snapshot : null;
  const records = useMemo(() => activeRecords(mode, currentSnapshot).filter((event) =>
    (hazard === 'all' || event.hazard_type === hazard) && (!search.trim() ||
      [event.title, event.area_name, event.source_name, event.original_event_type].some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())))),
  [mode, currentSnapshot, hazard, search]);
  const selected = records.find((event) => event.id === selectedId) ?? records[0];
  const position = selected?.map_focus ?? firstPosition(selected?.geometry);
  const localSelection = asset && position && inBounds(position, asset.manifest.bounds) ? position : undefined;
  const sourcesUp = currentSnapshot?.sources.filter((source) => source.status.startsWith('CONNECTED')).length ?? 0;
  const machineSources = currentSnapshot?.sources.filter((source) => !source.reference_only && source.status !== 'NEEDS_CREDENTIALS').length ?? 0;
  const partial = currentSnapshot != null && sourcesUp < machineSources;
  const availabilityError = sourceError ?? (!loading && currentSnapshot && sourcesUp === 0 ? 'No machine source could be verified as available.' : null);

  const graph = useMemo(() => asset ? buildPatnaGraph(asset) : null, [asset]);
  const facilities = useMemo(() => asset && graph ? attachFacilities(asset, graph).sort((a, b) => osmName(a.feature).localeCompare(osmName(b.feature))) : [], [asset, graph]);
  const exercise = useMemo(() => asset ? buildFloodExercise(asset) : null, [asset]);
  const isScenario = mode === 'scenario';
  const { startId, finishId, planned } = isScenario ? scenarioPlan : livePlan;
  const showContext = context && scope !== 'patna' && !isScenario;
  const flood = useMemo(() => graph && exercise && isScenario && preset === 'flood' ? floodPlan(exercise, graph, waterLevel) : null,
    [graph, exercise, isScenario, preset, waterLevel]);
  const start = facilities.find((facility) => facility.feature.id === startId) ?? facilities.find((facility) => osmName(facility.feature).startsWith('Patna Medical')) ?? facilities[0];
  const finish = facilities.find((facility) => facility.feature.id === finishId) ?? facilities.find((facility) => osmName(facility.feature).startsWith('Tripolia')) ?? facilities.at(-1);
  const baseline = useMemo(() => graph && start && finish ? findRoute([...graph.nodes.values()], graph.edges, start.nodeId, finish.nodeId, undefined, speed) : null,
    [graph, start, finish]);
  const blocked = useMemo(() => {
    const edges = new Set<string>();
    if (isScenario) {
      flood?.blocked.forEach((id) => edges.add(id));
      if (manual) edges.add(manual);
    }
    return edges;
  }, [flood, isScenario, manual]);
  const exerciseRoute = useMemo(() => isScenario && graph && start && finish && planned ? findRoute([...graph.nodes.values()], graph.edges,
    start.nodeId, finish.nodeId, blocked, speed) : null, [isScenario, graph, start, finish, planned, blocked]);

  useEffect(() => {
    if (exerciseRoute && !exerciseRoute.found) setAssigned(false);
  }, [exerciseRoute]);

  const overlays = useMemo(() => {
    const geometry: SceneOverlay[] = [];
    if (!asset) return geometry;
    if (!isScenario) {
      const otherRecords = records.filter((event) => event.id !== selected?.id).slice(0, 39);
      for (const event of [...otherRecords, ...(selected ? [selected] : [])]) {
        if (event.geometry) geometry.push({ id: event.id, geometry: event.geometry, color: (HAZARDS[event.hazard_type] ?? HAZARDS.other)[2], selected: event.id === selected?.id });
      }
    }
    if (flood?.floodedLandCells) geometry.push({ id: 'exercise-water', geometry: flood.geometry, color: '#51baff', weight: 3 });
    const fire = isScenario && preset === 'fire' && finish ? facilityPosition(finish.feature) : undefined;
    if (fire) geometry.push({ id: 'exercise-fire', geometry: { type: 'Point', coordinates: fire }, color: '#ff916c', selected: true });
    if (!graph) return geometry;
    const project = localProjection(asset.manifest.origin);
    const pointAt = (id: string) => {
      const { x, z } = graph.nodes.get(id)!;
      return project.inverse([x, z]);
    };
    if (blocked.size) geometry.push({ id: 'exercise-closures', geometry: { type: 'MultiLineString', coordinates: graph.edges
      .filter((edge) => blocked.has(edge.id)).map((edge) => [pointAt(edge.from), pointAt(edge.to)]) }, color: '#ff887d', weight: 13 });
    if (planned && baseline?.found && baseline.nodeIds.length > 1) geometry.push({ id: 'baseline', geometry: { type: 'LineString', coordinates: baseline.nodeIds.map(pointAt) },
      color: isScenario ? '#dfcda0' : '#81edc8', weight: 25 });
    if (exerciseRoute?.found && exerciseRoute.nodeIds.length > 1) geometry.push({ id: 'exercise-route', geometry: { type: 'LineString', coordinates: exerciseRoute.nodeIds.map(pointAt) }, color: '#76edba', weight: 14 });
    if (isScenario && start && assigned && exerciseRoute?.found) geometry.push({ id: 'exercise-unit', geometry: { type: 'Point', coordinates: pointAt(start.nodeId) }, color: '#76edba' });
    return geometry;
  }, [asset, isScenario, records, selected, flood, preset, finish, graph, blocked, planned, baseline, exerciseRoute, start, assigned]);

  function changeTab(next: Tab) {
    if (next === 'scenario') setMode('scenario');
    if (next === 'feed') setMode('live');
    setTab(next);
  }

  function resetScenario() {
    setWaterLevel(initialLevel);
    setManual(null);
    setAssigned(false);
    setScenarioPlan(emptySelection);
  }

  function updatePlan(change: Partial<PlanSelection>) {
    const setPlan = isScenario ? setScenarioPlan : setLivePlan;
    setPlan((previous) => ({ ...previous, ...change }));
    if (isScenario && ('startId' in change || 'finishId' in change)) {
      setManual(null);
      setAssigned(false);
    }
  }

  function setMapFocus(point?: Position) {
    setContext(false);
    setFocus((previous) => ({ position: point, revision: previous.revision + 1 }));
  }

  useEffect(() => {
    if (demo === null) return;
    const timer = window.setTimeout(() => setDemo(demo === 89 ? null : demo + 1), 1000);
    return () => window.clearTimeout(timer);
  }, [demo]);

  useEffect(() => {
    switch (demo) {
      case 0:
        setMode('live'); setTab('city'); setScope('patna'); setView('3d'); setHazard('all'); setSearch(''); setMapFocus(); break;
      case 10: setMode('live'); setTab('feed'); setScope('india'); setDays(30); break;
      case 25: setTab('sources'); break;
      case 40: setMode('scenario'); setPreset('flood'); setTab('planner'); setWaterLevel(initialLevel); setManual(null); setAssigned(false);
        setScenarioPlan({ ...emptySelection, planned: true }); break;
      case 60: setTab('scenario'); setWaterLevel(2.55); break;
      case 80: setMode('live'); setTab('sources'); break;
    }
  }, [demo]);

  const demoStep = demo === null ? null : [...demoSteps].reverse().find(([time]) => demo >= time);
  const empty = <EmptyFeed loading={loading} error={availabilityError} partial={partial} />;
  const closureId = baseline?.edgeIds[Math.floor(baseline.edgeIds.length / 2)];
  const closureEdge = graph?.edges.find((edge) => edge.id === closureId);
  const closureWay = closureEdge && graph?.ways.get(closureEdge.wayId);
  const panelTitle = tabs.find(([id]) => id === tab)?.[1];

  return <div className="rv-workspace">
    <header className="rv-header">
      <div className="rv-heading"><div className="rv-brand-icon"><Box size={23} strokeWidth={1.5} /></div>
        <div><div className="rv-kicker">INDRAM / RESPONSE OPERATIONS</div><h1>RESQVERSE</h1></div></div>
      <div className="rv-command">
        <div className="rv-mode" aria-label="Data mode"><button type="button" aria-pressed={!isScenario} data-mode="live" onClick={() => { setMode('live'); setTab('city'); }}>Live Data</button>
          <button type="button" aria-pressed={isScenario} data-mode="scenario" onClick={() => changeTab('scenario')}>Scenario Lab</button></div>
        <button type="button" className="rv-action rv-demo-button" onClick={() => setDemo(demo === null ? 0 : null)}>{demo === null ? <Play size={14} /> : <X size={14} />}{demo === null ? '90-sec demo' : 'End demo'}</button>
      </div>
    </header>

    <nav className="rv-tabs" aria-label="RESQVERSE workspace">
      {tabs.map(([id, title, Icon]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => changeTab(id)}><Icon size={15} />{title}</button>)}
    </nav>

    {demoStep && <div className="rv-demo" role="status"><Timer size={17} /><strong>{demo}s / 90s</strong><span>{demoStep[1]}</span>
      <button type="button" onClick={() => setDemo(demoSteps.find(([time]) => time > (demo ?? 0))?.[0] ?? null)}>Next step <ArrowRight size={14} /></button></div>}

    <div className="rv-command-strip">
      {isScenario ? <div className="rv-synthetic" role="status"><ScanLine size={15} /> SCENARIO · SYNTHETIC · NOT LIVE</div> : <div className="rv-selectors">
        <label><MapPin size={15} /><span className="sr-only">Geographic scope</span><select value={scope} onChange={(event) => setScope(event.target.value as Scope)}>
          {Object.entries(scopes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label><Timer size={15} /><span className="sr-only">Time window</span><select value={days} onChange={(event) => setDays(Number(event.target.value) as Days)}>
          <option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label>
        <button type="button" className="rv-action rv-refresh" title="Refresh live sources" aria-label="Refresh live sources" disabled={loading} onClick={() => setRefresh((value) => value + 1)}><RefreshCw size={14} /></button>
      </div>}
      {!isScenario && <button className="rv-health" type="button" onClick={() => setTab('sources')}><span data-health={sourcesUp > 0 ? 'up' : 'unknown'} />
        {currentSnapshot ? `${sourcesUp}/${machineSources} sources reachable` : loading ? 'Checking sources' : 'Sources unavailable'}</button>}
      {isScenario && <span className="rv-muted">Patna Central Study Area</span>}
    </div>

    <div className="rv-content">
      <section className="rv-map" aria-label="Patna city twin">
        {asset ? showContext ? <ContextMap scope={scope} bounds={asset.manifest.bounds} events={records} selectedId={selected?.id}
          onSelect={(id) => { setSelectedId(id); setTab('feed'); }} /> : <PatnaCityScene asset={asset} layers={layers} overlays={overlays} view={view} focus={focus} />
          : <div className="rv-map-loading" role="status">{assetError ?? 'Loading the cached Patna snapshot…'}</div>}
        <div className="rv-map-header"><div className="rv-map-location"><MapPin size={16} /><div><strong>{showContext ? scopes[scope] : 'Patna, Bihar'}</strong>
          <span>{showContext ? 'Source geometry · Context view' : asset ? `OSM snapshot · ${asset.manifest.extractedAt.slice(0, 10)}` : 'Open map data snapshot'}</span></div></div>
          <div className="rv-map-buttons">
            <button type="button" title="Focus Patna" aria-label="Focus Patna" onClick={() => setMapFocus()}><Navigation size={16} /></button>
            <button type="button" title="Focus event" aria-label="Focus event" disabled={!localSelection && !(selected?.geometry && scope !== 'patna')}
              onClick={() => localSelection ? setMapFocus(localSelection) : setContext(true)}><Crosshair size={16} /></button>
            {!isScenario && scope !== 'patna' && <button type="button" title="Toggle geographic context" aria-label="Toggle geographic context" aria-pressed={showContext}
              onClick={() => setContext((value) => !value)}><Globe2 size={16} /></button>}
            <button type="button" title="Reset view" aria-label="Reset view" onClick={() => { setView('3d'); setMapFocus(); }}><RefreshCw size={14} /></button>
            <button type="button" aria-label="Toggle 2D and 3D view" onClick={() => { setContext(false); setView(view === '3d' ? '2d' : '3d'); }}>{view === '3d' ? '2D' : '3D'}</button>
          </div>
        </div>
        {!showContext && <div className="rv-map-legend"><span><i style={{ background: '#3782a6' }} />Water</span><span><i style={{ background: '#aebbba' }} />Roads</span>
          <span><i style={{ background: '#dbaf73' }} />Bridges</span><span><i style={{ background: '#73f1ce' }} />Facilities</span>
          {isScenario && <Badge tone="simulation">Synthetic exercise</Badge>}{isScenario && assigned && exerciseRoute?.found && <Badge tone="simulation">SIM UNIT 01</Badge>}</div>}
        <div className="rv-map-bottom">{showContext && scope === 'global'
          ? <a href="https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/" target="_blank" rel="noreferrer">Made with Natural Earth</a>
          : <span>{showContext ? 'INDRAM STATE BOUNDARY DATA' : 'STUDY AREA'}</span>}
          <a href={asset?.manifest.attributionUrl ?? 'https://www.openstreetmap.org/copyright'} target="_blank" rel="noreferrer">© OpenStreetMap contributors · ODbL</a></div>
      </section>

      <aside className="rv-panel" aria-label={panelTitle}>
        <div className="rv-panel-header"><h2>{panelTitle}</h2>{tab === 'city' && <Layers3 size={16} />}</div>
        <div className="rv-panel-scroll">
          {tab === 'city' && <><CitySummary asset={asset} />
            {mode === 'live' && selected && <EventDetail event={selected} />}
            <details className="rv-layer-control"><summary>Map layers</summary><div>{LAYERS.map((layer) => <label key={layer}>
              <input type="checkbox" checked={layers.has(layer)} onChange={() => setLayers((visible) => {
                const next = new Set(visible); if (next.has(layer)) next.delete(layer); else next.add(layer); return next;
              })} /> {LAYER_NAMES[layer]}</label>)}</div></details></>}

          {tab === 'feed' && <><div className="rv-feed-controls">
            <label>Hazard category<select value={hazard} onChange={(event) => setHazard(event.target.value as HazardType | 'all')}>
              <option value="all">All hazards</option>{Object.entries(HAZARDS).map(([key, value]) => <option key={key} value={key}>{value[1]} {value[0]}</option>)}</select></label>
            <label>Search records<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Location, hazard or source" /></label>
            <label>Inspect record<select value={selected?.id ?? ''} disabled={!records.length} onChange={(event) => setSelectedId(event.target.value)}>
              {!records.length && <option value="">No matching records</option>}{records.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}</select></label>
          </div>{selected ? <EventDetail event={selected} /> : empty}
            {currentSnapshot && currentSnapshot.events_matched > currentSnapshot.events.length && <p>Showing the latest {currentSnapshot.events.length} records from the current scope.</p>}</>}

          {tab === 'sources' && (isScenario ? <><CitySummary asset={asset} /><p>Switch to Live Data to inspect source records and connection health.</p></> : <SourcesPanel snapshot={currentSnapshot} error={availabilityError} asset={asset} />)}

          {tab === 'scenario' && <div className="rv-scenario">
            <Badge tone="simulation">Training exercise</Badge>
            <label>Training scenario<select value={preset} onChange={(event) => { setPreset(event.target.value as 'flood' | 'fire'); resetScenario(); }}>
              <option value="flood">Riverfront flood</option><option value="fire">Facility fire</option></select></label>
            {preset === 'flood' ? <><p>Illustrative flood grid seeded from the mapped Ganga. The grid uses synthetic terrain and a threshold-connectivity model.</p>
              <label htmlFor="rv-water">Simulated water level <strong>{waterLevel.toFixed(2)}</strong></label>
              <input id="rv-water" type="range" min="0.4" max="6" step="0.05" value={waterLevel} onChange={(event) => setWaterLevel(Number(event.target.value))} />
              {exercise && !exercise.seedingAvailable && <p>Mapped Ganga water is unavailable for this exercise.</p>}
              <dl className="rv-details"><div><dt>Inundated exercise land cells</dt><dd data-testid="flood-cell-count">{flood?.floodedLandCells ?? '—'}</dd></div>
                <div><dt>Simulated blocked edges</dt><dd>{blocked.size}</dd></div></dl></> : <p>A synthetic incident at the planner’s selected mapped destination. Use the planner to add a manual exercise closure.</p>}
            <div className="rv-side-actions"><button className="rv-action rv-primary" type="button" onClick={() => changeTab('planner')}>Open Response Planner <ArrowRight size={14} /></button>
              <button className="rv-action" type="button" onClick={resetScenario}>Reset scenario</button></div>
          </div>}

          {tab === 'planner' && <div className="rv-planner">
            {isScenario ? <Badge tone="simulation">SIM UNIT 01 · Exercise vehicle</Badge> : <Badge>Reference route</Badge>}
            {!isScenario && selected && <p>{(HAZARDS[selected.hazard_type] ?? HAZARDS.other)[0]} context · {geometryLabel(selected)}. Live road-closure verification is unavailable.</p>}
            {!facilities.length ? <p>Waiting for mapped facilities with accessible road connections.</p> : <>
              <label>Start facility<select value={start?.feature.id} onChange={(event) => updatePlan({ startId: event.target.value })}>
                {facilities.map(({ feature }) => <option key={feature.id} value={feature.id}>{osmName(feature)}</option>)}</select></label>
              <label>Destination facility<select value={finish?.feature.id} onChange={(event) => updatePlan({ finishId: event.target.value })}>
                {facilities.map(({ feature }) => <option key={feature.id} value={feature.id}>{osmName(feature)}</option>)}</select></label>
              <button className="rv-action rv-primary" type="button" onClick={() => updatePlan({ planned: true })}><Route size={15} /> Calculate route</button>
              {isScenario && planned && closureId && <button className="rv-action" type="button" onClick={() => setManual(manual ? null : closureId)}>
                {manual ? 'Remove manual closure' : `Close exercise segment · ${closureWay ? osmName(closureWay) : closureId}`}</button>}
              {planned && <dl className="rv-details">
                <div><dt>Baseline</dt><dd>{baseline?.found ? `${(baseline.distanceMeters / 1000).toFixed(2)} km · ${baseline.etaMinutes.toFixed(1)} min` : 'No route in graph'}</dd></div>
                {isScenario && <><div><dt>Exercise route</dt><dd>{exerciseRoute?.found ? `${(exerciseRoute.distanceMeters / 1000).toFixed(2)} km · ${exerciseRoute.etaMinutes.toFixed(1)} min` : 'No route with exercise closures'}</dd></div>
                  <div><dt>Exercise closures</dt><dd>{blocked.size}{flood?.blocked.size ? ' · Flood grid' : ''}{manual ? (flood?.blocked.size ? ' + manual' : ' · Manual') : ''}</dd></div>
                  <div><dt>Simulated unit allocation</dt><dd>{assigned && exerciseRoute?.found ? 1 : 0} / 1 assigned</dd></div></>}
              </dl>}
              {isScenario && planned && <button className="rv-action" type="button" disabled={!exerciseRoute?.found} onClick={() => setAssigned(!assigned)}>{assigned && exerciseRoute?.found ? 'Clear SIM UNIT assignment' : 'Assign SIM UNIT 01'}</button>}
              {isScenario && assigned && exerciseRoute?.found && <p>SIM UNIT 01 is assigned to {finish && osmName(finish.feature)} in this exercise.</p>}
              <p className="rv-footnote">Shortest mapped street path with a {speed} km/h assumed speed. Facilities snap within 120 m where a mapped water crossing is avoided. Road and access coverage vary.</p>
              {graph && <p className="rv-footnote">{graph.edges.length.toLocaleString('en-IN')} routable segments · {(graph.lengthMeters / 1000).toFixed(1)} km of mapped graph</p>}
            </>}
          </div>}
        </div>
      </aside>
    </div>

    <section className="rv-timeline" aria-label={isScenario ? 'Exercise timeline' : 'Hazard timeline'}>
      <div className="rv-timeline-title"><div><Activity size={16} /><h2>{isScenario ? 'Exercise state' : 'Hazard timeline'}</h2></div>
        {!isScenario && <button type="button" className="rv-link-button" onClick={() => changeTab('feed')}>Open feed <ArrowRight size={14} /></button>}</div>
      {isScenario ? <div className="rv-exercise-strip"><Badge tone="simulation">{preset === 'flood' ? 'Riverfront flood' : 'Facility fire'}</Badge>
        <span>{planned ? exerciseRoute?.found ? 'Exercise route available' : 'No exercise route with current closures' : 'Select facilities in Response Planner'}</span>
        <span>{blocked.size} exercise road closures</span></div> : records.length ? <div className="rv-timeline-items">
        {records.slice(0, 18).map((event) => { const [, symbol, color] = HAZARDS[event.hazard_type] ?? HAZARDS.other;
          return <button type="button" key={event.id} aria-pressed={selected?.id === event.id} onClick={() => { setSelectedId(event.id); setTab('feed'); }}>
            <span className="rv-event-symbol" style={{ color }}>{symbol}</span><span><strong>{event.title}</strong>
              <small>{DATA_CLASS[event.data_class]} · {event.source_name} · {timeLabel(event.observed_at ?? event.issued_at ?? event.source_updated_at)}</small></span></button>;
        })}
      </div> : empty}
    </section>
    <footer className="rv-disclaimer">Decision-support prototype. Not an official alerting authority or emergency dispatch system. Follow instructions from competent authorities.</footer>
  </div>;
}
