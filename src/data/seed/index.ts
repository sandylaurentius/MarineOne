/**
 * Demo dataset generator. Deterministic (fixed PRNG seed) and anchored to the
 * demo clock (Monday 13 Dec 2027, real WIB time of day), so every reset gives
 * the same story: Marine One pilot since July 2027, 127 jobs before the
 * featured job MO-2027-000128.
 */
import type {
  ActivityLog,
  Assignment,
  Certificate,
  Collections,
  Complaint,
  ComplaintCategory,
  Customer,
  DamageRecord,
  DbMeta,
  DeviceHeartbeat,
  DraftSurveyData,
  EirData,
  Evidence,
  EvidenceCategory,
  ExportDoc,
  Inspection,
  IntegrationMessage,
  Invoice,
  Job,
  JobStatus,
  LabResult,
  LabSample,
  Notification,
  Payment,
  Report,
  ServerDB,
  Service,
  ServiceCode,
  SosAlert,
  User,
  Vessel,
  VesselRecord,
} from '../types';
import { COLLECTIONS } from '../types';
import { computeAnchorOffset, DAY, HOUR, MIN, setClockOffset, wibParts, wibToMs } from '@/lib/clock';
import { describeLocation } from '@/lib/container';
import { BRANCHES, buildEquipment, buildTariffs, buildUsers, buildVessels, CUSTOMERS, LOCATIONS, ROLES, SERVICES } from './reference';
import { Rng } from './rng';
import { quote } from '@/api/pricing';
import { defaultRoiSignatories } from '@/api/roi';
import { LAB_EVENT, LAB_STATUS_LABEL } from '@/api/lab';
import { completeErp, suggestErp } from '../erpMaster';
import { illustrationDataUrl, type IllustrationSpec } from './images';
import { checklistItemsFor } from '../checklist';
import { FORM_SCHEMAS, LPG_TANKS, lpgKey } from '../forms';
import {
  fmtCertNo,
  fmtCoaNo,
  fmtComplaintNo,
  fmtECertRef,
  fmtEFaktur,
  fmtEirNo,
  fmtEProjectRef,
  fmtErpOrderNo,
  fmtErpRef,
  fmtInvoiceNo,
  fmtJobId,
  fmtLsNo,
  fmtReportNo,
  fmtSampleNo,
  fmtSimlabRef,
  fmtSimlabRequestNo,
  fmtVaNumber,
  fmtWorkOrderNo,
} from '@/lib/ids';
import { stageFor } from './drafts';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { SCHEMA_VERSION } from '@/store/db';
import { fmtDateTime } from '@/lib/format';
import { withLang } from '@/i18n/lang';

const iso = (ms: number) => new Date(ms).toISOString();

type Times = Partial<Record<'confirmed' | 'assigned' | 'accepted' | 'started' | 'fieldSubmitted' | 'labCompleted' | 'revision' | 'certified' | 'closed' | 'invoiced' | 'cancelled' | 'sampleReceived', number>>;

interface Plan {
  key: string;
  createdAt: number;
  status: JobStatus;
  services: ServiceCode[];
  customerId: string;
  branchId: string;
  locationId: string;
  vesselId: string;
  surveyorId?: string;
  boxCount?: number;
  tonnage?: number;
  source: Job['source'];
  createdBy?: string;
  times: Times;
  sameShift: boolean;
  scheduledStart?: number;
  incompleteEvidence?: boolean;
  demoTag?: Job['demoTag'];
  containers?: Job['containers'];
  /** Size/type for generated container lists when the order text names them (e.g. "40 × 40ft HC"). */
  containerSpec?: { size: '20' | '40'; type: string };
  instructions?: string;
  cancelReason?: string;
  labStatus?: LabSample['status'];
  priority?: Job['priority'];
}

export function emptyDb(): Collections {
  const out: Record<string, Record<string, unknown>> = {};
  for (const c of COLLECTIONS) out[c] = {};
  return out as unknown as Collections;
}

/** Demo records are generated in English whatever the display language; the UI translates them on display. */
export function generateSeed(mode: DbMeta['demoMode'] = 'presubmitted'): ServerDB {
  return withLang('en', () => buildSeed(mode));
}

