/**
 * Evidence & data completeness rules shared by the DEV submit screen and the
 * QA/QC approval gate. A job cannot be submitted or approved while any
 * mandatory item fails ("Data complete? No → back to field").
 */
import type {
  CheckIn,
  DraftSurveyData,
  EirData,
  Evidence,
  EvidenceCategory,
  Job,
  SafetyChecklistState,
  Service,
  Vessel,
} from '@/data/types';
import { checklistItemsFor, CHECKIN_RADIUS_M } from '@/data/checklist';
import { FORM_SCHEMAS, lpgQuantity } from '@/data/forms';
import { parseContainerNo } from '@/lib/ids';
import { summarizeSurvey } from '@/lib/draftSurvey';

export interface CheckItem {
  key: string;
  label: string;
  ok: boolean;
  detail?: string;
  group: 'Safety' | 'Field data' | 'Evidence' | 'Report' | 'Laboratory';
  target?: 'checklist' | 'eir' | 'draft' | 'form' | 'evidence' | 'submit' | 'lab';
}

export interface JobEvaluationInput {
  job: Job;
  services: Service[];
  vessel?: Vessel;
  checklist?: SafetyChecklistState;
  checkIn?: CheckIn;
  eir?: EirData;
  draftSurvey?: DraftSurveyData;
  forms: Partial<Record<string, Record<string, string | number | boolean>>>;
  findings: string;
  declaration?: { accepted: boolean };
  evidence: Evidence[];
  labVerified?: boolean;
  stage: 'submit' | 'approve';
}

export const EVIDENCE_LABEL: Record<EvidenceCategory, string> = {
  overview: 'Overview / general',
  damage: 'Damage close-up',
  container_no: 'Container number',
  seal: 'Seal',
  draft_mark: 'Draft marks',
  sampling: 'Sampling',
  safety: 'Safety / PPE',
  document: 'Document',
  equipment: 'Equipment',
  measurement: 'Measurement reading',
  cargo: 'Cargo',
  other: 'Other',
};

export function requiredEvidence(services: Service[]): Partial<Record<EvidenceCategory, number>> {
  const req: Partial<Record<EvidenceCategory, number>> = {};
  for (const s of services) for (const r of s.requiredEvidence) req[r.category] = Math.max(req[r.category] ?? 0, r.min);
  return req;
}

