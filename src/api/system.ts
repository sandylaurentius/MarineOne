/**
 * System services: notifications, admin settings, simulated AIS feed and the
 * background monitors (dispatch SLA, complaint SLA, overdue invoices,
 * integration retries). Background jobs run in a single elected tab.
 */
import type { IntegrationSystem, Notification, Tariff, User, Vessel } from '@/data/types';
import { commit, getDB, type Tx } from '@/store/db';
import { HOUR, MIN, nowIso, nowMs } from '@/lib/clock';
import { fmtErpOrderNo, fmtErpRef, fmtSimlabRequestNo, uid } from '@/lib/ids';
import { assert, integrate, logAct, notifyTx, PENDING_ERP_SYNC, PENDING_SIMLAB_SYNC, SYSTEM_ACTOR, type Actor, requirePerm } from './core';
import { labBranchId } from './lab';
import { markOverdueTx } from './billing';
import { escalateComplaintsTx } from './complaints';
import { DISPATCH_SLA_MIN } from './jobs';
import { haversineM } from './validation';

/* ---------------- notifications ---------------- */

export function notificationsFor(all: Record<string, Notification>, user: User | undefined): Notification[] {
  if (!user) return [];
  return Object.values(all)
    .filter((n) => {
      if (n.userIds?.includes(user.id)) return true;
      if (user.role === 'customer') return !!n.customerId && n.customerId === user.customerId;
      return !!n.roles?.includes(user.role);
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}
export const isRead = (n: Notification, userId: string) => n.readBy.includes(userId) || n.readBy.includes('*');

export function markNotificationsRead(userId: string, ids: string[]) {
  return commit((tx) => {
    for (const id of ids) {
      const n = tx.get('notifications', id);
      if (n && !isRead(n, userId)) tx.patch('notifications', id, { readBy: [...n.readBy, userId] });
    }
  });
}

/* ---------------- admin ---------------- */

export function updateTariff(actor: Actor, tariff: Tariff) {
  requirePerm(actor, 'orders');
  return commit((tx) => {
    assert(tariff.tiers.length > 0, 'At least one tier is required');
    for (const t of tariff.tiers) assert(Number.isFinite(t.price) && t.price > 0, 'Tier prices must be positive');
    tx.put('tariffs', { ...tariff, effectiveFrom: nowIso() });
    logAct(tx, actor, 'Tariff updated (applies to new quotations)', 'tariff', tariff.id, undefined, tariff.tiers.map((t) => `${t.min}${t.max ? '–' + t.max : '+'}: ${t.price}`).join(' | '));
  });
}

export function setIntegrationOutage(actor: Actor, system: IntegrationSystem, down: boolean) {
  return commit((tx) => {
    const cur = tx.meta.integrationOutage;
    tx.setMeta({ integrationOutage: down ? [...new Set([...cur, system])] : cur.filter((s) => s !== system) });
    logAct(tx, actor, down ? `Simulated outage started: ${system}` : `Simulated outage ended: ${system}`, 'integration', system);
    if (!down) retryQueuedTx(tx, system);
  });
}

function retryQueuedTx(tx: Tx, system: IntegrationSystem) {
  let n = 0;
  for (const m of tx.all('integrations').filter((x) => x.system === system && x.status === 'queued')) {
    tx.patch('integrations', m.id, { status: 'retried', latencyMs: 300 + Math.round(Math.random() * 900) });
    n++;
  }
  if (system === 'ERP') {
    for (const inv of tx.all('invoices').filter((i) => i.erpRef === PENDING_ERP_SYNC)) {
      tx.patch('invoices', inv.id, { erpRef: fmtErpRef(2027, 5000 + Number(inv.invoiceNo.slice(-5))) });
      logAct(tx, SYSTEM_ACTOR, 'Queued invoice synchronised to ERP (simulated)', 'invoice', inv.id, inv.jobId, inv.invoiceNo);
    }
    for (const job of tx.all('jobs').filter((j) => j.erpOrderNo === PENDING_ERP_SYNC)) {
      const erpOrderNo = fmtErpOrderNo(job.id);
      tx.patch('jobs', job.id, { erpOrderNo });
      logAct(tx, SYSTEM_ACTOR, 'Queued sales order created in ERP (simulated)', 'job', job.id, job.id, erpOrderNo);
      // SIMLAB was opened without the ERP order number: send it now so both systems reference one order.
      if (job.simlabRequestNo && job.simlabRequestNo !== PENDING_SIMLAB_SYNC)
        integrate(tx, 'SIMLAB', 'outbound', 'PATCH /analysis-requests/{id}', 'analysis-request.updated', job.id, { jobId: job.id, simlabRequestNo: job.simlabRequestNo, erpOrderNo });
    }
  }
  if (system === 'SIMLAB') {
    for (const job of tx.all('jobs').filter((j) => j.simlabRequestNo === PENDING_SIMLAB_SYNC)) {
      const simlabRequestNo = fmtSimlabRequestNo(tx.must('branches', labBranchId(job.branchId)).code, job.id);
      tx.patch('jobs', job.id, { simlabRequestNo });
      logAct(tx, SYSTEM_ACTOR, 'Queued analysis request created in SIMLAB (simulated)', 'job', job.id, job.id, simlabRequestNo);
    }
    for (const s of tx.all('labSamples').filter((x) => x.apiStatus === 'queued')) {
      tx.patch('labSamples', s.id, { apiStatus: 'sent', simlabRequestNo: tx.get('jobs', s.jobId)?.simlabRequestNo ?? s.simlabRequestNo });
      logAct(tx, SYSTEM_ACTOR, 'Queued sample registration delivered to SIMLAB (simulated)', 'labSample', s.id, s.jobId, s.sampleNo);
    }
  }
  if (n) integrate(tx, system, 'outbound', 'RETRY /queue', 'queue.flushed', undefined, { delivered: n });
}

export function recordCalibration(actor: Actor, equipmentId: string, input: { certificateNo: string; lab: string; calibratedAt: string; dueAt: string; result: 'Pass' | 'Adjusted' | 'Fail' }) {
  requirePerm(actor, 'equipment');
  return commit((tx) => {
    const e = tx.must('equipment', equipmentId);
    assert(input.certificateNo.trim().length >= 3, 'Calibration certificate number is required');
    assert(Date.parse(input.dueAt) > Date.parse(input.calibratedAt), 'Due date must be after calibration date');
    tx.put('calibrations', { id: uid('CAL'), equipmentId, calibratedAt: input.calibratedAt, dueAt: input.dueAt, certificateNo: input.certificateNo.trim(), lab: input.lab.trim() || 'Calibration laboratory (demo)', result: input.result });
    tx.patch('equipment', equipmentId, { lastCalibrated: input.calibratedAt, calibrationDue: input.result === 'Fail' ? e.calibrationDue : input.dueAt, status: input.result === 'Fail' ? 'maintenance' : e.status === 'maintenance' ? 'available' : e.status });
    logAct(tx, actor, input.result === 'Fail' ? 'Calibration failed – equipment to maintenance' : 'Calibration recorded', 'equipment', equipmentId, undefined, `${e.tag} · ${input.certificateNo} · due ${input.dueAt.slice(0, 10)}`);
  });
}

export function setSurveyorAvailability(actor: Actor, userId: string, availability: User['availability']) {
  requirePerm(actor, 'dispatch');
  return commit((tx) => {
    tx.patch('users', userId, { availability });
    logAct(tx, actor, 'Surveyor availability changed', 'user', userId, undefined, availability);
  });
}

/* ---------------- simulated AIS feed ---------------- */

const KNOT_MPS = 0.514444;
let aisTicks = 0;

function moveToward(v: Vessel, destLat: number, destLng: number, seconds: number): Vessel {
  const dist = haversineM(v.position, { lat: destLat, lng: destLng });
  const step = v.speed * KNOT_MPS * seconds;
  const bearing = (Math.atan2((destLng - v.position.lng) * Math.cos((v.position.lat * Math.PI) / 180), destLat - v.position.lat) * 180) / Math.PI;
  const heading = (bearing + 360) % 360;
  if (dist <= Math.max(step, 1200)) {
    return { ...v, position: { lat: destLat, lng: destLng }, heading, speed: 0, navStatus: 'at_anchor', eta: v.eta && Date.parse(v.eta) > nowMs() ? nowIso() : v.eta, lastAisAt: nowIso() };
  }
  const f = step / dist;
  return { ...v, heading: Math.round(heading), position: { lat: v.position.lat + (destLat - v.position.lat) * f, lng: v.position.lng + (destLng - v.position.lng) * f }, lastAisAt: nowIso() };
}

export function aisTick(seconds = 15) {
  aisTicks++;
  commit((tx) => {
    const now = nowMs();
    for (const v of tx.all('vessels')) {
      const dest = v.destinationLocationId ? tx.get('locations', v.destinationLocationId) : undefined;
      if ((v.navStatus === 'underway' || v.navStatus === 'arriving') && dest && v.speed > 0) {
        const nv = moveToward(v, dest.lat, dest.lng, seconds);
        if (nv.navStatus === 'at_anchor') {
          integrate(tx, 'AIS Feed', 'inbound', 'GET /positions', 'vessel.arrived', undefined, { vessel: v.name, at: dest.name });
          const openJob = tx.all('jobs').find((j) => j.vesselId === v.id && ['confirmed', 'assigned', 'accepted'].includes(j.status));
          if (openJob) notifyTx(tx, { title: `Vessel arrived – ${v.name}`, body: `${dest.name}. Open job ${openJob.id}.`, level: 'info', roles: ['ops'], jobId: openJob.id, link: `/cc/vessels/${v.id}` });
        }
        // arriving vessels switch status when ETA < 2 h
        if (nv.navStatus === 'underway' && nv.eta && Date.parse(nv.eta) - now < 2 * HOUR) nv.navStatus = 'arriving';
        tx.put('vessels', nv);
      } else if (Math.random() < 0.35) {
        const jitter = v.navStatus === 'at_anchor' ? 0.00025 : 0.00002;
        tx.put('vessels', { ...v, position: { lat: v.position.lat + (Math.random() - 0.5) * jitter, lng: v.position.lng + (Math.random() - 0.5) * jitter }, heading: v.navStatus === 'at_anchor' ? (v.heading + Math.round((Math.random() - 0.5) * 6) + 360) % 360 : v.heading, lastAisAt: nowIso() });
      }
    }
    if (aisTicks % 40 === 1) integrate(tx, 'AIS Feed', 'inbound', 'GET /positions?area=ID', 'positions.batch', undefined, { vessels: tx.all('vessels').length, source: 'simulated AIS' });
  });
}

/* ---------------- background monitors ---------------- */

export function slaMonitor() {
  commit((tx) => {
    markOverdueTx(tx);
    escalateComplaintsTx(tx);
    const now = nowMs();
    for (const j of tx.all('jobs')) {
      if (j.status !== 'confirmed' || !j.confirmedAt) continue;
      const left = DISPATCH_SLA_MIN - (now - Date.parse(j.confirmedAt)) / MIN;
      const alerts = j.slaAlerts ?? [];
      if (left < 0 && !alerts.includes('breach')) {
        tx.patch('jobs', j.id, { slaAlerts: [...alerts, 'breach'] });
        notifyTx(tx, { title: `Dispatch SLA breached – ${j.id}`, body: `Confirmed ${Math.round((now - Date.parse(j.confirmedAt)) / MIN)} min ago without surveyor assignment.`, level: 'critical', roles: ['ops'], jobId: j.id, link: `/cc/dispatch?job=${j.id}` });
      } else if (left >= 0 && left < 30 && !alerts.includes('warn') && !alerts.includes('breach')) {
        tx.patch('jobs', j.id, { slaAlerts: [...alerts, 'warn'] });
        notifyTx(tx, { title: `Dispatch SLA: ${Math.round(left)} min left – ${j.id}`, body: 'Assign a surveyor to stay within the 2-hour dispatch target.', level: 'warning', roles: ['ops'], jobId: j.id, link: `/cc/dispatch?job=${j.id}` });
      }
    }
  });
}

let bgStarted = false;
export function startBackground() {
  if (bgStarted) return;
  bgStarted = true;
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  if (inIframe) return; // device-preview frames never run background jobs
  const run = () => {
    const safe = (fn: () => void) => () => {
      try {
        if (getDB()) fn();
      } catch (err) {
        console.warn('[Marine One] background task failed', err);
      }
    };
    safe(slaMonitor)();
    setInterval(safe(() => aisTick(15)), 15_000);
    setInterval(safe(slaMonitor), 30_000);
  };
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks?.request) {
    void locks.request('marine-one-leader', () => {
      run();
      return new Promise<void>(() => {
        /* hold the lock while this tab is open */
      });
    });
  } else run();
}