function buildSeed(mode: DbMeta['demoMode']): ServerDB {
  const realNow = Date.now();
  const offset = computeAnchorOffset(realNow);
  setClockOffset(offset);
  const NOW = realNow + offset;
  const A = (h: number) => NOW - h * HOUR;
  const rng = new Rng(20271213);
  // Integration messages are only written inside a 7-day window that moves with the time of day the data is
  // seeded, so they draw from their own stream; otherwise every later random value would shift between resets.
  const integRng = new Rng(20271214);
  const db = emptyDb();

  const put = <C extends keyof Collections>(c: C, rec: Collections[C][string]) => {
    (db[c] as Record<string, unknown>)[(rec as { id: string }).id] = rec;
    return rec;
  };

  ROLES.forEach((r) => put('roles', r));
  BRANCHES.forEach((b) => put('branches', b));
  LOCATIONS.forEach((l) => put('locations', l));
  SERVICES.forEach((s) => put('services', s));
  const tariffs = buildTariffs(NOW);
  tariffs.forEach((t) => put('tariffs', t));
  CUSTOMERS.forEach((c) => put('customers', c));
  const users = buildUsers(NOW);
  users.forEach((u) => put('users', u));
  const vessels = buildVessels(NOW);
  vessels.forEach((v) => put('vessels', v));
  const { equipment, calibrations } = buildEquipment(NOW);
  equipment.forEach((e) => put('equipment', e));
  calibrations.forEach((c) => put('calibrations', c));

  const userById = Object.fromEntries(users.map((u) => [u.id, u]));
  const svc = (code: ServiceCode) => SERVICES.find((s) => s.code === code)!;
  const vesselById = Object.fromEntries(vessels.map((v) => [v.id, v]));
  const custById = Object.fromEntries(CUSTOMERS.map((c) => [c.id, c]));
  const branchById = Object.fromEntries(BRANCHES.map((b) => [b.id, b]));
  const locById = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));
  const surveyors = users.filter((u) => u.role === 'surveyor');
  const opsFor = (branchId: string) => users.find((u) => u.role === 'ops' && u.branchId === branchId) ?? userById['u-ops-01'];
  const qaFor = (branchId: string) => (['BR-BJM', 'BR-BPN', 'BR-BON', 'BR-SGT'].includes(branchId) ? userById['u-qa-02'] : userById['u-qa-01']);
  const labFor = (branchId: string) => (branchId === 'BR-BJM' ? userById['u-lab-02'] : userById['u-lab-01']);
  // Coal goes to the Banjarmasin or East Kutai coal laboratory; Bahodopi nickel ore to the mineral laboratory.
  const labBranch = (branchId: string) => (branchId === 'BR-BJM' || branchId === 'BR-BHD' ? branchId : 'BR-SGT');
  const SYSTEM = { name: 'Marine One', role: 'system' as const };
  /** Updates pushed by SIMLAB (same actor fields as the runtime SIMLAB_ACTOR). */
  const SIMLAB = { id: 'simlab', name: 'SIMLAB (simulated)', role: 'integration' as const };

  let actSeq = 0;
  const log = (at: number, actor: User | typeof SIMLAB | 'system' | 'integration', app: ActivityLog['app'], action: string, entityType: string, entityId: string, jobId?: string, details?: string) => {
    actSeq++;
    const a: ActivityLog = {
      id: `ACT-${String(actSeq).padStart(6, '0')}`,
      at: iso(at),
      actorId: typeof actor === 'object' ? actor.id : undefined,
      actorName: typeof actor === 'object' ? actor.name : actor === 'system' ? SYSTEM.name : 'Integration layer',
      actorRole: typeof actor === 'object' ? actor.role : actor,
      app,
      action,
      entityType,
      entityId,
      jobId,
      details,
    };
    put('activity', a);
  };

  let intSeq = 0;
  const integ = (at: number, system: IntegrationMessage['system'], direction: IntegrationMessage['direction'], endpoint: string, event: string, jobId: string | undefined, payload: Record<string, unknown>, status: IntegrationMessage['status'] = 'success') => {
    intSeq++;
    put('integrations', { id: `INT-${String(intSeq).padStart(6, '0')}`, at: iso(at), system, direction, endpoint, event, jobId, status, latencyMs: 120 + Math.round(integRng.next() * 680), payload: JSON.stringify(payload) });
  };

  let notifSeq = 0;
  const notify = (at: number, n: Omit<Notification, 'id' | 'at' | 'readBy'>, read = false) => {
    notifSeq++;
    put('notifications', { id: `NTF-${String(notifSeq).padStart(5, '0')}`, at: iso(at), readBy: read ? ['*'] : [], ...n });
  };

  /* ---------------- Plans ---------------- */

  const plans: Plan[] = [];
  const monthBuckets: { y: number; m: number; from: number; to: number; n: number; idx: number }[] = [
    { y: 2027, m: 6, from: 12, to: 31, n: 9, idx: 0 },
    { y: 2027, m: 7, from: 1, to: 31, n: 15, idx: 1 },
    { y: 2027, m: 8, from: 1, to: 30, n: 19, idx: 2 },
    { y: 2027, m: 9, from: 1, to: 31, n: 23, idx: 3 },
    { y: 2027, m: 10, from: 1, to: 30, n: 27, idx: 4 },
    { y: 2027, m: 11, from: 1, to: 7, n: 15, idx: 5 },
  ];
  const svcMix: [ServiceCode[], number][] = [
    [['CTR'], 26],
    [['STF'], 11],
    [['COAL'], 9],
    [['COAL', 'DRAFT'], 9],
    [['DRAFT'], 9],
    [['LPG'], 8],
    [['BUNKER'], 7],
    [['PRELOAD'], 6],
    [['LASH'], 5],
    [['HIRE'], 4],
    [['HOLD'], 2],
    [['TANK'], 1],
  ];
  const branchMix: Record<string, [string, number][]> = {
    CTR: [['BR-JKT', 68], ['BR-SBY', 32]],
    STF: [['BR-JKT', 60], ['BR-SBY', 40]],
    COAL: [['BR-BJM', 40], ['BR-SGT', 30], ['BR-BHD', 15], ['BR-BON', 15]],
    DRAFT: [['BR-BJM', 35], ['BR-SGT', 20], ['BR-BHD', 25], ['BR-SBY', 20]],
    LPG: [['BR-BPN', 55], ['BR-BON', 30], ['BR-JKT', 15]],
    BUNKER: [['BR-BPN', 60], ['BR-JKT', 40]],
    PRELOAD: [['BR-SBY', 60], ['BR-BHD', 40]],
    LASH: [['BR-SBY', 60], ['BR-JKT', 40]],
    HIRE: [['BR-JKT', 70], ['BR-SBY', 30]],
    HOLD: [['BR-BJM', 60], ['BR-SGT', 40]],
    TANK: [['BR-BPN', 60], ['BR-JKT', 40]],
  };
  const locFor = (code: ServiceCode, branchId: string): string => {
    const opts: Record<string, Partial<Record<ServiceCode, string[]>>> = {
      'BR-JKT': { CTR: ['loc-priok-ct', 'loc-priok-ct', 'loc-priok-depot'], STF: ['loc-priok-depot', 'loc-priok-ct'], LPG: ['loc-priok-lpg'], BUNKER: ['loc-priok-anch'], LASH: ['loc-priok-ct'], HIRE: ['loc-priok-anch'], TANK: ['loc-priok-lpg'] },
      'BR-SBY': { CTR: ['loc-perak-ct'], STF: ['loc-perak-ct'], DRAFT: ['loc-perak-anch'], PRELOAD: ['loc-perak-jamrud'], LASH: ['loc-perak-jamrud'], HIRE: ['loc-perak-anch'] },
      'BR-BHD': { COAL: ['loc-bhd-jetty', 'loc-bhd-jetty', 'loc-bhd-anch'], DRAFT: ['loc-bhd-anch', 'loc-bhd-jetty'], PRELOAD: ['loc-bhd-jetty'] },
      'BR-BJM': { COAL: ['loc-bjm-taboneo', 'loc-bjm-taboneo', 'loc-bjm-taboneo', 'loc-bjm-port'], DRAFT: ['loc-bjm-taboneo'], HOLD: ['loc-bjm-taboneo'] },
      'BR-BPN': { LPG: ['loc-bpn-lpg'], BUNKER: ['loc-bpn-anch'], TANK: ['loc-bpn-anch'] },
      'BR-BON': { LPG: ['loc-bon-jetty'], COAL: ['loc-bon-coal'] },
      'BR-SGT': { COAL: ['loc-sgt-terminal'], DRAFT: ['loc-sgt-terminal'], HOLD: ['loc-sgt-terminal'] },
    };
    return rng.pick(opts[branchId]?.[code] ?? LOCATIONS.filter((l) => l.branchId === branchId && l.type !== 'lab').map((l) => l.id));
  };
  const custFor = (code: ServiceCode, branchId: string): string => {
    if (code === 'CTR') return branchId === 'BR-JKT' ? rng.weighted([['CUS-NSL', 45], ['CUS-CFF', 30], ['CUS-JCL', 18], ['CUS-ACL', 7]]) : rng.weighted([['CUS-JCL', 60], ['CUS-BMU', 25], ['CUS-NSL', 15]]);
    if (code === 'STF') return branchId === 'BR-JKT' ? rng.pick(['CUS-CFF', 'CUS-NSL']) : 'CUS-JCL';
    if (code === 'COAL' || code === 'DRAFT' || code === 'HOLD') return branchId === 'BR-BJM' ? 'CUS-BBE' : branchId === 'BR-BHD' ? 'CUS-MNS' : branchId === 'BR-SBY' ? 'CUS-BMU' : 'CUS-MCR';
    if (code === 'LPG') return 'CUS-SPN';
    if (code === 'BUNKER' || code === 'TANK') return 'CUS-SBS';
    if (code === 'PRELOAD') return branchId === 'BR-BHD' ? 'CUS-MNS' : 'CUS-BMU';
    if (code === 'LASH') return rng.pick(['CUS-BMU', 'CUS-JCL']);
    return 'CUS-ACL';
  };
  const vesselFor = (code: ServiceCode, branchId: string, customerId: string): string => {
    const byType = (types: Vessel['type'][]) => vessels.filter((v) => types.includes(v.type));
    let pool: Vessel[];
    if (code === 'CTR' || code === 'STF') pool = byType(['Container Ship']);
    else if (code === 'COAL' || code === 'DRAFT' || code === 'HOLD') {
      const ids: Record<string, string[]> = { 'BR-BJM': ['v-bpride', 'v-sebuku', 'v-barito', 'v-tb-kapuas'], 'BR-SGT': ['v-mspirit', 'v-kfort'], 'BR-BON': ['v-kfort', 'v-mspirit'], 'BR-BHD': ['v-cpearl', 'v-morore'], 'BR-SBY': ['v-barito', 'v-sebuku'] };
      pool = (ids[branchId] ?? ['v-bpride']).map((id) => vesselById[id]);
    } else if (code === 'LPG') pool = byType(['LPG Carrier']);
    else if (code === 'BUNKER' || code === 'TANK') pool = byType(['Tanker']);
    else if (code === 'PRELOAD' || code === 'LASH') pool = byType(['General Cargo']);
    else pool = byType(['Container Ship', 'Bulk Carrier']);
    const own = pool.filter((v) => v.operatorCustomerId === customerId);
    return rng.pick(own.length && rng.chance(0.7) ? own : pool).id;
  };
  const surveyorFor = (codes: ServiceCode[], branchId: string): string => {
    const ok = surveyors.filter((s) => s.branchId === branchId && codes.every((c) => s.competencies?.includes(c)) && s.id !== 'u-sv-galih');
    const any = surveyors.filter((s) => codes.every((c) => s.competencies?.includes(c)));
    const pool = ok.length ? ok : any.length ? any : surveyors.filter((s) => s.branchId === branchId);
    // Budi and Agus get a slightly larger share so their DEV history is rich
    const weighted = pool.map((s) => [s.id, s.id === 'u-sv-budi' || s.id === 'u-sv-agus' ? 1.6 : 1] as [string, number]);
    return rng.weighted(weighted);
  };
  const fieldHours = (codes: ServiceCode[], boxes = 1): number => {
    const c = codes.join('+');
    if (c === 'CTR') return Math.min(14, 0.75 + boxes * 0.08);
    if (c === 'STF') return Math.min(12, 1 + boxes * 0.25);
    if (c === 'COAL') return rng.float(14, 38);
    if (c === 'COAL+DRAFT') return rng.float(18, 40);
    if (c === 'DRAFT') return rng.float(16, 34);
    if (c === 'LPG') return rng.float(6, 12);
    if (c === 'BUNKER') return rng.float(3, 5);
    if (c === 'PRELOAD') return rng.float(3, 7);
    if (c === 'LASH') return rng.float(2.5, 5);
    if (c === 'HIRE') return rng.float(4, 8);
    return rng.float(2, 5);
  };

  for (const b of monthBuckets) {
    for (let i = 0; i < b.n; i++) {
      const day = b.from + Math.floor(((i + rng.next()) / b.n) * (b.to - b.from + 1));
      const createdAt = wibToMs(b.y, b.m, Math.min(day, b.to), rng.int(7, 18), rng.int(0, 59));
      const services = rng.weighted(svcMix);
      const branchId = rng.weighted(branchMix[services[0]]);
      const locationId = locFor(services[0], branchId);
      const customerId = custFor(services[0], branchId);
      const vesselId = vesselFor(services[0], branchId, customerId);
      const surveyorId = surveyorFor(services, branchId);
      const boxCount = services[0] === 'CTR' ? rng.weighted([[rng.int(1, 10), 30], [rng.int(11, 60), 45], [rng.int(61, 220), 25]]) : services[0] === 'STF' ? rng.int(4, 60) : undefined;
      const rawTonnage = services.includes('COAL') ? rng.int(42, 76) * 1000 + rng.int(0, 9) * 100 : undefined;
      const tonnage = rawTonnage !== undefined ? Math.min(rawTonnage, Math.floor((vesselById[vesselId].dwt * 0.93 - 600) / 100) * 100) : undefined;
      const idx = b.idx;
      const pDispatch = [0.62, 0.7, 0.76, 0.82, 0.86, 0.9][idx];
      const pShift = [0.68, 0.74, 0.8, 0.85, 0.89, 0.92][idx];
      const pSameDay = [0.6, 0.66, 0.72, 0.8, 0.85, 0.88][idx];
      const t: Times = {};
      t.confirmed = createdAt + rng.float(0.2, idx < 2 ? 6 : 3) * HOUR;
      const dispatchMin = rng.chance(pDispatch) ? rng.float(14, 115) : rng.float(125, 320);
      t.assigned = t.confirmed + dispatchMin * MIN;
      t.accepted = t.assigned + rng.float(4, 35) * MIN;
      const scheduled = createdAt + rng.float(2, 20) * HOUR;
      t.started = Math.max(t.accepted + 20 * MIN, scheduled);
      const fh = fieldHours(services, boxCount);
      const sameShift = rng.chance(pShift);
      t.fieldSubmitted = t.started + fh * HOUR + (sameShift ? rng.float(0.2, 2) : rng.float(6, 20)) * HOUR;
      const labRequired = services.includes('COAL');
      if (labRequired) {
        t.sampleReceived = t.fieldSubmitted + rng.float(3, 10) * HOUR;
        t.labCompleted = t.fieldSubmitted + rng.float(20, 56) * HOUR;
      }
      const dataComplete = t.labCompleted ?? t.fieldSubmitted;
      t.certified = dataComplete + (rng.chance(pSameDay) ? rng.float(0.5, 11) : rng.float(13, 40)) * HOUR;
      t.closed = t.certified + rng.float(0.3, 10) * HOUR;
      t.invoiced = idx < 3 ? t.closed + (rng.chance(0.55) ? rng.float(4, 23) : rng.float(25, 96)) * HOUR : t.closed + (rng.chance(0.92) ? rng.float(1, 10) * MIN : rng.float(2, 18) * HOUR);
      // keep inside "the past"
      const latest = NOW - 3 * HOUR;
      if (t.invoiced > latest) {
        const span = t.invoiced - createdAt;
        const factor = (latest - createdAt) / span;
        for (const k of Object.keys(t) as (keyof Times)[]) t[k] = createdAt + ((t[k] as number) - createdAt) * factor;
      }
      plans.push({ key: `H${plans.length}`, createdAt, status: 'closed', services, customerId, branchId, locationId, vesselId, surveyorId, boxCount, tonnage, source: rng.chance(0.35 + idx * 0.08) ? 'sim_portal' : rng.chance(0.5) ? 'order_hub' : 'eproject', times: t, sameShift, scheduledStart: scheduled });
    }
  }

  // Cancelled. Fixed calendar times like the history above: relative to NOW they would move between history jobs
  // with the time of day the data is seeded, and every later Job ID would change.
  const c1At = wibToMs(2027, 11, 4, 10, 40);
  const c2At = wibToMs(2027, 10, 28, 8, 20);
  plans.push({ key: 'C1', createdAt: c1At, status: 'cancelled', services: ['TANK'], customerId: 'CUS-SBS', branchId: 'BR-BPN', locationId: 'loc-bpn-anch', vesselId: 'v-mt-sj', source: 'sim_portal', times: { cancelled: c1At + 0.3 * DAY }, sameShift: true, cancelReason: 'Customer postponed – vessel schedule changed' });
  plans.push({ key: 'C2', createdAt: c2At, status: 'cancelled', services: ['CTR'], customerId: 'CUS-JCL', branchId: 'BR-SBY', locationId: 'loc-perak-ct', vesselId: 'v-pvoy', boxCount: 22, source: 'order_hub', times: { confirmed: c2At + 0.05 * DAY, cancelled: c2At + 0.2 * DAY }, sameShift: true, cancelReason: 'Duplicate order – replaced by a consolidated order' });

  // Active jobs (explicit storyline)
  const act = (p: Omit<Plan, 'sameShift' | 'source'> & { sameShift?: boolean; source?: Job['source'] }) => plans.push({ sameShift: true, source: 'order_hub', ...p });
  act({ key: 'A1', createdAt: A(52), status: 'certified', services: ['CTR'], customerId: 'CUS-JCL', branchId: 'BR-SBY', locationId: 'loc-perak-ct', vesselId: 'v-pvoy', surveyorId: 'u-sv-wahyu', boxCount: 64, source: 'sim_portal', times: { confirmed: A(51.2), assigned: A(50.5), accepted: A(50.3), started: A(9), fieldSubmitted: A(5.5), certified: A(3.2) } });
  act({ key: 'A2', createdAt: A(30), status: 'certified', services: ['HIRE'], customerId: 'CUS-ACL', branchId: 'BR-JKT', locationId: 'loc-priok-anch', vesselId: 'v-arbr', surveyorId: 'u-sv-budi', times: { confirmed: A(29.4), assigned: A(28.6), accepted: A(28.5), started: A(27), fieldSubmitted: A(22.5), certified: A(19.8) } });
  act({ key: 'A3', createdAt: A(28), status: 'qa_review', services: ['CTR'], customerId: 'CUS-NSL', branchId: 'BR-JKT', locationId: 'loc-priok-ct', vesselId: 'v-nstar', surveyorId: 'u-sv-budi', boxCount: 12, source: 'sim_portal', times: { confirmed: A(27.5), assigned: A(26.9), accepted: A(26.8), started: A(4.2), fieldSubmitted: A(1.4) } });
  act({ key: 'A4', createdAt: A(33), status: 'qa_review', services: ['CTR'], customerId: 'CUS-CFF', branchId: 'BR-JKT', locationId: 'loc-priok-depot', vesselId: 'v-sexp', surveyorId: 'u-sv-nur', boxCount: 4, source: 'eproject', incompleteEvidence: true, times: { confirmed: A(32), assigned: A(31.2), accepted: A(31), started: A(6), fieldSubmitted: A(2.6) } });
  act({ key: 'A5', createdAt: A(70), status: 'qa_review', services: ['COAL', 'DRAFT'], customerId: 'CUS-MCR', branchId: 'BR-SGT', locationId: 'loc-sgt-terminal', vesselId: 'v-mspirit', surveyorId: 'u-sv-arif', tonnage: 72_400, times: { confirmed: A(69), assigned: A(68.2), accepted: A(68), started: A(60), fieldSubmitted: A(30), sampleReceived: A(27), labCompleted: A(3.5) } });
  act({ key: 'A6', createdAt: A(80), status: 'lab_testing', services: ['COAL'], customerId: 'CUS-BBE', branchId: 'BR-BJM', locationId: 'loc-bjm-taboneo', vesselId: 'v-sebuku', surveyorId: 'u-sv-taufik', tonnage: 55_000, labStatus: 'testing', times: { confirmed: A(79.5), assigned: A(78.8), accepted: A(78.5), started: A(70), fieldSubmitted: A(26), sampleReceived: A(20) } });
  act({ key: 'A7', createdAt: A(64), status: 'lab_testing', services: ['COAL'], customerId: 'CUS-MNS', branchId: 'BR-BHD', locationId: 'loc-bhd-jetty', vesselId: 'v-cpearl', surveyorId: 'u-sv-made', tonnage: 52_000, labStatus: 'verification', times: { confirmed: A(63.4), assigned: A(62.6), accepted: A(62.4), started: A(50), fieldSubmitted: A(18), sampleReceived: A(12) } });
  act({ key: 'A8', createdAt: A(26), status: 'in_progress', services: ['LPG'], customerId: 'CUS-SPN', branchId: 'BR-BPN', locationId: 'loc-bpn-lpg', vesselId: 'v-lpg-sm', surveyorId: 'u-sv-irfan', times: { confirmed: A(25.6), assigned: A(25.1), accepted: A(25), started: A(2.2) } });
  act({ key: 'A9', createdAt: A(24), status: 'in_progress', services: ['PRELOAD'], customerId: 'CUS-BMU', branchId: 'BR-SBY', locationId: 'loc-perak-jamrud', vesselId: 'v-karimata', surveyorId: 'u-sv-eko', times: { confirmed: A(23.5), assigned: A(22.9), accepted: A(22.6), started: A(1.1) } });
  act({ key: 'A10', createdAt: A(40), status: 'revision', services: ['CTR'], customerId: 'CUS-NSL', branchId: 'BR-JKT', locationId: 'loc-priok-depot', vesselId: 'v-sexp', surveyorId: 'u-sv-rizky', boxCount: 25, source: 'sim_portal', times: { confirmed: A(39.4), assigned: A(38.8), accepted: A(38.6), started: A(8), fieldSubmitted: A(5), revision: A(3.4) } });
  act({ key: 'A11', createdAt: A(22), status: 'accepted', services: ['BUNKER'], customerId: 'CUS-SBS', branchId: 'BR-BPN', locationId: 'loc-bpn-anch', vesselId: 'v-mt-kb', surveyorId: 'u-sv-putri', scheduledStart: NOW + 1.2 * HOUR, times: { confirmed: A(21.6), assigned: A(21), accepted: A(20.9) } });
  act({ key: 'A12', createdAt: A(21.5), status: 'assigned', services: ['STF'], customerId: 'CUS-JCL', branchId: 'BR-SBY', locationId: 'loc-perak-ct', vesselId: 'v-pvoy', surveyorId: 'u-sv-wahyu', boxCount: 18, scheduledStart: NOW + 3 * HOUR, times: { confirmed: A(1.2), assigned: A(0.35) } });
  act({ key: 'A13', createdAt: A(23), status: 'confirmed', services: ['DRAFT'], customerId: 'CUS-MNS', branchId: 'BR-BHD', locationId: 'loc-bhd-anch', vesselId: 'v-morore', scheduledStart: NOW + 6 * HOUR, priority: 'urgent', times: { confirmed: A(1.15) } });
  act({ key: 'A14', createdAt: A(22.5), status: 'confirmed', services: ['LASH'], customerId: 'CUS-BMU', branchId: 'BR-SBY', locationId: 'loc-perak-jamrud', vesselId: 'v-banda', scheduledStart: NOW + 9 * HOUR, times: { confirmed: A(2.7) } });
  act({ key: 'A21', createdAt: A(48), status: 'in_progress', services: ['COAL'], customerId: 'CUS-MCR', branchId: 'BR-BON', locationId: 'loc-bon-coal', vesselId: 'v-kfort', surveyorId: 'u-sv-yoga', tonnage: 78_000, times: { confirmed: A(47.3), assigned: A(46.6), accepted: A(46.5), started: A(6.5) } });
  act({ key: 'A15', createdAt: A(20), status: 'in_progress', services: ['COAL', 'DRAFT'], customerId: 'CUS-BBE', branchId: 'BR-BJM', locationId: 'loc-bjm-taboneo', vesselId: 'v-bpride', surveyorId: 'u-sv-agus', tonnage: 50_250, demoTag: 'featured_draft', instructions: 'Initial & final draft survey with loading supervision and sampling. B/L figure to be compared with draft survey. LS required before vessel departure.', times: { confirmed: A(19.6), assigned: A(19.1), accepted: A(19.0), started: A(17.0) } });
  act({ key: 'A16', createdAt: A(2.5), status: 'new', services: ['STF'], customerId: 'CUS-CFF', branchId: 'BR-JKT', locationId: 'loc-priok-depot', vesselId: 'v-kmer', boxCount: 40, source: 'sim_portal', createdBy: 'u-cus-cff', scheduledStart: NOW + 22 * HOUR, instructions: 'Export stuffing of 40 × 40ft HC, garments. Please confirm surveyor for tomorrow 08:00.', containerSpec: { size: '40', type: 'High Cube (HC)' }, times: {} });

  plans.sort((a, b) => a.createdAt - b.createdAt);
  // A15 must be MO-2027-000126 and A16 MO-2027-000127: ensure they are last two
  const a15 = plans.findIndex((p) => p.key === 'A15');
  const a16 = plans.findIndex((p) => p.key === 'A16');
  if (a15 !== plans.length - 2 || a16 !== plans.length - 1) {
    const p15 = plans[a15];
    const p16 = plans[a16];
    const rest = plans.filter((p) => p !== p15 && p !== p16);
    plans.length = 0;
    plans.push(...rest, p15, p16);
  }

  /* ---------------- Materialize ---------------- */

  const seq = { job: 0, invoice: 0, cert: 0, complaint: 0, sample: 0, report: 0, eir: 0, wo: 0 };
  const jobIdByKey: Record<string, string> = {};
  const evidenceDisplay = (ms: number) => fmtDateTime(ms);

  for (const p of plans) {
    seq.job++;
    const jobId = fmtJobId(2027, seq.job);
    jobIdByKey[p.key] = jobId;
    materialize(p, jobId);
  }

  function materialize(p: Plan, jobId: string) {
    const services = p.services.map(svc);
    const customer = custById[p.customerId] as Customer;
    const branch = branchById[p.branchId];
    const loc = locById[p.locationId];
    const vessel = vesselById[p.vesselId];
    const ops = opsFor(p.branchId);
    const qa = qaFor(p.branchId);
    const sv = p.surveyorId ? userById[p.surveyorId] : undefined;
    /** Report of Inspection – wet-ink signatures, no TTE. Deterministic: no rng draws. */
    const seedRoi = (jobId: string, branchCode: string, n: number, status: 'pending' | 'draft' | 'printed' | 'signed'): ExportDoc => {
      const t0 = t.fieldSubmitted ?? p.createdAt;
      const parties = defaultRoiSignatories({ surveyorName: sv?.name, vesselName: vessel.name, customerName: customer.name });
      const printedAt = t0 + 40 * MIN;
      const signedUpTo = status === 'signed' ? parties.length : status === 'printed' ? parties.length - 1 : 0;
      const doc: ExportDoc = {
        id: `ROI-${jobId}`,
        jobId,
        type: 'ROI',
        docNo: fmtLsNo('ROI', branchCode, 2027, n),
        status,
        createdAt: iso(t0),
        quantityMt: p.tonnage,
        signatories: parties.map((x, i) => (i < signedUpTo ? { ...x, receivedAt: iso(printedAt + (i + 1) * 25 * MIN) } : x)),
        printedAt: status === 'printed' || status === 'signed' ? iso(printedAt) : undefined,
      };
      if (status === 'signed') {
        const at = printedAt + (parties.length + 1) * 25 * MIN;
        doc.signedCopy = { id: `ATT-ROI-${jobId}`, name: `${jobId}_ROI_signed.pdf`, sizeKb: 860 + (Number(jobId.slice(-3)) % 7) * 45, type: 'application/pdf', uploadedAt: iso(at), uploadedBy: ops.id };
        doc.signedAt = iso(at + 10 * MIN);
        doc.signedConfirmedBy = ops.id;
      }
      return doc;
    };
    const t = p.times;
    const labRequired = services.some((s) => s.labRequired);
    const creator = p.createdBy ? userById[p.createdBy] : p.source === 'sim_portal' ? users.find((u) => u.customerId === p.customerId) ?? ops : ops;
    const pricing = quote({ serviceCodes: p.services, boxCount: p.boxCount, tonnage: p.tonnage, tariffs, services: SERVICES, customer, quotedAt: iso(p.createdAt + 5 * MIN) });
    const { warnings: _w, ...pricingQuote } = pricing;
    void _w;
    const cargo = cargoFor(p.services, p.boxCount, p.tonnage, p.branchId);
    const hasField = !!t.started;
    const job: Job = {
      id: jobId,
      status: p.status,
      source: p.source,
      customerId: p.customerId,
      branchId: p.branchId,
      locationId: p.locationId,
      serviceCodes: p.services,
      vesselId: p.vesselId,
      cargo,
      containers: p.containers,
      boxCount: p.boxCount,
      eta: vessel.eta && p.status !== 'closed' ? vessel.eta : iso(p.createdAt + rng.float(3, 20) * HOUR),
      etd: vessel.etd && p.status !== 'closed' ? vessel.etd : undefined,
      scheduledStart: iso(p.scheduledStart ?? t.started ?? p.createdAt + 6 * HOUR),
      instructions: p.instructions ?? instructionFor(p.services),
      customerRef: `PO/${customer.id.slice(4)}/${2027}/${String(1000 + seq.job * 3).slice(-4)}`,
      attachments: [],
      pricing: pricingQuote,
      priority: p.priority ?? (rng.chance(0.12) ? 'urgent' : 'normal'),
      anchorage: loc.type === 'anchorage',
      labRequired,
      surveyorId: p.surveyorId,
      reportIds: [],
      revisionCount: p.status === 'revision' ? 1 : 0,
      qaComments: [],
      createdBy: creator.id,
      createdAt: iso(p.createdAt),
      submittedAt: iso(p.createdAt),
      confirmedAt: t.confirmed ? iso(t.confirmed) : undefined,
      assignedAt: t.assigned ? iso(t.assigned) : undefined,
      acceptedAt: t.accepted ? iso(t.accepted) : undefined,
      startedAt: t.started ? iso(t.started) : undefined,
      fieldSubmittedAt: t.fieldSubmitted ? iso(t.fieldSubmitted) : undefined,
      labCompletedAt: t.labCompleted ? iso(t.labCompleted) : undefined,
      approvedAt: t.certified ? iso(t.certified) : undefined,
      certifiedAt: t.certified ? iso(t.certified) : undefined,
      closedAt: t.closed ? iso(t.closed) : undefined,
      invoicedAt: t.invoiced ? iso(t.invoiced) : undefined,
      cancelledAt: t.cancelled ? iso(t.cancelled) : undefined,
      cancelReason: p.cancelReason,
      demoTag: p.demoTag,
      updatedAt: iso(Math.max(p.createdAt, ...(Object.values(t) as number[]))),
    };
    // ERP classification: Order Hub orders carry it from creation; SIM portal orders get it from operations at confirmation.
    if (p.status !== 'new' || p.source !== 'sim_portal') job.erp = completeErp(suggestErp(p.services, cargo.type));
    if (p.source === 'sim_portal') {
      job.attachments.push({ id: `ATT-${jobId}-1`, name: p.services.includes('CTR') || p.services.includes('STF') ? 'Container_list.txt' : 'Shipping_instruction.txt', sizeKb: 2, type: 'text/plain', uploadedAt: iso(p.createdAt), uploadedBy: creator.id, dataUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(`Simulated customer attachment for ${jobId}\nCustomer: ${customer.name}\nVessel: ${vessel.name}\n(Demo file generated by Marine One seed data)`)}` });
    }
    // containers for container jobs
    if ((p.services.includes('CTR') || p.services.includes('STF')) && !job.containers) {
      const owner = { 'CUS-NSL': 'NSLU', 'CUS-JCL': 'JCLU', 'CUS-CFF': 'CKWU', 'CUS-BMU': 'BMUU', 'CUS-ACL': 'ARFU' }[p.customerId] ?? 'MOXU';
      const n = Math.min(p.boxCount ?? 1, 3);
      job.containers = Array.from({ length: n }, (_, i) => {
        // Both draws happen even when the order names the size/type, so later records are unaffected.
        const size: '20' | '40' = rng.chance(0.55) ? '40' : '20';
        const type = rng.chance(0.85) ? 'Dry (GP)' : 'High Cube (HC)';
        return { number: containerNumber(owner, 100000 + ((seq.job * 7919 + i * 104729) % 899999)), size: p.containerSpec?.size ?? size, type: p.containerSpec?.type ?? type, seal: `SL ${String(400000 + ((seq.job * 31 + i * 7) % 99999))}` };
      });
    }
    put('jobs', job);

    // Creation & order hub
    log(p.createdAt, creator, creator.role === 'customer' ? 'SIM' : 'CC', p.source === 'eproject' ? 'Order imported from eProject' : creator.role === 'customer' ? 'Order submitted via SIM portal' : 'Order created in Order Hub', 'job', jobId, jobId, `${p.services.map((c) => svc(c).shortName).join(' + ')} · ${vessel.name} · ${loc.name}`);
    if (t.confirmed) {
      seq.wo++;
      job.workOrderNo = fmtWorkOrderNo(branch.code, jobId);
      job.eProjectRef = fmtEProjectRef(branch.code, jobId);
      log(t.confirmed, ops, 'CC', 'Order confirmed – digital work order issued', 'job', jobId, jobId, `${job.workOrderNo} · quote ${Math.round(job.pricing.total).toLocaleString('en-US')} IDR`);
      if (t.confirmed > NOW - 7 * DAY) integ(t.confirmed + 2000, 'eProject', 'outbound', 'POST /projects', 'project.created', jobId, { jobId, workOrder: job.workOrderNo, branch: branch.code, services: p.services });
      job.erpOrderNo = fmtErpOrderNo(jobId);
      if (t.confirmed > NOW - 7 * DAY) integ(t.confirmed + 3000, 'ERP', 'outbound', 'POST /sales-orders', 'sales-order.created', jobId, { idempotencyKey: jobId, jobId, workOrderNo: job.workOrderNo, ...job.erp, total: job.pricing.total });
      if (labRequired) {
        job.simlabRequestNo = fmtSimlabRequestNo(branchById[labBranch(p.branchId)].code, jobId);
        if (t.confirmed > NOW - 7 * DAY) integ(t.confirmed + 4000, 'SIMLAB', 'outbound', 'POST /analysis-requests', 'analysis-request.created', jobId, { idempotencyKey: jobId, jobId, erpOrderNo: job.erpOrderNo, ...job.erp, cargo: job.cargo.description, quantity: job.cargo.quantity });
      }
      const woReport: Report = { id: `RPT-${jobId}-WO`, reportNo: fmtReportNo(jobId, 'WO'), jobId, type: 'work_order', title: 'Digital Work Order / E-Instruction', createdAt: iso(t.confirmed), createdBy: ops.id, approved: true, approvedAt: iso(t.confirmed), approvedBy: ops.id, visibleToCustomer: false };
      put('reports', woReport);
      job.reportIds.push(woReport.id);
    }
    if (t.assigned && sv) {
      const dispatchMinutes = Math.round((t.assigned - (t.confirmed ?? t.assigned)) / MIN);
      burnEquipmentDraws(services, p.branchId);
      const asg: Assignment = { id: `ASG-${jobId}`, jobId, surveyorId: sv.id, role: 'lead', assignedAt: iso(t.assigned), assignedBy: ops.id, status: ['closed', 'certified', 'qa_review', 'lab_testing'].includes(p.status) ? 'completed' : 'active', dispatchMinutes };
      put('assignments', asg);
      log(t.assigned, ops, 'CC', 'Surveyor assigned', 'assignment', asg.id, jobId, `${sv.name} · dispatch ${dispatchMinutes} min${dispatchMinutes > 120 ? ' (over 2 h SLA)' : ''}`);
    }
    if (t.accepted && sv) log(t.accepted, sv, 'DEV', 'Work order accepted', 'job', jobId, jobId);
    if (t.started && sv) log(t.started, sv, 'DEV', 'Safety checklist completed – survey started', 'inspection', jobId, jobId, `Check-in at ${loc.name}`);

    // Inspection & evidence
    if (hasField && sv) {
      buildInspection(p, job, services, vessel, sv, loc.lat, loc.lng);
    }
    if (t.fieldSubmitted && sv) {
      log(t.fieldSubmitted, sv, 'DEV', p.incompleteEvidence ? 'Field report imported from legacy upload (transition period – DEV evidence rules not applied)' : 'Field report submitted to QA/QC', 'inspection', jobId, jobId, p.sameShift ? 'Evidence uploaded within the same shift' : 'Evidence uploaded after shift end');
      if (t.fieldSubmitted > NOW - 7 * DAY) integ(t.fieldSubmitted, 'DEV Sync', 'inbound', 'POST /sync/inspections', 'inspection.submitted', jobId, { jobId, surveyor: sv.name, evidence: Object.values(db.evidence).filter((e) => e.jobId === jobId).length });
      const fieldType = services[0].module === 'eir' ? 'eir' : services.some((s) => s.module === 'draft') ? 'draft_survey' : 'inspection';
      const fr: Report = { id: `RPT-${jobId}-FLD`, reportNo: fmtReportNo(jobId, fieldType === 'eir' ? 'EIR' : fieldType === 'draft_survey' ? 'DS' : 'INS'), jobId, type: fieldType, title: fieldType === 'eir' ? 'Digital EIR & Container Survey Report' : fieldType === 'draft_survey' ? 'Draft Survey Report' : `${services[0].shortName} Inspection Report`, createdAt: iso(t.fieldSubmitted), createdBy: sv.id, approved: !!t.certified, approvedAt: t.certified ? iso(t.certified) : undefined, approvedBy: t.certified ? qa.id : undefined, visibleToCustomer: !!t.certified };
      put('reports', fr);
      job.reportIds.push(fr.id);
    }
    if (labRequired && t.fieldSubmitted && sv) buildLab(p, job, sv);
    if (t.revision) {
      job.qaComments.push({ id: `QC-${jobId}-1`, at: iso(t.revision), by: qa.id, kind: 'revision', text: 'Left side wall damage photo is out of focus. Please retake with a measuring tape for scale and confirm the seal number against the door photo.' });
      job.qaReviewerId = qa.id;
      log(t.revision, qa, 'CC', 'Revision requested – returned to surveyor', 'job', jobId, jobId, 'Damage photo unclear; seal number to be confirmed');
    }
    if (t.certified) {
      seq.cert++;
      job.qaReviewerId = qa.id;
      job.qaComments.push({ id: `QC-${jobId}-A`, at: iso(t.certified), by: qa.id, kind: 'approval', text: 'Technical review completed. Results, calculations and evidence verified.' });
      const cert: Certificate = { id: `CRT-${jobId}`, certNo: fmtCertNo(p.services[0], 2027, seq.cert), jobId, title: services[0].certificateTitle, issuedAt: iso(t.certified), issuedBy: qa.id, verificationCode: verificationCode(jobId, seq.cert), status: 'valid', eCertRef: fmtECertRef(2027, seq.cert) };
      put('certificates', cert);
      job.certificateId = cert.id;
      log(t.certified, qa, 'CC', 'QA/QC approved – e-Certificate issued', 'certificate', cert.id, jobId, cert.certNo);
      if (t.certified > NOW - 7 * DAY) integ(t.certified + 1500, 'e-Certificate', 'outbound', 'POST /certificates', 'certificate.issued', jobId, { certNo: cert.certNo, eCertRef: cert.eCertRef, verification: cert.verificationCode });
      // field quality summary
      const evCount = Object.values(db.evidence).filter((e) => e.jobId === jobId).length;
      job.summary = { findings: (db.inspections[jobId]?.findings ?? '').slice(0, 140), evidenceCount: evCount, result: resultFor(p.services), sameShiftEvidence: p.sameShift };
      // LS for coal export
      if (p.services.includes('COAL') && p.branchId !== 'BR-BHD') {
        put('exportDocs', seedRoi(jobId, branch.code, 900 + seq.job, 'signed'));
        const ls: ExportDoc = { id: `LS-${jobId}`, jobId, type: 'LS', docNo: fmtLsNo('LS', branch.code, 2027, seq.cert), status: p.status === 'closed' ? 'issued' : 'submitted', createdAt: iso(t.certified), submittedAt: iso(t.certified + 30 * MIN), issuedAt: p.status === 'closed' ? iso(t.certified + 2 * HOUR) : undefined, inatradeRef: `INATRADE-LS-27-${String(seq.cert * 13).padStart(6, '0')} (sim.)`, quantityMt: p.tonnage, qualitySummary: 'GCV, TM, ash and TS per COA' };
        put('exportDocs', ls);
      }
    } else if (p.services.includes('COAL') && p.branchId !== 'BR-BHD' && p.status !== 'cancelled') {
      put('exportDocs', seedRoi(jobId, branch.code, 900 + seq.job, !t.fieldSubmitted ? 'pending' : p.status === 'lab_testing' ? 'draft' : 'printed'));
      put('exportDocs', { id: `LS-${jobId}`, jobId, type: 'LS', docNo: fmtLsNo('LS', branch.code, 2027, 900 + seq.job), status: p.status === 'qa_review' ? 'draft' : 'pending', createdAt: iso(p.createdAt), quantityMt: p.tonnage });
      put('exportDocs', { id: `LHV-${jobId}`, jobId, type: 'LHV', docNo: fmtLsNo('LHV', branch.code, 2027, 900 + seq.job), status: t.labCompleted ? 'issued' : p.status === 'in_progress' ? 'draft' : 'pending', createdAt: iso(p.createdAt), issuedAt: t.labCompleted ? iso(t.labCompleted + HOUR) : undefined, quantityMt: p.tonnage });
    }
    if (t.closed) {
      log(t.closed, ops, 'CC', 'Job closed', 'job', jobId, jobId, 'All mandatory data complete');
      buildInvoice(p, job, customer);
    }
    if (t.cancelled) log(t.cancelled, ops, 'CC', 'Order cancelled', 'job', jobId, jobId, p.cancelReason);
    put('jobs', job);

    // vessel records
    if (t.certified && p.status === 'closed' && sv) {
      const insp = db.inspections[jobId];
      if (insp?.draftSurvey) {
        const sum = summarizeSurvey(vessel, insp.draftSurvey.stages, insp.draftSurvey.operation, insp.draftSurvey.blQuantity);
        put('vesselRecords', { id: `VR-${jobId}`, vesselId: vessel.id, jobId, date: iso(t.certified), port: loc.name, kind: 'draft_survey', operation: insp.draftSurvey.operation, cargo: cargo.description, cargoQty: sum.cargo ? Math.round(sum.cargo) : undefined, constant: sum.initial ? Math.round(sum.initial.constant) : undefined, displacement: sum.final ? Math.round(sum.final.displacementDensity) : undefined, holdCleanliness: 'Passed', findings: insp.findings, surveyorName: sv.name, reportNo: fmtReportNo(jobId, 'DS') });
      } else {
        put('vesselRecords', { id: `VR-${jobId}`, vesselId: vessel.id, jobId, date: iso(t.certified), port: loc.name, kind: 'inspection', cargo: cargo.description, holdCleanliness: 'n/a', findings: insp?.findings ?? resultFor(p.services), surveyorName: sv.name, reportNo: fmtReportNo(jobId, 'INS') });
      }
    }
  }

  /**
   * Equipment is no longer allocated to jobs at dispatch. Seeds generated before that change drew one
   * random number per required equipment type; the draws are kept so every later record stays identical.
   */
  function burnEquipmentDraws(services: Service[], branchId: string) {
    for (const type of new Set(services.flatMap((s) => s.requiredEquipment))) {
      if (Object.values(db.equipment).some((e) => e.type === type && e.branchId === branchId)) rng.pick([0]);
    }
  }

  function buildInspection(p: Plan, job: Job, services: Service[], vessel: Vessel, sv: User, lat: number, lng: number) {
    const t = p.times;
    const start = t.started!;
    const end = t.fieldSubmitted ?? Math.min(NOW - 10 * MIN, start + fieldHours(p.services, p.boxCount) * HOUR);
    const items: Record<string, boolean> = {};
    for (const it of checklistItemsFor(job)) items[it.key] = true;
    const insp: Inspection = {
      id: job.id,
      jobId: job.id,
      surveyorId: sv.id,
      checklist: { items, completedAt: iso(start - 6 * MIN) },
      checkIn: { lat: lat + rng.float(-0.002, 0.002), lng: lng + rng.float(-0.002, 0.002), accuracy: Math.round(rng.float(4, 18)), source: 'device', at: iso(start - 5 * MIN), distanceM: Math.round(rng.float(40, 420)) },
      forms: {},
      findings: '',
      progress: 0,
      syncedAt: iso(end),
      updatedAt: iso(end),
    };
    const evList: Evidence[] = [];
    const coords = `${insp.checkIn!.lat.toFixed(5)}, ${insp.checkIn!.lng.toFixed(5)} (device)`;
    let evN = 0;
    const addEv = (category: EvidenceCategory, object: string, spec: IllustrationSpec, at: number, notes = '', damageId?: string) => {
      evN++;
      const id = `EV-${job.id}-${String(evN).padStart(2, '0')}`;
      const label = object;
      const url = illustrationDataUrl({ ...spec, category }, { jobId: job.id, time: evidenceDisplay(at), coords, label });
      const e: Evidence = {
        id,
        jobId: job.id,
        surveyorId: sv.id,
        category,
        object,
        notes,
        capturedAt: iso(at),
        uploadedAt: iso(Math.min(at + (p.sameShift ? rng.float(2, 50) : rng.float(360, 800)) * MIN, t.fieldSubmitted ?? NOW - 2 * MIN)),
        lat: insp.checkIn!.lat + rng.float(-0.0006, 0.0006),
        lng: insp.checkIn!.lng + rng.float(-0.0006, 0.0006),
        gpsSource: 'device',
        accuracy: Math.round(rng.float(4, 16)),
        hash: fakeHash(id),
        width: 320,
        height: 240,
        sizeKb: Math.round(rng.float(380, 2600)),
        thumb: url,
        hasBlob: false,
        annotated: category === 'damage' && rng.chance(0.4),
        damageId,
        synthetic: true,
      };
      evList.push(e);
      return e;
    };
    const span = Math.max(end - start, 30 * MIN);
    const at = (f: number) => start + span * Math.min(0.97, f);
    const kind: IllustrationSpec['vesselKind'] = vessel.type === 'Container Ship' ? 'container' : vessel.type === 'Bulk Carrier' || vessel.type === 'Tug & Barge' ? 'bulk' : vessel.type === 'LPG Carrier' ? 'lpg' : vessel.type === 'Tanker' ? 'tanker' : 'general';

    for (const s of services) {
      if (s.module === 'eir') {
        const c = job.containers?.[0] ?? { number: 'MOXU 100000-0', size: '20' as const, type: 'Dry (GP)', seal: 'SL 400000' };
        const variant = rng.int(0, 5);
        const nd = p.incompleteEvidence ? 2 : rng.weighted([[0, 30], [1, 40], [2, 20], [3, 10]]);
        const damages: DamageRecord[] = [];
        const comps: DamageRecord['component'][] = ['left', 'right', 'front', 'doors', 'roof', 'floor', 'corner_posts', 'understructure'];
        for (let i = 0; i < nd; i++) {
          const component = p.key === 'A10' && i === 0 ? 'left' : rng.pick(comps);
          const type = rng.pick(['Dent', 'Dent', 'Hole', 'Bent', 'Corrosion', 'Cut / Tear', 'Scratch / Gouge'] as const);
          const severity = rng.weighted([['Minor', 45], ['Moderate', 35], ['Major', 17], ['Critical', 3]] as [DamageRecord['severity'], number][]);
          const dmgId = `DMG-${job.id}-${i + 1}`;
          const d: DamageRecord = {
            id: dmgId,
            component,
            ...damageSpot(component, rng.next(), rng.next()),
            type,
            severity,
            length: Math.round(rng.float(5, 60)),
            width: Math.round(rng.float(3, 30)),
            depth: type === 'Dent' || type === 'Bent' ? Math.round(rng.float(1, 6)) : undefined,
            repair: severity === 'Minor' ? 'Straighten' : severity === 'Moderate' ? 'Patch' : 'Replace',
            condition: severity === 'Major' || severity === 'Critical' ? 'Repair required' : 'Serviceable',
            remarks: `${type} on ${componentLabel(component).toLowerCase()}, ${severity.toLowerCase()} – ${severity === 'Minor' ? 'no impact on cargo-worthiness' : 'repair recommended before next loading'}.`,
            photoIds: [],
            createdAt: iso(at(0.3 + i * 0.15)),
          };
          if (!(p.incompleteEvidence && i === 1)) {
            const e = addEv('damage', `Damage ${i + 1} – ${componentLabel(component)}`, { category: 'damage', variant: variant + i, damage: type === 'Hole' ? 'hole' : type === 'Corrosion' ? 'corrosion' : type === 'Bent' ? 'bent' : 'dent' }, at(0.32 + i * 0.15), d.remarks, dmgId);
            d.photoIds.push(e.id);
          }
          damages.push(d);
        }
        seq.eir++;
        const eir: EirData = {
          eirNo: fmtEirNo(branchById[p.branchId].code, job.id),
          containerNo: c.number,
          size: c.size,
          type: c.type,
          isoCode: c.size === '40' ? (c.type.includes('HC') ? '45G1' : '42G1') : '22G1',
          seal: c.seal ?? '',
          location: locById[p.locationId].name,
          inspectedAt: iso(at(0.2)),
          movement: 'Condition survey',
          overallCondition: damages.length === 0 ? 'Sound' : damages.some((d) => d.condition === 'Repair required') ? 'Damaged – repair required' : 'Damaged – serviceable',
          cleanliness: rng.pick(['Clean', 'Clean', 'Dirty']),
          damages,
          remarks: (p.boxCount ?? 1) > 1 ? `${p.boxCount} containers inspected; EIR shows exception unit. Others sound.` : '',
        };
        insp.eir = eir;
        addEv('overview', 'Container overview – stack position', { category: 'overview', variant }, at(0.1));
        addEv('container_no', `Container number ${c.number}`, { category: 'container_no', variant, containerNo: c.number.replace('-', ' '), iso: eir.isoCode, seal: c.seal }, at(0.15));
        if (!p.incompleteEvidence) addEv('seal', `Seal ${c.seal}`, { category: 'seal', seal: c.seal }, at(0.18));
      } else if (s.module === 'draft') {
        const ds = buildDraftSurvey(p, vessel, start, end);
        insp.draftSurvey = ds;
        const labels = ['Fwd port', 'Fwd stbd', 'Mid port', 'Mid stbd', 'Aft port', 'Aft stbd'];
        const firstStage = ds.stages[0];
        const vals = [firstStage.readings.fwdP, firstStage.readings.fwdS, firstStage.readings.midP, firstStage.readings.midS, firstStage.readings.aftP, firstStage.readings.aftS];
        labels.forEach((l, i) => addEv('draft_mark', `Initial draft – ${l} ${vals[i].toFixed(2)} m`, { category: 'draft_mark', draftLevel: Math.max(0.05, Math.min(0.95, (12.5 - vals[i]) / 8.5)), draftLabel: `${l} · ${vals[i].toFixed(2)} m` }, at(0.02 + i * 0.01)));
        addEv('measurement', `Hydrometer – dock water density ${firstStage.density.toFixed(4)}`, { category: 'measurement', measureTitle: 'Hydrometer reading', measureValue: firstStage.density.toFixed(4), measureUnit: 't/m³ (in air)' }, at(0.09));
        const fin = ds.stages.find((x) => x.stage === 'final');
        if (fin) {
          const fv = [fin.readings.fwdP, fin.readings.fwdS, fin.readings.midP, fin.readings.midS, fin.readings.aftP, fin.readings.aftS];
          labels.forEach((l, i) => addEv('draft_mark', `Final draft – ${l} ${fv[i].toFixed(2)} m`, { category: 'draft_mark', draftLevel: Math.max(0.05, Math.min(0.95, (12.5 - fv[i]) / 8.5)), draftLabel: `${l} · ${fv[i].toFixed(2)} m` }, at(0.9 + i * 0.01)));
        }
        if (!services.some((x) => x.module === 'coal')) addEv('overview', `${vessel.name} – general view`, { category: 'overview', vesselKind: kind }, at(0.05));
      } else {
        insp.forms[s.code] = formDataFor(s, p, start, end);
        if (s.module === 'coal') {
          const sealNo = String(insp.forms[s.code]?.sealNumbers ?? 'SCI 448121');
          addEv('sampling', 'Increment sampling at loading point', { category: 'sampling', seal: undefined }, at(0.4));
          addEv('sampling', 'Gross sample – bagged and labelled', { category: 'sampling', seal: sealNo.split('–')[0].trim() }, at(0.85));
          addEv('seal', `Sample seals ${sealNo}`, { category: 'seal', seal: sealNo.split('–')[0].trim() }, at(0.88));
          addEv('overview', `${vessel.name} – loading overview`, { category: 'overview', vesselKind: kind }, at(0.1));
        } else {
          for (const req of s.requiredEvidence) {
            for (let i = 0; i < req.min; i++) {
              const spec: IllustrationSpec = { category: req.category, vesselKind: kind, cargoKind: s.code === 'PRELOAD' ? 'coils' : s.code === 'LASH' ? 'lashing' : s.code === 'STF' ? 'boxes' : 'bags', measureTitle: s.code === 'LPG' ? 'UTI gauge' : 'Sounding', measureValue: s.code === 'LPG' ? `${(rng.float(1.2, 11.5)).toFixed(3)}` : `${rng.int(80, 640)}`, measureUnit: s.code === 'LPG' ? 'm ullage' : 'cm', docTitle: s.code === 'BUNKER' ? 'Bunker Delivery Note' : 'Statement of facts', containerNo: job.containers?.[0]?.number, seal: job.containers?.[0]?.seal };
              addEv(req.category, `${categoryText(req.category)} ${i + 1}`, spec, at(0.15 + i * 0.12));
            }
          }
        }
      }
    }
    insp.findings = findingsFor(p.services, insp);
    if (t.fieldSubmitted) insp.declaration = { accepted: true, at: iso(t.fieldSubmitted - 2 * MIN), name: sv.name };
    if (t.fieldSubmitted) insp.submittedAt = iso(t.fieldSubmitted);
    // partial progress for in-progress jobs
    if (p.status === 'in_progress') {
      insp.findings = p.key === 'A15' ? 'Initial draft survey completed at Taboneo anchorage. Intermediate draft check performed after ~50% loading. Loading continuing by floating crane.' : '';
      if (p.key === 'A8') insp.forms.LPG = { operation: 'Discharge (ship → shore)', product: 'LPG mix (C3/C4)', shoreTank: 'Shore sphere T-2 (demo)', [lpgKey(1, 'openVol')]: 1824.6, [lpgKey(1, 'openTemp')]: 18.4, [lpgKey(1, 'openPress')]: 4.1, [lpgKey(2, 'openVol')]: 1810.2, [lpgKey(2, 'openTemp')]: 18.6, [lpgKey(2, 'openPress')]: 4.2 };
      if (p.key === 'A9') insp.forms.PRELOAD = { cargoType: 'Steel coils', marksVerified: true };
      if (p.key === 'A15') insp.forms.COAL = { loadingMethod: 'Floating crane – grab', loadingStart: iso(start + 1.5 * HOUR), samplingMethod: 'Manual – grab increments', increments: 48, subLots: 1, labDestination: 'Banjarmasin Coal Laboratory (demo)', weather: 'Fine', cargoAppearance: 'Black, lumpy, slightly moist' };
      if (p.key === 'A21') insp.forms.COAL = { loadingMethod: 'Shiploader – conveyor', samplingMethod: 'Mechanical – cross-belt cutter', increments: 64, subLots: 2, labDestination: 'East Kutai On-site Coal Laboratory (demo)' };
      // keep only early evidence for in-progress jobs
      const keep = p.key === 'A15' ? evList.filter((e) => e.category === 'draft_mark' || e.category === 'measurement') : evList.slice(0, p.key === 'A8' ? 2 : 1);
      evList.length = 0;
      evList.push(...keep);
    }
    for (const e of evList) put('evidence', e);
    insp.progress = p.status === 'in_progress' ? (p.key === 'A15' ? 55 : 30) : 100;
    if (p.key === 'A10') insp.progress = 80;
    put('inspections', insp);
  }

  function buildDraftSurvey(p: Plan, vessel: Vessel, start: number, end: number): DraftSurveyData {
    const ballast0 = Math.round(vessel.dwt * rng.float(0.26, 0.31));
    const fo = Math.round(vessel.dwt * rng.float(0.012, 0.016));
    const constant = rng.int(240, 380);
    const initialDed = { ballast: ballast0, freshWater: rng.int(160, 280), fuelOil: fo, dieselOil: rng.int(70, 120), lubOil: rng.int(12, 24), others: 0 };
    const density0 = Number(rng.float(1.012, 1.024).toFixed(4));
    if (p.key === 'A15') {
      // calibrated demo values (MV Borneo Pride) – final stage left for the live demo
      const initial = { stage: 'initial' as const, at: iso(start + 0.6 * HOUR), readings: { fwdP: 4.62, fwdS: 4.6, midP: 5.71, midS: 5.69, aftP: 6.83, aftS: 6.85 }, density: 1.0185, deductibles: { ballast: 16340, freshWater: 245, fuelOil: 812, dieselOil: 96, lubOil: 18, others: 0 } };
      const inter = stageFor(vessel, 'intermediate', iso(NOW - 6 * HOUR), 10_507 + 24_830, { ballast: 7120, freshWater: 230, fuelOil: 790, dieselOil: 93, lubOil: 18, others: 0 }, 1.0187, 1.1);
      return { operation: 'loading', stages: [initial, inter], blQuantity: 50_250, notes: 'Hydrostatic values: SIMULATED demo table.' };
    }
    const lightship = vessel.lightship;
    const net0 = lightship + constant;
    const initial = stageFor(vessel, 'initial', iso(start + 0.5 * HOUR), net0, initialDed, density0, Number(rng.float(1.6, 2.6).toFixed(2)));
    const cargoQty = p.tonnage ?? Math.round(vessel.dwt * rng.float(0.82, 0.9));
    const finalDed = { ballast: rng.int(120, 420), freshWater: rng.int(140, 260), fuelOil: fo - rng.int(10, 40), dieselOil: rng.int(60, 110), lubOil: rng.int(11, 23), others: 0 };
    const final = stageFor(vessel, 'final', iso(end - 0.7 * HOUR), net0 + cargoQty + rng.int(-60, 60), finalDed, Number((density0 + rng.float(-0.002, 0.002)).toFixed(4)), Number(rng.float(0.05, 0.4).toFixed(2)));
    return { operation: 'loading', stages: [initial, final], blQuantity: cargoQty, notes: 'Hydrostatic values: SIMULATED demo table.' };
  }

  function buildLab(p: Plan, job: Job, sv: User) {
    const t = p.times;
    seq.sample++;
    const isMineral = p.branchId === 'BR-BHD';
    const lb = labBranch(p.branchId);
    const bcode = branchById[lb].code;
    const labUser = labFor(p.branchId);
    const status: LabSample['status'] = p.labStatus ?? (t.labCompleted ? 'coa_issued' : 'received');
    const spec: LabSample['spec'] = isMineral ? { Ni: { min: 1.6 }, Fe: { max: 35 }, MC: { max: 35 }, SiO2: { max: 42 } } : { TM: { max: 32 }, IM: { max: 18 }, Ash: { max: 8 }, VM: {}, FC: {}, TS: { max: 0.8 }, 'GCV (adb)': {}, 'GCV (gar)': { min: 4200 } };
    // SIMLAB progress updates (webhooks) between registration and the COA – fixed offsets, no rng draws.
    const registered = t.fieldSubmitted! + 10 * MIN;
    const received = t.sampleReceived;
    const verifyAt = status === 'verification' ? A(1.5) : t.labCompleted ? t.labCompleted - 2 * HOUR : undefined;
    const steps: [LabSample['status'], number | undefined][] = [
      ['in_transit', registered],
      ['received', received],
      ['preparation', received !== undefined ? received + 1.5 * HOUR : undefined],
      ['testing', received !== undefined ? received + 4 * HOUR : undefined],
      ['verification', verifyAt],
      ['coa_issued', t.labCompleted],
    ];
    const reached = steps.slice(0, steps.findIndex(([st]) => st === status) + 1).filter((x): x is [LabSample['status'], number] => x[1] !== undefined);
    const sample: LabSample = {
      id: `SMP-${job.id}`,
      sampleNo: fmtSampleNo(bcode, 2027, seq.sample),
      jobId: job.id,
      type: isMineral ? 'mineral' : 'coal',
      description: isMineral ? 'Nickel ore (saprolite) – gross sample' : 'Steam coal – gross sample (as received)',
      lab: branchById[lb].labName ?? 'Laboratory (demo)',
      sealNo: `SCI-${bcode} ${448000 + seq.sample * 4}`,
      massKg: Math.round(rng.float(28, 46)),
      collectedAt: iso(t.fieldSubmitted! - 30 * MIN),
      collectedBy: sv.id,
      receivedAt: t.sampleReceived ? iso(t.sampleReceived) : undefined,
      status,
      spec,
      simlabRef: fmtSimlabRef(bcode, 2027, seq.sample),
      simlabRequestNo: job.simlabRequestNo,
      apiStatus: 'sent',
      events: reached.map(([st, at]) => ({ status: st, at: iso(at) })),
      updatedAt: iso(reached[reached.length - 1][1]),
    };
    if (status === 'coa_issued') {
      sample.coaNo = fmtCoaNo(bcode, 2027, seq.sample);
      sample.coaIssuedAt = iso(t.labCompleted!);
    }
    put('labSamples', sample);
    if (t.fieldSubmitted! > NOW - 7 * DAY) integ(registered, 'SIMLAB', 'outbound', 'POST /analysis-requests/{id}/samples', 'sample.registered', job.id, { idempotencyKey: sample.sampleNo, simlabRequestNo: sample.simlabRequestNo, sampleNo: sample.sampleNo, simlabRef: sample.simlabRef, seal: sample.sealNo, laboratory: sample.lab });
    log(registered, sv, 'DEV', 'Sample registered in SIMLAB by API (simulated)', 'labSample', sample.id, job.id, `${sample.sampleNo} · seal ${sample.sealNo}`);
    for (const ev of sample.events.slice(1)) {
      if (ev.status === 'coa_issued') continue;
      log(Date.parse(ev.at), SIMLAB, 'INTEGRATION', `SIMLAB progress: ${LAB_STATUS_LABEL[ev.status]}`, 'labSample', sample.id, job.id, sample.sampleNo);
      if (Date.parse(ev.at) > NOW - 7 * DAY) integ(Date.parse(ev.at), 'SIMLAB', 'inbound', 'POST /webhooks/simlab', LAB_EVENT[ev.status], job.id, { simlabRequestNo: sample.simlabRequestNo, sampleNo: sample.sampleNo, status: ev.status });
    }
    // Results reach Marine One only with the COA. The draw happens for every status that used to hold results
    // so the random sequence – and every record generated after this one – stays the same.
    if (status === 'verification' || status === 'coa_issued') {
      const values: Record<string, number> = isMineral
        ? { Ni: +rng.float(1.62, 1.95).toFixed(2), Fe: +rng.float(14, 24).toFixed(2), MC: +rng.float(28, 34).toFixed(2), SiO2: +rng.float(32, 40).toFixed(2), MgO: +rng.float(18, 26).toFixed(2) }
        : coalValues();
      if (status === 'coa_issued') {
        const analyst = labUser;
        const verifier = labUser.id === 'u-lab-02' ? userById['u-lab-01'] : userById['u-lab-02'];
        const res: LabResult = { id: `RES-${job.id}`, sampleId: sample.id, jobId: job.id, values, receivedAt: iso(t.labCompleted!), analyst: analyst.name, verifiedBy: verifier.name };
        put('labResults', res);
      }
    }
    if (status === 'coa_issued') {
      log(t.labCompleted!, SIMLAB, 'INTEGRATION', 'Certificate of Analysis received from SIMLAB', 'labSample', sample.id, job.id, sample.coaNo);
      const coa: Report = { id: `RPT-${job.id}-COA`, reportNo: sample.coaNo!, jobId: job.id, type: 'coa', title: 'Certificate of Analysis (issued by SIMLAB)', createdAt: iso(t.labCompleted!), createdBy: SIMLAB.id, approved: !!t.certified, approvedAt: t.certified ? iso(t.certified) : undefined, approvedBy: t.certified ? qaFor(p.branchId).id : undefined, visibleToCustomer: !!t.certified };
      put('reports', coa);
      job.reportIds.push(coa.id);
      if (t.labCompleted! > NOW - 7 * DAY) integ(t.labCompleted!, 'SIMLAB', 'inbound', 'POST /webhooks/simlab', 'coa.issued', job.id, { simlabRequestNo: sample.simlabRequestNo, sampleNo: sample.sampleNo, coaNo: sample.coaNo, coaPdf: `GET /coa/${sample.coaNo}/pdf` });
    }
  }

  function coalValues() {
    const TM = +rng.float(26, 31.5).toFixed(2);
    const IM = +rng.float(12, 16.5).toFixed(2);
    const Ash = +rng.float(3.2, 7.4).toFixed(2);
    const VM = +rng.float(39, 43).toFixed(2);
    const FC = +(100 - IM - Ash - VM).toFixed(2);
    const TS = +rng.float(0.12, 0.62).toFixed(2);
    const gadb = Math.round(rng.float(5500, 6050));
    const ggar = Math.round((gadb * (100 - TM)) / (100 - IM));
    return { TM, IM, Ash, VM, FC, TS, 'GCV (adb)': gadb, 'GCV (gar)': ggar };
  }

  function buildInvoice(p: Plan, job: Job, customer: Customer) {
    const t = p.times;
    seq.invoice++;
    const issued = t.invoiced!;
    const due = issued + customer.paymentTermsDays * DAY;
    const parts = wibParts(issued);
    const inv: Invoice = {
      id: `INV-${job.id}`,
      invoiceNo: fmtInvoiceNo(parts.year, parts.month + 1, seq.invoice),
      jobId: job.id,
      customerId: customer.id,
      issuedAt: iso(issued),
      dueAt: iso(due),
      lines: job.pricing.lines.map((l) => ({ ...l })),
      subtotal: job.pricing.subtotal,
      taxRate: job.pricing.taxRate,
      tax: job.pricing.tax,
      total: job.pricing.total,
      status: 'issued',
      paidAmount: 0,
      vaNumber: fmtVaNumber(customer.id, seq.invoice),
      erpRef: fmtErpRef(2027, seq.invoice),
      eFakturNo: fmtEFaktur(2027, seq.invoice),
      remindersSent: 0,
    };
    const pastDue = due < NOW;
    const paid = pastDue ? rng.chance(0.86) : rng.chance(0.38);
    // Drawn unconditionally: whether they are used depends on the seeding time, and a conditional draw would shift the stream.
    const payFraction = rng.next();
    const reminders = rng.int(1, 2);
    if (paid) {
      const latestPay = Math.min(NOW - 2 * HOUR, due + 12 * DAY);
      const earliest = issued + 2 * DAY;
      if (latestPay > earliest) {
        const paidAt = earliest + payFraction * (latestPay - earliest);
        inv.status = 'paid';
        inv.paidAmount = inv.total;
        inv.paidAt = iso(paidAt);
        const pay: Payment = { id: `PAY-${job.id}`, invoiceId: inv.id, jobId: job.id, amount: inv.total, paidAt: iso(paidAt), method: 'Virtual Account', reference: `VA-TRX-${String(seq.invoice * 7919).padStart(8, '0')}`, recordedBy: 'u-fin-01' };
        put('payments', pay);
        log(paidAt, userById['u-fin-01'], 'CC', 'Payment received (virtual account)', 'payment', pay.id, job.id, `${inv.invoiceNo} · ${inv.total.toLocaleString('en-US')} IDR`);
        if (paidAt > NOW - 7 * DAY) integ(paidAt, 'ERP', 'inbound', 'POST /webhooks/payments', 'payment.settled', job.id, { invoiceNo: inv.invoiceNo, amount: inv.total });
      }
    }
    if (inv.status === 'issued' && pastDue) {
      inv.status = 'overdue';
      inv.remindersSent = reminders;
    }
    put('invoices', inv);
    job.invoiceId = inv.id;
    log(issued, issued - t.closed! < 30 * MIN ? 'integration' : userById['u-fin-01'], 'CC', issued - t.closed! < 30 * MIN ? 'Invoice generated automatically (ERP)' : 'Invoice issued manually', 'invoice', inv.id, job.id, `${inv.invoiceNo} · ${inv.total.toLocaleString('en-US')} IDR`);
    if (issued > NOW - 7 * DAY) integ(issued, 'ERP', 'outbound', 'POST /ar/invoices', 'invoice.created', job.id, { invoiceNo: inv.invoiceNo, erpRef: inv.erpRef, total: inv.total, va: inv.vaNumber });
  }

  /* ---------------- Featured job MO-2027-000128 ---------------- */

  let featuredId = fmtJobId(2027, 128);
  if (mode === 'presubmitted') {
    seq.job = 128;
    const created = NOW - 25 * MIN;
    const customer = custById['CUS-NSL'];
    const kevin = userById['u-cus-nsl'];
    const pricing = quote({ serviceCodes: ['CTR'], boxCount: 1, tariffs, services: SERVICES, customer, quotedAt: iso(created) });
    const { warnings: _w2, ...pq } = pricing;
    void _w2;
    const vessel = vesselById['v-nstar'];
    const job: Job = {
      id: featuredId,
      status: 'new',
      source: 'sim_portal',
      customerId: 'CUS-NSL',
      branchId: 'BR-JKT',
      locationId: 'loc-priok-ct',
      serviceCodes: ['CTR'],
      vesselId: 'v-nstar',
      cargo: { description: 'General cargo – consumer goods (FCL)', type: 'Containerised', quantity: 1, unit: 'box' },
      containers: [{ number: 'DEMU 123456-7', size: '20', type: 'Dry (GP)', seal: 'NSL 0098812' }],
      boxCount: 1,
      eta: vessel.eta,
      etd: vessel.etd,
      scheduledStart: iso(NOW + 2 * HOUR),
      instructions: 'Container discharged from MV Nusantara Star shows a dent on the left side wall. Please perform condition/damage survey and issue EIR before delivery to consignee.',
      customerRef: 'NSL/CLM/2027/1213',
      attachments: [{ id: `ATT-${featuredId}-1`, name: 'Discharge_list_MV_Nusantara_Star.txt', sizeKb: 3, type: 'text/plain', uploadedAt: iso(created), uploadedBy: kevin.id, dataUrl: `data:text/plain;charset=utf-8,${encodeURIComponent('Simulated discharge list (demo)\nVessel: MV Nusantara Star\nContainer: DEMU 123456-7 (20ft GP)\nRemark: dent reported on left side wall at discharge.')}` }],
      pricing: pq,
      priority: 'normal',
      anchorage: false,
      labRequired: false,
      reportIds: [],
      revisionCount: 0,
      qaComments: [],
      createdBy: kevin.id,
      createdAt: iso(created),
      submittedAt: iso(created),
      demoTag: 'featured_container',
      updatedAt: iso(created),
    };
    put('jobs', job);
    log(created, kevin, 'SIM', 'Order submitted via SIM portal', 'job', featuredId, featuredId, 'Container Survey · MV Nusantara Star · Tanjung Priok – Container Terminal 3');
    notify(created, { title: `New order ${featuredId}`, body: 'Nusantara Shipping Logistics (Demo) requested a Container Condition / Damage Survey at Tanjung Priok.', level: 'info', roles: ['ops'], jobId: featuredId, link: `/cc/orders/${featuredId}` });
  } else {
    seq.job = 127;
    featuredId = fmtJobId(2027, 128);
  }

  /* ---------------- Complaints ---------------- */

  const closedJobsOf = (cid: string) => Object.values(db.jobs).filter((j) => j.customerId === cid && j.status === 'closed').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const complaintSpecs: { cid: string; cat: ComplaintCategory; subject: string; desc: string; prio: Complaint['priority']; status: Complaint['status']; ageH: number; jobPick?: number; jobKey?: string; responded?: number; resolvedAfterH?: number; escalated?: boolean; resolution?: string }[] = [
    { cid: 'CUS-NSL', cat: 'Payment & billing', subject: 'Invoice amount differs from contract rate', desc: 'Invoice applies list price; our framework agreement gives the key-account rate. Please re-issue.', prio: 'Medium', status: 'resolved', ageH: 21 * 24, jobPick: 3, responded: 2.5, resolvedAfterH: 30, resolution: 'Credit note issued and invoice re-issued at contract rate. Customer master corrected.' },
    { cid: 'CUS-NSL', cat: 'Work process & quality', subject: 'Request for clearer damage photos on EIR', desc: 'Photos on the EIR for container NSLU are too dark to support our claim with the shipping line. Can the surveyor add close-ups with scale?', prio: 'High', status: 'in_progress', ageH: 7, jobKey: 'A10', responded: 1.2 },
    { cid: 'CUS-BBE', cat: 'Work process & quality', subject: 'Draft survey vs B/L difference 0.6%', desc: 'Final draft survey quantity differs 0.6% from shore scale. Request recheck of deductibles (ballast soundings).', prio: 'High', status: 'resolved', ageH: 12 * 24, jobPick: 1, responded: 1.5, resolvedAfterH: 20, resolution: 'Re-sounding with ship staff; revised calculation issued, difference 0.18%.' },
    { cid: 'CUS-MCR', cat: 'After-sales service', subject: 'LS document needed before vessel departure', desc: 'MV Mahakam Spirit is ready to sail; we still wait for the LS. Please expedite.', prio: 'High', status: 'open', ageH: 5.5, jobKey: 'A5', escalated: true },
    { cid: 'CUS-JCL', cat: 'Quotation & order', subject: 'Quotation for 200+ boxes per month', desc: 'Please send a tiered quotation for monthly volume of 200–260 boxes at Tanjung Perak.', prio: 'Low', status: 'closed', ageH: 26 * 24, responded: 6, resolvedAfterH: 40, resolution: 'Tiered quotation sent (201+ boxes tier).' },
    { cid: 'CUS-SPN', cat: 'Work process & quality', subject: 'Ship–shore difference above 0.3%', desc: 'Discharge at Balikpapan shows ship–shore difference 0.42%. Please review temperature corrections.', prio: 'Medium', status: 'resolved', ageH: 18 * 24, jobPick: 0, responded: 3, resolvedAfterH: 44, resolution: 'Joint review with terminal; shore figure corrected.' },
    { cid: 'CUS-CFF', cat: 'Payment & billing', subject: 'VA number not recognised by our bank', desc: 'Our treasury could not pay to the virtual account on the invoice.', prio: 'Medium', status: 'open', ageH: 9.5, jobPick: 0 },
    { cid: 'CUS-SBS', cat: 'After-sales service', subject: 'Report format for bunker survey', desc: 'Please include the BDN comparison table in the bunker report.', prio: 'Low', status: 'closed', ageH: 33 * 24, jobPick: 0, responded: 10, resolvedAfterH: 72, resolution: 'Report template updated (BDN comparison added).' },
    { cid: 'CUS-MNS', cat: 'Work process & quality', subject: 'Moisture content result disputed', desc: 'MC result 34.1% higher than our pre-shipment analysis. Request umpire sample.', prio: 'High', status: 'in_progress', ageH: 30, jobPick: 0, responded: 2 },
    { cid: 'CUS-BMU', cat: 'Other', subject: 'Access for claims team to survey photos', desc: 'Could our claims officer get read access to photos of the pre-loading survey?', prio: 'Low', status: 'resolved', ageH: 9 * 24, jobPick: 0, responded: 5, resolvedAfterH: 26, resolution: 'Portal access enabled for claims officer.' },
    { cid: 'CUS-JCL', cat: 'Work process & quality', subject: 'Surveyor arrived late at Terminal', desc: 'Surveyor arrived 1.5 h after the agreed time for stuffing supervision.', prio: 'Medium', status: 'resolved', ageH: 40 * 24, jobPick: 4, responded: 4, resolvedAfterH: 50, resolution: 'Dispatch board with SLA countdown introduced (Marine One Dispatch).' },
    { cid: 'CUS-ACL', cat: 'After-sales service', subject: 'Off-hire report needed in charter party format', desc: 'Please align the report headings to our charter party clause.', prio: 'Low', status: 'open', ageH: 3, jobKey: 'A2' },
  ];
  for (const c of complaintSpecs) {
    seq.complaint++;
    const created = NOW - c.ageH * HOUR;
    const custUser = users.find((u) => u.customerId === c.cid)!;
    const cust = custById[c.cid];
    const pic = userById[cust.technicalPicId];
    const jobId = c.jobKey ? jobIdByKey[c.jobKey] : c.jobPick !== undefined ? closedJobsOf(c.cid)[c.jobPick]?.id : undefined;
    const sla = c.prio === 'High' ? [4, 24] : c.prio === 'Medium' ? [8, 72] : [24, 120];
    const cmp: Complaint = {
      id: `CMP-${seq.complaint}`,
      ticketNo: fmtComplaintNo(2027, 40 + seq.complaint),
      customerId: c.cid,
      jobId,
      category: c.cat,
      subject: c.subject,
      description: c.desc,
      priority: c.prio,
      status: c.status,
      technicalPicId: pic.id,
      createdAt: iso(created),
      createdBy: custUser.id,
      firstResponseAt: c.responded ? iso(created + c.responded * HOUR) : undefined,
      resolvedAt: c.resolvedAfterH ? iso(created + c.resolvedAfterH * HOUR) : undefined,
      slaResponseHours: sla[0],
      slaResolutionHours: sla[1],
      responseDueAt: iso(created + sla[0] * HOUR),
      resolutionDueAt: iso(created + sla[1] * HOUR),
      escalated: !!c.escalated,
      escalatedAt: c.escalated ? iso(created + sla[0] * HOUR) : undefined,
      attachments: [],
      messages: [{ id: `MSG-${seq.complaint}-1`, authorId: custUser.id, authorName: custUser.name, side: 'customer', text: c.desc, at: iso(created) }],
      resolution: c.resolution,
    };
    if (c.responded) cmp.messages.push({ id: `MSG-${seq.complaint}-2`, authorId: pic.id, authorName: pic.name, side: 'sucofindo', text: `Thank you, we have received your ticket and assigned it to ${pic.name} (technical PIC). We will update you shortly.`, at: iso(created + c.responded * HOUR) });
    if (c.escalated) cmp.messages.push({ id: `MSG-${seq.complaint}-e`, authorId: 'system', authorName: 'Marine One', side: 'system', text: `Response SLA (${sla[0]} h) breached – escalated to branch head.`, at: iso(created + sla[0] * HOUR) });
    if (c.resolvedAfterH) cmp.messages.push({ id: `MSG-${seq.complaint}-3`, authorId: 'system', authorName: 'Marine One', side: 'system', text: 'Marked as resolved by SUCOFINDO', at: iso(created + c.resolvedAfterH * HOUR) });
    put('complaints', cmp);
    log(created, custUser, 'SIM', 'Complaint ticket created', 'complaint', cmp.id, jobId, `${cmp.ticketNo} · ${c.cat}`);
  }

  /* ---------------- Vessel history imported from I-Marine (legacy) ---------------- */

  const legacy: [string, number, number, number, string][] = [
    ['v-bpride', 168, 298, 50120, 'Taboneo Anchorage'],
    ['v-bpride', 131, 312, 49870, 'Taboneo Anchorage'],
    ['v-bpride', 97, 305, 50460, 'Taboneo Anchorage'],
    ['v-sebuku', 120, 344, 51200, 'Taboneo Anchorage'],
    ['v-barito', 150, 262, 47800, 'Taboneo Anchorage'],
    ['v-mspirit', 110, 402, 70100, 'Sangatta – Coal Loading Terminal'],
  ];
  legacy.forEach(([vid, daysAgo, constant, qty, port], i) => {
    put('vesselRecords', { id: `VR-LEG-${i + 1}`, vesselId: vid, date: iso(NOW - daysAgo * DAY), port, kind: 'draft_survey', operation: 'loading', cargo: 'Steam coal in bulk', cargoQty: qty, constant, holdCleanliness: i % 4 === 3 ? 'Failed' : 'Passed', findings: `Imported from I-Marine (legacy record). ${i % 4 === 3 ? 'Hold No.3 re-swept before loading. ' : ''}Constant within normal range.`, surveyorName: i % 2 ? 'Taufik Rahman' : 'Agus Prasetyo', reportNo: `IMRN/BJM/${2027}/${String(300 + i * 17).padStart(4, '0')}` } satisfies VesselRecord);
  });

  /* ---------------- Notifications & integrations for recent activity ---------------- */

  const J = (k: string) => jobIdByKey[k];
  notify(A(2.5), { title: `New order ${J('A16')}`, body: 'Cakrawala Freight Forwarding (Demo) – Stuffing supervision, 40 boxes at Cakung depot.', level: 'info', roles: ['ops'], jobId: J('A16'), link: `/cc/orders/${J('A16')}` });
  notify(A(0.3), { title: `Dispatch SLA breached – ${J('A14')}`, body: 'Lashing survey at Tanjung Perak confirmed 2 h 40 m ago without surveyor assignment.', level: 'critical', roles: ['ops'], jobId: J('A14'), link: '/cc/dispatch' });
  notify(A(0.2), { title: `Dispatch SLA: < 1 h left – ${J('A13')}`, body: 'Draft survey MV Morowali Ore (Bahodopi anchorage), urgent.', level: 'warning', roles: ['ops'], jobId: J('A13'), link: '/cc/dispatch' });
  notify(A(1.4), { title: `Field report ready for QA – ${J('A3')}`, body: 'Budi Santoso submitted container survey (12 boxes) for MV Nusantara Star.', level: 'info', roles: ['qaqc'], jobId: J('A3'), link: `/cc/qa/${J('A3')}` });
  notify(A(2.6), { title: `Field report ready for QA – ${J('A4')}`, body: 'Imported legacy upload – check evidence completeness.', level: 'warning', roles: ['qaqc'], jobId: J('A4'), link: `/cc/qa/${J('A4')}` });
  notify(A(3.5), { title: `COA received – ${J('A5')}`, body: 'COA issued by SIMLAB. Coal + draft survey ready for QA/QC and LS.', level: 'success', roles: ['qaqc', 'ops'], jobId: J('A5'), link: `/cc/qa/${J('A5')}` });
  notify(A(1.5), { title: 'SIMLAB: results in verification', body: `Nickel ore sample for ${J('A7')} – verification is in progress in SIMLAB.`, level: 'info', roles: ['lab'], jobId: J('A7'), link: '/cc/lab' });
  notify(A(20), { title: 'SIMLAB: sample received', body: `Coal sample for ${J('A6')} received at Banjarmasin Coal Laboratory (demo).`, level: 'info', roles: ['lab'], jobId: J('A6'), link: '/cc/lab' }, true);
  notify(A(3.4), { title: `Revision requested – ${J('A10')}`, body: 'QA/QC: retake left side wall damage photo with scale; confirm seal number.', level: 'warning', userIds: ['u-sv-rizky'], jobId: J('A10'), link: `/dev/jobs/${J('A10')}` });
  notify(A(1.4), { title: `Submitted to QA/QC – ${J('A3')}`, body: 'Your report is waiting for technical review.', level: 'info', userIds: ['u-sv-budi'], jobId: J('A3'), link: `/dev/jobs/${J('A3')}` }, true);
  notify(A(6), { title: 'Intermediate draft completed – LHV team notified', body: `${J('A15')} · MV Borneo Pride ≈ 24,800 MT loaded.`, level: 'info', userIds: ['u-sv-agus'], roles: ['ops'], jobId: J('A15'), link: `/dev/jobs/${J('A15')}` });
  notify(A(4.2), { title: `Inspection in progress – ${J('A3')}`, body: 'Surveyor Budi Santoso started the container survey on MV Nusantara Star.', level: 'info', customerId: 'CUS-NSL', jobId: J('A3'), link: `/sim/jobs/${J('A3')}` }, true);
  notify(A(3.4), { title: `Additional evidence requested – ${J('A10')}`, body: 'Our QA/QC team asked the surveyor for clearer photos. Your certificate will follow after re-check.', level: 'info', customerId: 'CUS-NSL', jobId: J('A10'), link: `/sim/jobs/${J('A10')}` });
  const overdue = Object.values(db.invoices).filter((i) => i.status === 'overdue');
  if (overdue.length) notify(A(5), { title: `${overdue.length} invoices overdue`, body: `Oldest: ${overdue[0].invoiceNo}. Reminders scheduled.`, level: 'warning', roles: ['finance'], link: '/cc/billing' });
  notify(A(8), { title: 'Daily operations digest', body: 'Open the Executive Dashboard for today’s KPIs (simulated operational data).', level: 'info', roles: ['executive'], link: '/cc/dashboard' }, true);

  // AIS feed heartbeat messages
  for (let h = 0; h < 24; h += 2) integ(A(h) - 5 * MIN, 'AIS Feed', 'inbound', 'GET /positions?area=ID', 'positions.batch', undefined, { vessels: vessels.length, source: 'simulated AIS' });
  integ(A(30), 'ERP', 'outbound', 'POST /ar/invoices', 'invoice.created', undefined, { error: 'Timeout 30s – retried' }, 'retried');

  /* ---------------- Device heartbeats & SOS history ---------------- */

  for (const s of surveyors) {
    if (s.availability !== 'on_duty') continue;
    const hb: DeviceHeartbeat = { id: s.id, surveyorId: s.id, at: iso(NOW - (s.id === 'u-sv-made' ? 3 * HOUR : rng.int(0, 5) * MIN)), online: s.id !== 'u-sv-made', pending: s.id === 'u-sv-made' ? 4 : 0, lastSyncAt: iso(NOW - (s.id === 'u-sv-made' ? 3 * HOUR : rng.int(1, 12) * MIN)), appVersion: 'DEV 2.0.0-demo', battery: rng.int(38, 96) };
    put('heartbeats', hb);
  }
  const drill: SosAlert = { id: 'SOS-DRILL-1', at: iso(NOW - 9 * DAY), surveyorId: 'u-sv-taufik', lat: -3.982, lng: 114.561, gpsSource: 'device', incidentType: 'Drill / test', description: 'Scheduled SOS drill during launch-boat transfer exercise (no real emergency).', emergencyContact: 'Coordinator Yusuf Hidayat', status: 'resolved', acknowledgedBy: 'u-ops-03', acknowledgedAt: iso(NOW - 9 * DAY + 3 * MIN), resolvedAt: iso(NOW - 9 * DAY + 25 * MIN), deliveredVia: 'live' };
  put('sosAlerts', drill);

  const meta: DbMeta = {
    id: 'meta',
    schemaVersion: SCHEMA_VERSION,
    seededAt: iso(NOW),
    realSeededAt: realNow,
    clockOffsetMs: offset,
    seq,
    demoMode: mode,
    trackedJobId: featuredId,
    draftDemoJobId: J('A15'),
    integrationOutage: [],
  };
  return { ...db, meta };
}

/* ---------------- helpers ---------------- */

/**
 * Marker position for a seeded damage, kept clear of the component's name label on the diagram, with the
 * location wording derived from the same coordinates (as when a surveyor taps the diagram in the field).
 */
function damageSpot(c: DamageRecord['component'], u: number, v: number): Pick<DamageRecord, 'x' | 'y' | 'locationLabel'> {
  const [x0, x1] = c === 'understructure' ? [0.55, 0.9] : c === 'roof' || c === 'floor' ? [0.25, 0.85] : [0.15, 0.85];
  const [y0, y1] = c === 'left' || c === 'right' || c === 'front' || c === 'doors' ? [0.4, 0.85] : [0.2, 0.8];
  const x = x0 + (x1 - x0) * u;
  const y = y0 + (y1 - y0) * v;
  return { x, y, locationLabel: describeLocation(c, x, y, Math.min(3, Math.floor(x * 4))) };
}

function componentLabel(c: DamageRecord['component']) {
  return { front: 'Front wall', left: 'Left side wall', right: 'Right side wall', roof: 'Roof', floor: 'Floor', doors: 'Doors', corner_posts: 'Corner posts', understructure: 'Understructure' }[c];
}

function categoryText(c: EvidenceCategory) {
  return { overview: 'Overview', damage: 'Damage', container_no: 'Container number', seal: 'Seal', draft_mark: 'Draft mark', sampling: 'Sampling', safety: 'Safety', document: 'Document', equipment: 'Equipment', measurement: 'Measurement', cargo: 'Cargo', other: 'Other' }[c];
}

export function containerNumber(owner: string, serial: number) {
  const s = `${owner}${String(serial).padStart(6, '0')}`;
  const vals: Record<string, number> = {};
  let v = 10;
  for (let i = 0; i < 26; i++) {
    if (v % 11 === 0) v++;
    vals[String.fromCharCode(65 + i)] = v;
    v++;
  }
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = s[i];
    sum += (/\d/.test(ch) ? Number(ch) : vals[ch]) * 2 ** i;
  }
  const cd = (sum % 11) % 10;
  return `${s.slice(0, 4)} ${s.slice(4)}-${cd}`;
}

function cargoFor(services: ServiceCode[], boxes?: number, tonnage?: number, branchId?: string): Job['cargo'] {
  const c = services[0];
  if (c === 'CTR' || c === 'STF') return { description: c === 'STF' ? 'Export cargo – garments / consumer goods' : 'Containerised general cargo', type: 'Containerised', quantity: boxes, unit: 'box' };
  if (c === 'COAL' || c === 'DRAFT' || c === 'HOLD') return branchId === 'BR-BHD' ? { description: 'Nickel ore (saprolite) in bulk', type: 'Mineral ore', quantity: tonnage, unit: 'MT' } : { description: 'Steam coal in bulk', type: 'Coal', quantity: tonnage, unit: 'MT' };
  if (c === 'LPG') return { description: 'LPG mix (propane/butane)', type: 'Liquefied gas', quantity: Math.round(1800 + (tonnage ?? 0)), unit: 'MT' };
  if (c === 'BUNKER') return { description: 'Marine fuel (HSD / MFO)', type: 'Bunker fuel', quantity: 350, unit: 'MT' };
  if (c === 'TANK') return { description: 'Tank cleanliness before CPO loading', type: 'Liquid bulk', unit: 'tanks', quantity: 6 };
  if (c === 'PRELOAD') return { description: 'Steel coils / project cargo', type: 'Breakbulk', quantity: 420, unit: 'units' };
  if (c === 'LASH') return { description: 'Steel structures – deck cargo', type: 'Breakbulk', quantity: 36, unit: 'units' };
  if (c === 'HIRE') return { description: 'Vessel delivery / redelivery condition', type: 'Vessel', unit: 'vessel', quantity: 1 };
  return { description: 'General cargo', type: 'General' };
}

function instructionFor(services: ServiceCode[]) {
  const c = services.join('+');
  if (c === 'CTR') return 'Condition survey of discharged containers; issue Digital EIR with damage photos.';
  if (c === 'STF') return 'Supervise stuffing, check container suitability, record seal numbers and cargo count.';
  if (c === 'COAL+DRAFT') return 'Initial and final draft survey with loading supervision and sampling; COA from SIMLAB.';
  if (c === 'COAL') return 'Loading supervision and increment sampling; dispatch sealed samples to laboratory.';
  if (c === 'DRAFT') return 'Initial and final draft survey; compare with B/L figure.';
  if (c === 'LPG') return 'Custody transfer measurement, ship and shore figures, ship–shore difference report.';
  if (c === 'BUNKER') return 'Opening/closing soundings and delivered quantity vs BDN.';
  if (c === 'PRELOAD') return 'Pre-loading condition survey of steel cargo with rust grading.';
  if (c === 'LASH') return 'Verify lashing arrangement against Cargo Securing Manual before sailing.';
  if (c === 'HIRE') return 'On/off-hire condition survey incl. bunker ROB.';
  return 'Perform survey per SOP and record findings.';
}

function resultFor(services: ServiceCode[]) {
  const c = services[0];
  if (c === 'CTR') return 'Condition recorded on Digital EIR';
  if (c === 'COAL') return 'Quality per COA; quantity per draft survey';
  if (c === 'DRAFT') return 'Cargo quantity by draft survey';
  if (c === 'LPG') return 'Quantity certified; ship–shore difference within tolerance';
  return 'Satisfactory with remarks';
}

function findingsFor(services: ServiceCode[], insp: Inspection) {
  const c = services[0];
  if (c === 'CTR') {
    const n = insp.eir?.damages.length ?? 0;
    return n === 0 ? 'Container inspected externally and internally. No damage found. Container sound and cargo-worthy.' : `${n} damage(s) recorded on the Digital EIR (${insp.eir!.damages.map((d) => `${d.type.toLowerCase()} – ${d.locationLabel.toLowerCase()}`).join('; ')}). Photos attached per damage.`;
  }
  if (c === 'COAL' && services.includes('DRAFT')) return 'Loading supervised; increment sampling completed per sub-lot. Initial and final draft surveys performed; quantity by draft survey. Samples sealed and dispatched to laboratory.';
  if (c === 'COAL') return 'Loading supervised; increment sampling completed per sub-lot. Samples sealed and dispatched to laboratory under chain of custody.';
  if (c === 'DRAFT') return 'Initial and final draft surveys performed in calm conditions. Density by hydrometer at three depths. Quantity by draft survey reported.';
  if (c === 'LPG') return 'Opening and closing gauging performed jointly with ship staff and terminal. Calculated quantity within tolerance of shore figure.';
  if (c === 'BUNKER') return 'Opening and closing soundings taken jointly with chief engineer. Delivered quantity compared with BDN.';
  if (c === 'PRELOAD') return 'Steel cargo inspected before loading. Rust grade B on outer coils; packing intact. Remarks for mate’s receipt issued.';
  if (c === 'LASH') return 'Lashing arrangement checked against Cargo Securing Manual. Two turnbuckles re-tensioned. Fit to sail.';
  if (c === 'HIRE') return 'Vessel condition and bunker ROB recorded jointly with master. Minor paint damage on hatch coaming No.2.';
  return 'Scope completed. Observations recorded with photos.';
}

function formDataFor(s: Service, p: Plan, start: number, end: number): Record<string, string | number | boolean> {
  const schema = FORM_SCHEMAS[s.module] ?? [];
  const out: Record<string, string | number | boolean> = {};
  let k = 0;
  for (const f of schema) {
    k++;
    if (f.type === 'select') out[f.key] = f.options![0];
    else if (f.type === 'checkbox') out[f.key] = true;
    else if (f.type === 'number') out[f.key] = Math.round(((f.min ?? 0) + 10 + ((p.createdAt / 1000 + k * 37) % 90)) * 10) / 10;
    else if (f.type === 'datetime') out[f.key] = new Date(f.key.toLowerCase().includes('end') ? end - HOUR : start + HOUR).toISOString();
    else if (f.type === 'textarea') out[f.key] = 'Observations recorded per SOP.';
    else out[f.key] = f.key === 'containerNo' ? 'CKWU 412093-6' : f.key === 'sealNo' ? 'SL 448812' : f.key === 'sealNumbers' ? 'SCI-BJM 448121–448124' : f.key === 'bdnNumber' ? 'BDN/BPN/27/1182' : f.key === 'cargoDescription' ? 'Garments in cartons' : f.key === 'cargoSecured' ? 'Steel structures on deck' : 'Recorded';
  }
  if (s.module === 'coal') {
    out.tonnageLoaded = p.tonnage ?? 50000;
    out.increments = 96;
    out.subLots = 3;
    out.sampleMassKg = 38;
  }
  if (s.module === 'lpg') {
    out.density15 = 0.5382;
    LPG_TANKS.forEach((_, i) => {
      out[lpgKey(i + 1, 'openVol')] = 1820 - i * 14.5;
      out[lpgKey(i + 1, 'closeVol')] = 96 + i * 3.2;
      out[lpgKey(i + 1, 'openTemp')] = 18.5 + i * 0.2;
      out[lpgKey(i + 1, 'closeTemp')] = 19.1 + i * 0.2;
      out[lpgKey(i + 1, 'openPress')] = 4.2;
      out[lpgKey(i + 1, 'closePress')] = 3.6;
    });
    out.shoreFigure = 2770;
  }
  if (s.module === 'bunker') {
    out.bdnQuantity = 312;
    out.openingVolume = 182.4;
    out.closingVolume = 552.9;
    out.temperature = 31.5;
    out.density15 = 0.8562;
  }
  if (s.module === 'hire') {
    out.foRob = 412.5;
    out.doRob = 68.2;
    out.fwRob = 140;
    out.deficiencies = 1;
  }
  return out;
}

function fakeHash(seed: string) {
  let h1 = 0x811c9dc5;
  let out = '';
  for (let r = 0; r < 8; r++) {
    for (let i = 0; i < seed.length; i++) {
      h1 ^= seed.charCodeAt(i) + r;
      h1 = Math.imul(h1, 16777619) >>> 0;
    }
    out += h1.toString(16).padStart(8, '0');
  }
  return out;
}

export function verificationCode(jobId: string, n: number) {
  const base = fakeHash(`${jobId}:${n}`).toUpperCase();
  return `${base.slice(0, 4)}-${base.slice(4, 8)}-${base.slice(8, 12)}`;
}
