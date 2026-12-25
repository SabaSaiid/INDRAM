import type { Geometry, Position } from './patna';

export const HAZARDS = {
  flood: ['Flood', '≈', '#54bee9'], severe_weather: ['Severe weather', '◒', '#f4c876'],
  cyclone: ['Cyclone', '◎', '#a5b4fc'], earthquake: ['Earthquake', '◇', '#f5a988'],
  fire_hotspot: ['Fire / hotspots', '▲', '#fa8780'], landslide: ['Landslide', '◢', '#d7ad8d'],
  tsunami: ['Tsunami', '∿', '#7dd3fc'], drought: ['Drought', '□', '#dabd86'], heatwave: ['Heat', '☀', '#f7ba86'],
  lightning: ['Lightning', 'ϟ', '#f9e48e'], industrial: ['Industrial', '⬡', '#e1acf2'],
  infrastructure: ['Infrastructure', '▤', '#aea6ff'], other: ['Other', '○', '#b9c8d6'],
} as const;
export const DATA_CLASS = { official_alert: 'Official alert', observation: 'Observation', forecast: 'Forecast',
  satellite_detection: 'Satellite detection', model_derived: 'Model-derived', simulation: 'Simulation' } as const;
export type HazardType = keyof typeof HAZARDS;
export type Scope = 'patna' | 'region' | 'bihar' | 'india' | 'global';
export type Days = 1 | 7 | 30;
export interface HazardEvent {
  id: string;
  source_id: string;
  source_name: string;
  source_record_id: string;
  hazard_type: HazardType;
  data_class: Exclude<keyof typeof DATA_CLASS, 'simulation'>;
  title: string;
  description: string | null;
  source_url: string | null;
  original_event_type: string | null;
  original_category: string | null;
  area_name: string | null;
  geometry: Geometry | null;
  geometry_note: string | null;
  source_severity: string | null;
  source_urgency: string | null;
  source_certainty: string | null;
  fetched_at: string;
  observed_at: string | null;
  issued_at: string | null;
  valid_from: string | null;
  valid_until: string | null;
  source_updated_at: string | null;
  freshness: 'fresh' | 'aging' | 'stale' | 'unknown';
  scope_reason: string;
  distance_km: number | null;
  map_focus?: Position | null;
  metadata: { magnitude?: number; depth_km?: number; review_status?: string; magnitude_type?: string; agency?: string;
    instruction?: string; district_codes?: string[]; episode_alert_level?: string; onset_at?: string };
}

export type SourceState = 'CONNECTED' | 'CONNECTED_NO_MATCHING_EVENTS' | 'STALE' | 'NEEDS_CREDENTIALS' | 'NOT_CONFIGURED' | 'UNAVAILABLE' | 'ERROR';
export interface SourceHealth {
  id: string;
  name: string;
  url: string;
  coverage: string;
  status: SourceState;
  last_success_at: string | null;
  source_updated_at: string | null;
  returned: number | null;
  matched: number | null;
  error: string | null;
  note: string | null;
  reference_only: boolean;
}

export interface HazardSnapshot {
  events: HazardEvent[];
  events_matched: number;
  sources: SourceHealth[];
  forecast: { data_class: 'forecast'; status: SourceState; valid_at: string; fetched_at: string;
    values: { label: string; value: number; unit: string }[] } | null;
  scope: Scope;
  days: Days;
}

export function geometryLabel(event: HazardEvent) {
  if (event.geometry) return event.geometry.type.replace(/([a-z])([A-Z])/g, '$1 $2');
  if (event.metadata.district_codes?.length || /district/i.test(event.scope_reason)) return 'District · no source geometry';
  return event.area_name ? 'Named area · no source geometry' : 'No source geometry';
}

export function activeRecords(mode: 'live' | 'scenario', snapshot: HazardSnapshot | null) {
  return mode === 'live' ? snapshot?.events ?? [] : [];
}