export function evaluateJob(input: JobEvaluationInput): { items: CheckItem[]; ok: boolean; percent: number; failed: CheckItem[] } {
  const { job, services, checklist, checkIn, eir, draftSurvey, forms, findings, declaration, vessel } = input;
  const evidence = input.evidence.filter((e) => !e.deleted && e.jobId === job.id);
  const items: CheckItem[] = [];

  // Safety
  const clItems = checklistItemsFor(job);
  const missing = clItems.filter((i) => !checklist?.items?.[i.key]);
  items.push({ key: 'checklist', group: 'Safety', label: 'Safety & equipment checklist completed', ok: missing.length === 0, detail: missing.length ? `${missing.length} item(s) not confirmed` : undefined, target: 'checklist' });
  items.push({ key: 'checkin', group: 'Safety', label: 'Location check-in recorded', ok: !!checkIn && checkIn.distanceM <= CHECKIN_RADIUS_M * 1.5, detail: checkIn ? `${checkIn.source === 'simulated' ? 'Simulated' : 'Device'} GPS · ${Math.round(checkIn.distanceM)} m from site` : 'No check-in', target: 'checklist' });

  // Field data per module
  for (const s of services) {
    if (s.module === 'eir') {
      const problems: string[] = [];
      if (!eir) problems.push('EIR not started');
      else {
        const c = parseContainerNo(eir.containerNo || '');
        if (!eir.containerNo) problems.push('container number missing');
        else if (!c.validFormat) problems.push('container number not in ISO 6346 format');
        if (!eir.seal) problems.push('seal number missing');
        if (!eir.size || !eir.type) problems.push('size/type missing');
        if (!eir.location) problems.push('inspection location missing');
        if (eir.overallCondition !== 'Sound' && eir.damages.length === 0) problems.push('condition is not "Sound" but no damage recorded');
        const noPhoto = eir.damages.filter((d) => !d.photoIds.some((pid) => evidence.some((e) => e.id === pid)));
        if (noPhoto.length) problems.push(`${noPhoto.length} damage record(s) without photo`);
      }
      items.push({ key: 'eir', group: 'Field data', label: 'Digital EIR complete (container, seal, damage records with photos)', ok: problems.length === 0, detail: problems.join('; ') || (eir ? `${eir.damages.length} damage record(s)` : undefined), target: 'eir' });
    } else if (s.module === 'draft') {
      let ok = false;
      let detail = 'Initial and final stages required';
      if (draftSurvey && vessel) {
        const sum = summarizeSurvey(vessel, draftSurvey.stages, draftSurvey.operation, draftSurvey.blQuantity);
        const hasInitial = !!sum.initial?.ok;
        const hasFinal = !!sum.final?.ok;
        ok = hasInitial && hasFinal && (sum.cargo ?? 0) > 0;
        detail = [hasInitial ? 'initial ✓' : 'initial missing/invalid', hasFinal ? 'final ✓' : 'final missing/invalid', sum.cargo !== undefined ? `cargo ${Math.round(sum.cargo).toLocaleString('en-US')} MT` : ''].filter(Boolean).join(' · ');
      }
      items.push({ key: 'draft', group: 'Field data', label: 'Draft survey: initial & final stages calculated without errors', ok, detail, target: 'draft' });
    } else {
      const schema = FORM_SCHEMAS[s.module] ?? [];
      const data = forms[s.code] ?? {};
      const miss = schema.filter((fld) => fld.required && (data[fld.key] === undefined || data[fld.key] === '' || data[fld.key] === false || (typeof data[fld.key] === 'number' && !Number.isFinite(data[fld.key] as number))));
      let extra: string | undefined;
      let ok = miss.length === 0;
      if (s.module === 'lpg') {
        const q = lpgQuantity(data);
        if (q.measuredCount === 0) {
          ok = false;
          extra = 'no complete tank gauging';
        }
      }
      items.push({ key: `form-${s.code}`, group: 'Field data', label: `${s.shortName}: mandatory fields completed`, ok, detail: [miss.length ? `${miss.length} field(s) missing: ${miss.slice(0, 3).map((m) => m.label).join(', ')}${miss.length > 3 ? '…' : ''}` : '', extra].filter(Boolean).join('; ') || undefined, target: 'form' });
    }
  }

  // Evidence
  const req = requiredEvidence(services);
  for (const [cat, min] of Object.entries(req) as [EvidenceCategory, number][]) {
    const n = evidence.filter((e) => e.category === cat).length;
    items.push({ key: `ev-${cat}`, group: 'Evidence', label: `${EVIDENCE_LABEL[cat]} photos (min ${min})`, ok: n >= min, detail: `${n} of ${min}`, target: 'evidence' });
  }

  // Report
  items.push({ key: 'findings', group: 'Report', label: 'Findings / remarks written', ok: (findings ?? '').trim().length >= 15, detail: (findings ?? '').trim().length < 15 ? 'At least 15 characters' : undefined, target: 'submit' });
  if (input.stage === 'submit') items.push({ key: 'declaration', group: 'Report', label: 'Surveyor declaration accepted', ok: !!declaration?.accepted, target: 'submit' });

  if (input.stage === 'approve' && job.labRequired) items.push({ key: 'lab', group: 'Laboratory', label: 'Laboratory results verified and COA issued (SIMLAB)', ok: !!input.labVerified, target: 'lab' });

  const okCount = items.filter((i) => i.ok).length;
  const failed = items.filter((i) => !i.ok);
  return { items, ok: failed.length === 0, percent: Math.round((okCount / items.length) * 100), failed };
}

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371e3;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
