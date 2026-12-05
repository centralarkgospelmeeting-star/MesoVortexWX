/** Operational alert groups. Every entry maps to a real NWS product family. */
export type AlertTypeConfig = {
  id: string;
  label: string;
  match: RegExp;
  color: string;
  tone: 'siren' | 'enhanced' | 'warning' | 'flood' | 'emergency-flood' | 'attention';
  phrase: string;
};

export const ALERT_SECTIONS: readonly { id: string; label: string; types: AlertTypeConfig[] }[] = [
  { id: 'severe', label: 'SEVERE', types: [
    { id: 'tornado-emergency', label: 'Tornado Emergency', match: /tornado emergency/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued a Tornado Emergency for your monitored area.' },
    { id: 'pds-tornado-warning', label: 'PDS Tornado Warning', match: /particularly dangerous situation|\bPDS\b/i, color: '#991b1b', tone: 'enhanced', phrase: 'National Weather Service has issued a Particularly Dangerous Situation Tornado Warning for your monitored area.' },
    { id: 'confirmed-tornado-warning', label: 'Confirmed Tornado Warning', match: /confirmed tornado/i, color: '#b91c1c', tone: 'siren', phrase: 'National Weather Service has issued a Confirmed Tornado Warning for your monitored area.' },
    { id: 'tornado-warning', label: 'Tornado Warning', match: /tornado warning/i, color: '#dc2626', tone: 'siren', phrase: 'National Weather Service has issued a Tornado Warning for your monitored area.' },
    { id: 'tornado-watch', label: 'Tornado Watch', match: /tornado watch/i, color: '#eab308', tone: 'attention', phrase: 'National Weather Service has issued a Tornado Watch for your monitored area.' },
    { id: 'destructive-severe-thunderstorm-warning', label: 'Destructive Severe Thunderstorm Warning', match: /destructive.*severe thunderstorm|severe thunderstorm.*destructive|extreme severe thunderstorm/i, color: '#ea580c', tone: 'enhanced', phrase: 'National Weather Service has issued a Destructive Severe Thunderstorm Warning for your monitored area.' },
    { id: 'severe-thunderstorm-warning', label: 'Severe Thunderstorm Warning', match: /severe thunderstorm warning/i, color: '#f59e0b', tone: 'warning', phrase: 'National Weather Service has issued a Severe Thunderstorm Warning for your monitored area.' },
    { id: 'severe-thunderstorm-watch', label: 'Severe Thunderstorm Watch', match: /severe thunderstorm watch/i, color: '#f59e0b', tone: 'attention', phrase: 'National Weather Service has issued a Severe Thunderstorm Watch for your monitored area.' },
    { id: 'severe-weather-statement', label: 'Severe Weather Statement', match: /severe weather statement/i, color: '#f59e0b', tone: 'attention', phrase: 'National Weather Service has issued a Severe Weather Statement for your monitored area.' },
  ] },
  { id: 'flooding', label: 'FLOODING / HYDRO', types: [
    { id: 'flash-flood-emergency', label: 'Flash Flood Emergency', match: /flash flood emergency/i, color: '#065f46', tone: 'emergency-flood', phrase: 'National Weather Service has issued a Flash Flood Emergency for your monitored area.' },
    { id: 'flash-flood-warning', label: 'Flash Flood Warning', match: /flash flood warning/i, color: '#059669', tone: 'flood', phrase: 'National Weather Service has issued a Flash Flood Warning for your monitored area.' },
    { id: 'flood-warning', label: 'Flood Warning', match: /^flood warning/i, color: '#10b981', tone: 'flood', phrase: 'National Weather Service has issued a Flood Warning for your monitored area.' },
    { id: 'flood-advisory', label: 'Flood Advisory', match: /flood advisory/i, color: '#34d399', tone: 'attention', phrase: 'National Weather Service has issued a Flood Advisory.' },
    { id: 'flood-watch', label: 'Flood Watch', match: /flood watch/i, color: '#fbbf24', tone: 'attention', phrase: 'National Weather Service has issued a Flood Watch.' },
    { id: 'flash-flood-watch', label: 'Flash Flood Watch', match: /flash flood watch/i, color: '#fbbf24', tone: 'attention', phrase: 'National Weather Service has issued a Flash Flood Watch.' },
    { id: 'flood-statement', label: 'Flood Statement', match: /flood statement/i, color: '#10b981', tone: 'attention', phrase: 'National Weather Service has issued a Flood Statement.' },
    { id: 'river-flood-warning', label: 'River Flood Warning', match: /river flood warning/i, color: '#10b981', tone: 'flood', phrase: 'National Weather Service has issued a River Flood Warning.' },
    { id: 'river-flood-advisory', label: 'River Flood Advisory', match: /river flood advisory/i, color: '#34d399', tone: 'attention', phrase: 'National Weather Service has issued a River Flood Advisory.' },
    { id: 'hydrologic-outlook', label: 'Hydrologic Outlook', match: /hydrologic outlook/i, color: '#22c55e', tone: 'attention', phrase: 'National Weather Service has issued a Hydrologic Outlook.' },
    { id: 'areal-flood-warning', label: 'Areal Flood Warning', match: /areal flood warning/i, color: '#10b981', tone: 'flood', phrase: 'National Weather Service has issued an Areal Flood Warning.' },
    { id: 'dam-safety-message', label: 'Dam Safety Message', match: /dam (safety|failure) message/i, color: '#10b981', tone: 'attention', phrase: 'National Weather Service has issued a Dam Safety Message.' },
  ] },
  { id: 'winter', label: 'WINTER', types: [
    { id: 'winter-storm-warning', label: 'Winter Storm Warning', match: /winter storm warning/i, color: '#60a5fa', tone: 'warning', phrase: 'National Weather Service has issued a Winter Storm Warning.' },
    { id: 'blizzard-warning', label: 'Blizzard Warning', match: /blizzard warning/i, color: '#93c5fd', tone: 'warning', phrase: 'National Weather Service has issued a Blizzard Warning.' },
    { id: 'ice-storm-warning', label: 'Ice Storm Warning', match: /ice storm warning/i, color: '#a5b4fc', tone: 'warning', phrase: 'National Weather Service has issued an Ice Storm Warning.' },
    { id: 'winter-weather-advisory', label: 'Winter Weather Advisory', match: /winter weather advisory/i, color: '#7dd3fc', tone: 'attention', phrase: 'National Weather Service has issued a Winter Weather Advisory.' },
    { id: 'winter-storm-watch', label: 'Winter Storm Watch', match: /winter storm watch/i, color: '#60a5fa', tone: 'attention', phrase: 'National Weather Service has issued a Winter Storm Watch.' },
    { id: 'lake-effect-snow-warning', label: 'Lake Effect Snow Warning', match: /lake effect snow warning/i, color: '#60a5fa', tone: 'warning', phrase: 'National Weather Service has issued a Lake Effect Snow Warning.' },
    { id: 'lake-effect-snow-advisory', label: 'Lake Effect Snow Advisory', match: /lake effect snow advisory/i, color: '#7dd3fc', tone: 'attention', phrase: 'National Weather Service has issued a Lake Effect Snow Advisory.' },
    { id: 'snow-squall-warning', label: 'Snow Squall Warning', match: /snow squall/i, color: '#60a5fa', tone: 'warning', phrase: 'National Weather Service has issued a Snow Squall Warning.' },
    { id: 'blowing-snow-advisory', label: 'Blowing Snow Advisory', match: /blowing snow advisory/i, color: '#7dd3fc', tone: 'attention', phrase: 'National Weather Service has issued a Blowing Snow Advisory.' },
    { id: 'freezing-rain-advisory', label: 'Freezing Rain Advisory', match: /freezing rain advisory|freezing drizzle advisory/i, color: '#7dd3fc', tone: 'attention', phrase: 'National Weather Service has issued a Freezing Rain Advisory.' },
    { id: 'hard-freeze-warning', label: 'Hard Freeze Warning', match: /hard (freeze|frost) warning/i, color: '#38bdf8', tone: 'warning', phrase: 'National Weather Service has issued a Hard Freeze Warning.' },
    { id: 'freeze-watch', label: 'Freeze Watch', match: /freeze watch/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Freeze Watch.' },
    { id: 'wind-chill-warning', label: 'Wind Chill Warning', match: /wind chill warning/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued a Wind Chill Warning.' },
    { id: 'wind-chill-advisory', label: 'Wind Chill Advisory', match: /wind chill advisory/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Wind Chill Advisory.' },
    { id: 'extreme-cold-warning', label: 'Extreme Cold Warning', match: /extreme cold warning/i, color: '#0284c7', tone: 'warning', phrase: 'National Weather Service has issued an Extreme Cold Warning.' },
    { id: 'cold-weather-advisory', label: 'Cold Weather Advisory', match: /cold weather advisory/i, color: '#7dd3fc', tone: 'attention', phrase: 'National Weather Service has issued a Cold Weather Advisory.' },
  ] },
  { id: 'wind', label: 'WIND', types: [
    { id: 'high-wind-warning', label: 'High Wind Warning', match: /high wind warning/i, color: '#fb923c', tone: 'warning', phrase: 'National Weather Service has issued a High Wind Warning.' },
    { id: 'wind-advisory', label: 'Wind Advisory', match: /wind advisory/i, color: '#fdba74', tone: 'attention', phrase: 'National Weather Service has issued a Wind Advisory.' },
    { id: 'dust-storm-warning', label: 'Dust Storm Warning', match: /dust storm warning/i, color: '#d97706', tone: 'warning', phrase: 'National Weather Service has issued a Dust Storm Warning.' },
    { id: 'blowing-dust-advisory', label: 'Blowing Dust Advisory', match: /blowing dust advisory/i, color: '#d97706', tone: 'attention', phrase: 'National Weather Service has issued a Blowing Dust Advisory.' },
    { id: 'extreme-wind-warning', label: 'Extreme Wind Warning', match: /extreme wind warning/i, color: '#c2410c', tone: 'warning', phrase: 'National Weather Service has issued an Extreme Wind Warning.' },
    { id: 'high-wind-watch', label: 'High Wind Watch', match: /high wind watch/i, color: '#fb923c', tone: 'attention', phrase: 'National Weather Service has issued a High Wind Watch.' },
    { id: 'wind-warning', label: 'Wind Warning', match: /^wind warning/i, color: '#fb923c', tone: 'warning', phrase: 'National Weather Service has issued a Wind Warning.' },
  ] },
  { id: 'heat-cold', label: 'HEAT / COLD', types: [
    { id: 'heat-advisory', label: 'Heat Advisory', match: /heat advisory/i, color: '#f97316', tone: 'attention', phrase: 'National Weather Service has issued a Heat Advisory.' },
    { id: 'excessive-heat-warning', label: 'Excessive Heat Warning', match: /excessive heat warning/i, color: '#ef4444', tone: 'warning', phrase: 'National Weather Service has issued an Excessive Heat Warning.' },
    { id: 'freeze-warning', label: 'Freeze Warning', match: /freeze warning/i, color: '#38bdf8', tone: 'warning', phrase: 'National Weather Service has issued a Freeze Warning.' },
    { id: 'frost-advisory', label: 'Frost Advisory', match: /frost advisory/i, color: '#7dd3fc', tone: 'attention', phrase: 'National Weather Service has issued a Frost Advisory.' },
    { id: 'excessive-heat-watch', label: 'Excessive Heat Watch', match: /excessive heat watch/i, color: '#ef4444', tone: 'attention', phrase: 'National Weather Service has issued an Excessive Heat Watch.' },
  ] },
  { id: 'fire', label: 'FIRE WEATHER', types: [
    { id: 'red-flag-warning', label: 'Red Flag Warning', match: /red flag warning/i, color: '#ef4444', tone: 'warning', phrase: 'National Weather Service has issued a Red Flag Warning.' },
    { id: 'fire-weather-watch', label: 'Fire Weather Watch', match: /fire weather watch/i, color: '#f97316', tone: 'attention', phrase: 'National Weather Service has issued a Fire Weather Watch.' },
  ] },
  { id: 'tropical', label: 'TROPICAL', types: [
    { id: 'hurricane-warning', label: 'Hurricane Warning', match: /hurricane warning/i, color: '#c026d3', tone: 'siren', phrase: 'National Weather Service has issued a Hurricane Warning.' },
    { id: 'hurricane-watch', label: 'Hurricane Watch', match: /hurricane watch/i, color: '#d946ef', tone: 'attention', phrase: 'National Weather Service has issued a Hurricane Watch.' },
    { id: 'tropical-storm-warning', label: 'Tropical Storm Warning', match: /tropical storm warning/i, color: '#a855f7', tone: 'warning', phrase: 'National Weather Service has issued a Tropical Storm Warning.' },
    { id: 'tropical-storm-watch', label: 'Tropical Storm Watch', match: /tropical storm watch/i, color: '#c084fc', tone: 'attention', phrase: 'National Weather Service has issued a Tropical Storm Watch.' },
    { id: 'hurricane-local-statement', label: 'Hurricane Local Statement', match: /hurricane local statement/i, color: '#c026d3', tone: 'attention', phrase: 'National Weather Service has issued a Hurricane Local Statement.' },
    { id: 'storm-surge-warning', label: 'Storm Surge Warning', match: /storm surge warning/i, color: '#a21caf', tone: 'siren', phrase: 'National Weather Service has issued a Storm Surge Warning.' },
    { id: 'storm-surge-watch', label: 'Storm Surge Watch', match: /storm surge watch/i, color: '#d946ef', tone: 'attention', phrase: 'National Weather Service has issued a Storm Surge Watch.' },
    { id: 'typhoon-warning', label: 'Typhoon Warning', match: /typhoon warning/i, color: '#c026d3', tone: 'siren', phrase: 'National Weather Service has issued a Typhoon Warning.' },
    { id: 'typhoon-watch', label: 'Typhoon Watch', match: /typhoon watch/i, color: '#d946ef', tone: 'attention', phrase: 'National Weather Service has issued a Typhoon Watch.' },
    { id: 'tropical-depression-warning', label: 'Tropical Depression Warning', match: /tropical depression warning/i, color: '#a855f7', tone: 'warning', phrase: 'National Weather Service has issued a Tropical Depression Warning.' },
  ] },
  { id: 'marine', label: 'MARINE', types: [
    { id: 'special-marine-warning', label: 'Special Marine Warnings', match: /special marine warning/i, color: '#0284c7', tone: 'warning', phrase: 'National Weather Service has issued a Special Marine Warning.' },
    { id: 'marine-warning', label: 'Marine Warnings', match: /marine warning|gale warning|storm warning/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued a Marine Warning.' },
    { id: 'small-craft-advisory', label: 'Small Craft Advisory', match: /small craft advisory|small craft advisory for hazardous seas/i, color: '#0ea5e9', tone: 'attention', phrase: 'National Weather Service has issued a Small Craft Advisory.' },
    { id: 'hazardous-seas-warning', label: 'Hazardous Seas Warning', match: /hazardous seas/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued a Hazardous Seas Warning.' },
    { id: 'high-surf-warning', label: 'High Surf Warning', match: /high surf warning/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued a High Surf Warning.' },
    { id: 'high-surf-advisory', label: 'High Surf Advisory', match: /high surf advisory/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a High Surf Advisory.' },
    { id: 'rip-current-statement', label: 'Rip Current Statement', match: /rip current/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Rip Current Statement.' },
    { id: 'beach-hazards-statement', label: 'Beach Hazards Statement', match: /beach hazard/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Beach Hazards Statement.' },
    { id: 'marine-weather-statement', label: 'Marine Weather Statement', match: /marine weather statement/i, color: '#0ea5e9', tone: 'attention', phrase: 'National Weather Service has issued a Marine Weather Statement.' },
  ] },
  { id: 'coastal-flood', label: 'COASTAL / LAKESHORE FLOODING', types: [
    { id: 'coastal-flood-warning', label: 'Coastal Flood Warning', match: /coastal flood warning/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued a Coastal Flood Warning.' },
    { id: 'coastal-flood-watch', label: 'Coastal Flood Watch', match: /coastal flood watch/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Coastal Flood Watch.' },
    { id: 'coastal-flood-advisory', label: 'Coastal Flood Advisory', match: /coastal flood advisory/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Coastal Flood Advisory.' },
    { id: 'coastal-local-impacts-statement', label: 'Coastal Local Impacts Statement', match: /coastal (local )?impact statement/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Coastal Local Impacts Statement.' },
    { id: 'lakeshore-flood-warning', label: 'Lakeshore Flood Warning', match: /lakeshore flood warning/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued a Lakeshore Flood Warning.' },
    { id: 'lakeshore-flood-advisory', label: 'Lakeshore Flood Advisory', match: /lakeshore flood advisory/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued a Lakeshore Flood Advisory.' },
  ] },
  { id: 'other', label: 'OTHER', types: [
    { id: 'special-weather-statement', label: 'Special Weather Statements', match: /special weather statement/i, color: '#8b5cf6', tone: 'attention', phrase: 'National Weather Service has issued a Special Weather Statement.' },
    { id: 'dense-fog-advisory', label: 'Dense Fog Advisory', match: /dense fog advisory|freezing fog advisory/i, color: '#94a3b8', tone: 'attention', phrase: 'National Weather Service has issued a Dense Fog Advisory.' },
    { id: 'dense-smoke-advisory', label: 'Dense Smoke Advisory', match: /dense smoke/i, color: '#6b7280', tone: 'attention', phrase: 'National Weather Service has issued a Dense Smoke Advisory.' },
    { id: 'air-quality-alert', label: 'Air Quality Alert', match: /air quality (alert|advisory|stagnation|watch)/i, color: '#cbd5e1', tone: 'attention', phrase: 'National Weather Service has issued an Air Quality Alert.' },
    { id: 'ashfall-advisory', label: 'Ashfall Advisory', match: /ashfall|volcanic ashfall/i, color: '#6b7280', tone: 'attention', phrase: 'National Weather Service has issued an Ashfall Advisory.' },
    { id: 'avalanche-warning', label: 'Avalanche Warning', match: /avalanche warning/i, color: '#0ea5e9', tone: 'warning', phrase: 'National Weather Service has issued an Avalanche Warning.' },
    { id: 'avalanche-watch', label: 'Avalanche Watch', match: /avalanche watch/i, color: '#38bdf8', tone: 'attention', phrase: 'National Weather Service has issued an Avalanche Watch.' },
    { id: 'civic-alert', label: 'Civic / Non-Weather Statement', match: /child abduction emergency|blue alert|law enforcement warning|911 telephone outage/i, color: '#3b82f6', tone: 'attention', phrase: 'National Weather Service has issued a non-weather statement.' },
    { id: 'civil-emergency', label: 'Civil Emergency Message', match: /civil (emergency|danger) message/i, color: '#dc2626', tone: 'siren', phrase: 'National Weather Service has issued a Civil Emergency Message.' },
    { id: 'shelter-in-place', label: 'Shelter In Place Warning', match: /shelter in place/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued a Shelter In Place Warning.' },
    { id: 'evacuation-immediate', label: 'Evacuation Immediate', match: /evacuation immediate/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued an Evacuation Immediate alert.' },
    { id: 'hazardous-materials-warning', label: 'Hazardous Materials Warning', match: /hazardous materials/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued a Hazardous Materials Warning.' },
    { id: 'local-area-emergency', label: 'Local Area Emergency', match: /local area emergency/i, color: '#dc2626', tone: 'siren', phrase: 'National Weather Service has issued a Local Area Emergency.' },
    { id: 'nuclear-power-plant-warning', label: 'Nuclear Power Plant Warning', match: /nuclear power plant|radiological hazard/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued a Nuclear/Radiological Warning.' },
    { id: 'earthquake-warning', label: 'Earthquake Warning', match: /earthquake (warning|advisory)/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued an Earthquake Warning.' },
    { id: 'tsunami-warning', label: 'Tsunami Warning', match: /tsunami warning/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued a Tsunami Warning.' },
    { id: 'tsunami-watch', label: 'Tsunami Watch', match: /tsunami watch/i, color: '#b91c1c', tone: 'attention', phrase: 'National Weather Service has issued a Tsunami Watch.' },
    { id: 'volcano-warning', label: 'Volcano Warning', match: /volcano (warning|advisory)/i, color: '#7f1d1d', tone: 'siren', phrase: 'National Weather Service has issued a Volcano Warning.' },
    { id: 'administrative', label: 'Administrative alerts', match: /administrative|daily weather summary|record/i, color: '#64748b', tone: 'attention', phrase: 'National Weather Service has issued an administrative product.' },
  ] },
];

export const ALERT_TYPES: readonly AlertTypeConfig[] = ALERT_SECTIONS.flatMap((section) => section.types);

export const TEST_ALERTS: readonly { id: string; label: string; event: string; phrase: string; tone: AlertTypeConfig['tone'] }[] = [
  { id: 'test-tornado', label: 'Test Tornado Warning', event: 'Tornado Warning', phrase: 'National Weather Service has issued a Tornado Warning for your monitored area.', tone: 'siren' },
  { id: 'test-confirmed-tornado', label: 'Test Confirmed Tornado Warning', event: 'Confirmed Tornado Warning', phrase: 'National Weather Service has issued a Confirmed Tornado Warning for your monitored area.', tone: 'siren' },
  { id: 'test-pds-tornado', label: 'Test PDS Tornado Warning', event: 'PDS Tornado Warning', phrase: 'National Weather Service has issued a Particularly Dangerous Situation Tornado Warning for your monitored area.', tone: 'enhanced' },
  { id: 'test-tornado-emergency', label: 'Test Tornado Emergency', event: 'Tornado Emergency', phrase: 'National Weather Service has issued a Tornado Emergency for your monitored area.', tone: 'siren' },
  { id: 'test-severe-thunderstorm', label: 'Test Severe Thunderstorm Warning', event: 'Severe Thunderstorm Warning', phrase: 'National Weather Service has issued a Severe Thunderstorm Warning for your monitored area.', tone: 'warning' },
  { id: 'test-flash-flood', label: 'Test Flash Flood Warning', event: 'Flash Flood Warning', phrase: 'National Weather Service has issued a Flash Flood Warning for your monitored area.', tone: 'flood' },
  { id: 'test-flash-flood-emergency', label: 'Test Flash Flood Emergency', event: 'Flash Flood Emergency', phrase: 'National Weather Service has issued a Flash Flood Emergency for your monitored area.', tone: 'emergency-flood' },
];

export function alertTypeForEvent(event: string): AlertTypeConfig | null {
  const e = String(event || '');
  return ALERT_TYPES.find((type) => type.match.test(e)) || null;
}

export function isEmergencyEvent(event: string): boolean {
  return /tornado emergency|flash flood emergency|particularly dangerous situation|\bPDS\b|extreme severe thunderstorm/i.test(String(event || ''));
}
