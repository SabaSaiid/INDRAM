/** Synthetic, deterministic scenario fixture. Never presented as live field data. */
export const DEFAULT_SCENARIO = {
  id: 'patna-riverine-district-sim',
  name: 'Patna riverine district',
  regionLabel: 'Patna / Bihar-inspired urban floodplain',
  initialWaterLevel: 2.1,
  maxWaterLevel: 5.4,
  minWaterLevel: 0.8,
  sourceNote: 'Illustrative procedural terrain and road graph. Not surveyed geography, an operational hydraulic forecast, an official warning, a population estimate or a dispatch instruction.',
  simulationSpeed: 1,
} as const;
