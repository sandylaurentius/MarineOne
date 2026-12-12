import type { Job, ServiceCode } from './types';

export interface ChecklistItem {
  key: string;
  label: string;
  group: 'Personal protective equipment' | 'Safety briefing' | 'Site conditions' | 'Equipment readiness';
  hint?: string;
  auto?: 'calibration';
}

const HAZARDOUS: ServiceCode[] = ['LPG', 'LNG', 'BUNKER', 'TANK', 'LIQQ'];

export function checklistItemsFor(job: Pick<Job, 'anchorage' | 'serviceCodes'>): ChecklistItem[] {
  const items: ChecklistItem[] = [
    { key: 'ppe_helmet', label: 'Safety helmet with chin strap', group: 'Personal protective equipment' },
    { key: 'ppe_shoes', label: 'Safety shoes / boots', group: 'Personal protective equipment' },
    { key: 'ppe_vest', label: 'High-visibility vest or coverall', group: 'Personal protective equipment' },
    { key: 'ppe_gloves', label: 'Gloves and eye protection', group: 'Personal protective equipment' },
  ];
  if (job.anchorage) items.push({ key: 'ppe_lifejacket', label: 'Life jacket for launch-boat / pilot-ladder transfer', group: 'Personal protective equipment', hint: 'Anchorage job' });
  items.push(
    { key: 'brief_toolbox', label: 'Toolbox talk / safety briefing with terminal or ship completed', group: 'Safety briefing' },
    { key: 'brief_permit', label: 'Access clearance obtained (terminal pass, gangway watch)', group: 'Safety briefing' },
    { key: 'brief_emergency', label: 'Emergency contact and muster point confirmed', group: 'Safety briefing' },
    { key: 'site_weather', label: 'Weather and sea state acceptable for the activity', group: 'Site conditions' },
    { key: 'site_lighting', label: 'Adequate lighting and visibility', group: 'Site conditions' },
    { key: 'site_hazards', label: 'Hazards identified (moving equipment, open hatches, stacking)', group: 'Site conditions' },
    { key: 'eq_ready', label: 'Assigned equipment present and functional', group: 'Equipment readiness' },
    { key: 'eq_calibration', label: 'Calibration of measuring equipment is valid', group: 'Equipment readiness', auto: 'calibration' },
    { key: 'eq_device', label: 'Field device charged / power bank available', group: 'Equipment readiness' },
  );
  if (job.serviceCodes.some((c) => HAZARDOUS.includes(c))) items.push({ key: 'eq_gas', label: 'Gas detector bump-tested before entry', group: 'Equipment readiness', hint: 'Hazardous cargo' });
  return items;
}

/** Maximum distance (m) between check-in position and job location to count as on site. */
export const CHECKIN_RADIUS_M = 3000;
