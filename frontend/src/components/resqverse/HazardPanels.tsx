'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Radio } from 'lucide-react';
import { queueHazardSourceForReview } from '@/lib/api';
import { AUTH_CHANGE_EVENT, getSession, hasRole, LEDGER_ROLES, type Session } from '@/lib/auth';
import { DATA_CLASS, geometryLabel, HAZARDS, type HazardEvent, type HazardSnapshot, type SourceHealth } from './lib/hazards';
import { LAYERS, type PatnaAsset } from './lib/patna';

export const LAYER_NAMES = { roads: 'Roads', buildings: 'Buildings', water: 'Waterways', bridges: 'Bridges',
  facilities: 'Facilities', rail: 'Rail', parks: 'Parks' } as const;

export function timeLabel(value?: string | null) {
  if (!value) return 'Unavailable';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(date) + ' IST';
}

export function sourceStatus(status: SourceHealth['status']) {
  return status.replaceAll('_', ' ');
}

export function Badge({ children, tone }: { children: React.ReactNode; tone?: string }) {
  return <span className="rv-badge" data-tone={tone}>{children}</span>;
}

export function EventDetail({ event }: { event: HazardEvent }) {
  const [session, setSession] = useState<Session | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setSession(getSession());
    update();
    window.addEventListener(AUTH_CHANGE_EVENT, update);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, update);
  }, []);
  useEffect(() => { setQueueMessage(null); }, [event.id]);

  const [hazard, symbol, color] = HAZARDS[event.hazard_type] ?? HAZARDS.other;
  const queueable = event.source_id === 'gdacs' || event.source_id === 'usgs';
  const fields = [
    ['Original event', event.original_event_type], ['Source category', event.original_category], ['Agency', event.metadata.agency],
    ['Geometry', geometryLabel(event)], ['Issued', event.issued_at && timeLabel(event.issued_at)],
    ['Observed', event.observed_at && timeLabel(event.observed_at)], ['Updated by source', event.source_updated_at && timeLabel(event.source_updated_at)],
    ['Valid from', event.valid_from && timeLabel(event.valid_from)], ['Valid until', event.valid_until && timeLabel(event.valid_until)],
    ['Onset', event.metadata.onset_at && timeLabel(event.metadata.onset_at)], ['Fetched', timeLabel(event.fetched_at)],
    ['Source severity', event.source_severity], ['Source urgency', event.source_urgency], ['Source certainty', event.source_certainty],
    ['Magnitude', event.metadata.magnitude != null ? `${event.metadata.magnitude} ${event.metadata.magnitude_type ?? ''}` : null],
    ['Depth', event.metadata.depth_km != null ? `${event.metadata.depth_km} km` : null], ['USGS review', event.metadata.review_status],
    ['Episode alert', event.metadata.episode_alert_level], ['District codes', event.metadata.district_codes?.join(', ')],
    ['Distance to study area', event.distance_km != null ? `${event.distance_km} km` : null],
  ];
  return <article className="rv-event-detail">
    <div className="rv-badge-row"><Badge tone={event.data_class}>{DATA_CLASS[event.data_class]}</Badge><Badge tone={event.freshness}>{event.freshness}</Badge></div>
    <h3><span style={{ color }}>{symbol}</span> {event.title}</h3>
    <p>{hazard} · {event.source_name}{event.area_name ? ` · ${event.area_name}` : ''}</p>
    <p className="rv-scope-reason">{event.scope_reason}</p>
    {event.hazard_type === 'other' && event.source_id === 'sachet' && <p>Unmapped CAP event</p>}
    {event.geometry_note && <p>{event.geometry_note}</p>}
    <dl className="rv-details">{fields.map(([key, value]) => value && <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    {event.description && <p className="rv-description">{event.description}</p>}
    {event.metadata.instruction && <p className="rv-description">{event.metadata.instruction}</p>}
    {event.source_url && <a className="rv-inline-link" href={event.source_url} target="_blank" rel="noreferrer">Open source record <ArrowUpRight size={13} /></a>}
    {queueable && hasRole(session, LEDGER_ROLES) && <div className="rv-review-intake">
      <button className="rv-action" type="button" disabled={queueBusy} onClick={async () => {
        setQueueBusy(true); setQueueMessage(null);
        try {
          const queued = await queueHazardSourceForReview(event.source_id as 'gdacs' | 'usgs', event.source_record_id);
          setQueueMessage(`${queued.created ? 'Added' : 'Already queued'}: ${queued.event_code} · ${queued.review_status}`);
        } catch (error) {
          setQueueMessage(error instanceof Error ? error.message : 'Source review intake failed.');
        } finally {
          setQueueBusy(false);
        }
      }}>{queueBusy ? 'Adding to review queue…' : 'Add to review queue'}</button>
      {queueMessage && <p role="status">{queueMessage}</p>}
      <p>Creates an unconfirmed review item from this provider record. It does not issue an alert.</p>
    </div>}
  </article>;
}

export function CitySummary({ asset }: { asset: PatnaAsset | null }) {
  if (!asset) return <p>Patna snapshot is loading or unavailable.</p>;
  const { manifest } = asset;
  return <>
    <div className="rv-city-name"><h3>Patna, Bihar</h3><span>Open map data snapshot</span></div>
    <p>{manifest.coverage}</p>
    <div className="rv-map-counts">
      {(['roads', 'buildings', 'water', 'bridges', 'facilities', 'parks'] as const).map((layer) => <div key={layer}>
        <strong>{manifest.counts[layer].toLocaleString('en-IN')}</strong><span>{LAYER_NAMES[layer]}</span>
      </div>)}
    </div>
    <p className="rv-footnote">{manifest.extractedAt.slice(0, 10)} extraction · Study area boundary · Untagged heights and floor-to-height conversions are estimated.</p>
  </>;
}

export function SourcesPanel({ snapshot, error, asset }: { snapshot: HazardSnapshot | null; error: string | null; asset: PatnaAsset | null }) {
  return <>
    {error && <p className="rv-notice" role="status">{error}</p>}
    {!snapshot && !error && <p className="rv-muted" role="status">Checking INDRAM source health…</p>}
    {!snapshot && error && <div className="rv-unverified-references">
      <p>Direct IMD and NASA FIRMS integrations require approved credentials.</p>
      <a href="https://api.imd.gov.in/public/" target="_blank" rel="noreferrer">IMD · NEEDS CREDENTIALS</a>
      <a href="https://firms.modaps.eosdis.nasa.gov/api/map_key/" target="_blank" rel="noreferrer">NASA FIRMS · NEEDS CREDENTIALS</a>
    </div>}
    {snapshot?.sources.map((source) => <article className="rv-source" key={source.id}>
      <div className="rv-source-title"><a className="rv-inline-link" href={source.url} target="_blank" rel="noreferrer">{source.name} <ArrowUpRight size={12} /></a>
        <Badge tone={source.status}>{source.reference_only ? 'Official reference' : sourceStatus(source.status)}</Badge></div>
      <p>{source.coverage}</p>
      {(source.last_success_at || source.source_updated_at) && <dl className="rv-details">
        <div><dt>Last successful fetch</dt><dd>{timeLabel(source.last_success_at)}</dd></div>
        <div><dt>Source update</dt><dd>{timeLabel(source.source_updated_at)}</dd></div>
        <div><dt>Records returned / in scope</dt><dd>{source.returned ?? '—'} / {source.matched ?? '—'}</dd></div>
      </dl>}
      {source.error && <p className="rv-error-text">{source.error}</p>}
      {source.note && <p>{source.note}</p>}
    </article>)}
    {snapshot?.forecast && <article className="rv-source">
      <div className="rv-source-title"><h3>Patna weather context</h3><Badge tone="forecast">Forecast</Badge></div>
      <p>Open-Meteo model time {timeLabel(snapshot.forecast.valid_at)} · {sourceStatus(snapshot.forecast.status)}</p>
      <dl className="rv-details">{snapshot.forecast.values.map((value) => <div key={value.label}><dt>{value.label}</dt><dd>{value.value} {value.unit}</dd></div>)}</dl>
    </article>}
    {asset && <article className="rv-source">
      <div className="rv-source-title"><h3>Patna geography</h3><Badge>Offline snapshot</Badge></div>
      <p>{asset.manifest.coverage} OSM timestamp {timeLabel(asset.manifest.osmTimestamp)}.</p>
      <dl className="rv-details">{LAYERS.map((layer) => <div key={layer}><dt>{LAYER_NAMES[layer]}</dt><dd>{asset.manifest.counts[layer]}</dd></div>)}</dl>
      <a className="rv-inline-link" href={asset.manifest.attributionUrl} target="_blank" rel="noreferrer">© OpenStreetMap contributors · ODbL <ArrowUpRight size={12} /></a>
    </article>}
  </>;
}

export function EmptyFeed({ loading, error, partial }: { loading: boolean; error: string | null; partial: boolean }) {
  return <div className="rv-empty-feed" role="status"><Radio size={19} /><div><strong>{error ? 'Live sources unavailable' : loading ? 'Checking source feeds' : 'No matching events'}</strong>
    <p>{error ?? (loading ? 'Waiting for the INDRAM backend.' : partial ? 'No records in scope from the available feeds. Some sources are unavailable.' : 'No events matched this geography, hazard and time window.')}</p></div></div>;
}
