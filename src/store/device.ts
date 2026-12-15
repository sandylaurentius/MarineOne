/**
 * DEV field device (offline-first).
 * Work orders are downloaded to the device; inspections, evidence and status
 * changes are saved locally first and pushed through an ordered sync queue
 * when the device is online. "Simulated offline" lets the demo show the
 * behaviour without disconnecting the network.
 */
import { create } from 'zustand';
import type { DeviceState, Evidence, InspectionDraft, JobStatus, LocalEvidence, SyncOp, SyncOpType, WorkOrderSnapshot } from '@/data/types';
import { commit, getDB, onDemoReset, useStore } from './db';
import { isMemoryMode, loadDevice, requestPersistentStorage, saveDevice, storageEstimate, type PersistStatus, type StorageUse } from './persistence';
import { nowIso, nowMs } from '@/lib/clock';
import { uid } from '@/lib/ids';
import { ApiError } from '@/api/core';
import { serverAcceptJob, serverDeclineJob, serverDeleteEvidence, serverRaiseSos, serverSaveInspection, serverStartJob, serverSubmitJob, serverUploadEvidence } from '@/api/field';

interface DeviceStore {
  state: DeviceState | null;
  navOnline: boolean;
  syncing: boolean;
  lastError?: string;
  /** When the device state last reached the browser's storage. */
  savedAt?: string;
  /** Why the last write to the browser's storage failed; cleared by the next successful write. */
  saveError?: string;
  /** Answer to navigator.storage.persist(): may the browser delete this site's data when space runs low? */
  persist: PersistStatus;
  storage?: StorageUse;
}

export const useDevice = create<DeviceStore>(() => ({ state: null, navOnline: typeof navigator === 'undefined' ? true : navigator.onLine, syncing: false, persist: 'checking' }));

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('marine-one-device') : null;
const WIN_ID = Math.random().toString(36).slice(2);
channel?.addEventListener('message', (ev: MessageEvent<{ from: string; state: DeviceState }>) => {
  const cur = useDevice.getState().state;
  if (ev.data.from !== WIN_ID && cur && ev.data.state.surveyorId === cur.surveyorId) useDevice.setState({ state: ev.data.state });
});

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    useDevice.setState({ navOnline: true });
    void flushQueue();
  });
  window.addEventListener('offline', () => useDevice.setState({ navOnline: false }));
}

onDemoReset(() => {
  const cur = useDevice.getState().state;
  if (cur) void loadDeviceFor(cur.surveyorId, true);
});

export function isOnline(s: DeviceState | null = useDevice.getState().state) {
  return !!s && useDevice.getState().navOnline && !s.simulatedOffline;
}

function freshState(surveyorId: string): DeviceState {
  return { surveyorId, deviceId: `DEV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, simulatedOffline: false, poorConnectivity: false, workOrders: {}, drafts: {}, evidence: {}, localStatus: {}, queue: [], log: [] };
}

export async function loadDeviceFor(surveyorId: string, forceFresh = false) {
  if (forceFresh) {
    // demo reset: drop any debounced write of the old state
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = undefined;
    pendingState = undefined;
  } else flushDeviceSave();
  let s = forceFresh ? undefined : await loadDevice(surveyorId);
  if (!s) {
    s = freshState(surveyorId);
    await saveDevice(s);
  }
  // without IndexedDB the device state lives only in this tab's memory: say so from the first screen
  useDevice.setState({ state: s, savedAt: s.savedAt, ...(isMemoryMode() ? { saveError: NO_STORAGE } : {}) });
  if (isOnline(s)) {
    refreshWorkOrders();
    void flushQueue();
  }
}

export function mutateDevice(fn: (s: DeviceState) => void) {
  const cur = useDevice.getState().state;
  if (!cur) return;
  const next: DeviceState = {
    ...cur,
    workOrders: { ...cur.workOrders },
    drafts: { ...cur.drafts },
    evidence: { ...cur.evidence },
    localStatus: { ...cur.localStatus },
    queue: [...cur.queue],
    log: [...cur.log],
  };
  fn(next);
  if (next.log.length > 200) next.log = next.log.slice(-200);
  useDevice.setState({ state: next });
  scheduleDeviceSave(next);
}

/*
 * Saving to the browser's storage (IndexedDB).
 * Ordinary changes are written at most every 350 ms, because typing in a form changes the state on every
 * keystroke. Anything put in the sync queue (photo, report, SOS, status change) is written at once by
 * saveDeviceNow(), so it survives the app being killed right after the surveyor sees "saved on device".
 * Writes go out in call order and each one carries the whole latest state, so a later write never loses
 * to an earlier one.
 */
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingState: DeviceState | undefined;
let immediateSave: Promise<boolean> | undefined;

function scheduleDeviceSave(next: DeviceState) {
  pendingState = next;
  if (saveTimer !== undefined) return;
  saveTimer = setTimeout(flushDeviceSave, 350);
}

const NO_STORAGE = 'browser storage is unavailable';

function storageErrorText(err: unknown): string {
  const name = err instanceof Error || (typeof DOMException !== 'undefined' && err instanceof DOMException) ? err.name : '';
  return name === 'QuotaExceededError' ? 'storage is full' : 'storage error';
}

async function writeDeviceState(st: DeviceState): Promise<boolean> {
  channel?.postMessage({ from: WIN_ID, state: st });
  const at = nowIso();
  try {
    // the stored copy carries its save time, so the sync center can show it after the app is reopened
    await saveDevice({ ...st, savedAt: at });
    if (isMemoryMode()) {
      // IndexedDB could not be opened, so the write reached only this tab's memory
      useDevice.setState({ saveError: NO_STORAGE });
      return false;
    }
    useDevice.setState({ savedAt: at, saveError: undefined });
    return true;
  } catch (err) {
    console.warn('[Marine One] could not save the device state', err);
    useDevice.setState({ saveError: storageErrorText(err) });
    return false;
  }
}

/** Write the pending change now (page hidden or closed, switching surveyor). */
export function flushDeviceSave() {
  if (saveTimer !== undefined) clearTimeout(saveTimer);
  saveTimer = undefined;
  const st = pendingState;
  pendingState = undefined;
  if (st) void writeDeviceState(st);
}

/**
 * Write the device state without the 350 ms delay; resolves true once it is in the browser's storage, false if
 * the write failed or the browser has no usable storage (the state then lives only in memory and saveError says
 * why). The write starts after the current handler finishes, so changes made together (queue item + local
 * status) go into one write.
 */
export function saveDeviceNow(): Promise<boolean> {
  immediateSave ??= Promise.resolve().then(() => {
    immediateSave = undefined;
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = undefined;
    pendingState = undefined;
    const st = useDevice.getState().state;
    return st ? writeDeviceState(st) : false;
  });
  return immediateSave;
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushDeviceSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushDeviceSave();
  });
}

function devLog(s: DeviceState, text: string, level: DeviceState['log'][number]['level'] = 'info') {
  s.log.push({ at: nowIso(), text, level });
}

const SNAPSHOT_STATUSES: JobStatus[] = ['assigned', 'accepted', 'in_progress', 'revision', 'qa_review', 'lab_testing', 'certified'];

/** Download/refresh work orders from the server (only when online). */
export function refreshWorkOrders() {
  const s = useDevice.getState().state;
  if (!s || !isOnline(s)) return;
  let db;
  try {
    db = getDB();
  } catch {
    return;
  }
  const me = s.surveyorId;
  const mine = Object.values(db.jobs).filter((j) => j.surveyorId === me && (SNAPSHOT_STATUSES.includes(j.status) || (j.status === 'closed' && nowMs() - Date.parse(j.closedAt ?? j.updatedAt) < 10 * 86400_000)));
  mutateDevice((d) => {
    const seen = new Set<string>();
    for (const job of mine) {
      seen.add(job.id);
      const vessel = db.vessels[job.vesselId];
      const cust = db.customers[job.customerId];
      const loc = db.locations[job.locationId];
      const branch = db.branches[job.branchId];
      const coord = Object.values(db.users).find((u) => u.role === 'ops' && u.branchId === job.branchId) ?? db.users['u-ops-01'];
      const snap: WorkOrderSnapshot = {
        job,
        vessel,
        customerName: cust?.name ?? '—',
        customerPic: cust?.picName ?? '—',
        customerPhone: cust?.picPhone ?? '—',
        locationName: loc?.name ?? '—',
        locationLat: loc?.lat ?? 0,
        locationLng: loc?.lng ?? 0,
        branchName: branch?.name ?? '—',
        coordinatorName: coord?.name ?? '—',
        coordinatorPhone: coord?.phone ?? '—',
        downloadedAt: nowIso(),
      };
      const isNew = !d.workOrders[job.id];
      d.workOrders[job.id] = snap;
      if (isNew && job.status === 'assigned') devLog(d, `New work order downloaded: ${job.id}`, 'success');
      // clear local status override once the server caught up
      const ls = d.localStatus[job.id];
      if (ls) {
        const order: JobStatus[] = ['assigned', 'accepted', 'in_progress', 'revision', 'lab_testing', 'qa_review', 'certified', 'closed'];
        const pending = d.queue.some((q) => q.jobId === job.id);
        if (!pending && (job.status === ls || order.indexOf(job.status) >= order.indexOf(ls) || job.status === 'revision')) delete d.localStatus[job.id];
      }
      // seed a local draft from server inspection (e.g. revision or resumed job)
      const insp = db.inspections[job.id];
      const hasPending = d.queue.some((q) => q.jobId === job.id && (q.type === 'inspection.save' || q.type === 'job.submit'));
      if (insp && (!d.drafts[job.id] || (job.status === 'revision' && !hasPending && Date.parse(insp.updatedAt) > Date.parse(d.drafts[job.id].updatedAt)))) {
        d.drafts[job.id] = { jobId: job.id, checklist: insp.checklist ?? { items: {} }, checkIn: insp.checkIn, eir: insp.eir, draftSurvey: insp.draftSurvey, forms: insp.forms ?? {}, findings: insp.findings ?? '', declaration: job.status === 'revision' ? undefined : insp.declaration, updatedAt: insp.updatedAt, savedAt: insp.syncedAt };
      }
      // server evidence → device gallery (synced)
      for (const e of Object.values(db.evidence)) {
        if (e.jobId !== job.id) continue;
        if (e.deleted) {
          if (d.evidence[e.id]?.syncStatus === 'synced') delete d.evidence[e.id];
          continue;
        }
        if (!d.evidence[e.id]) d.evidence[e.id] = { ...e, syncStatus: 'synced' };
      }
    }
    // jobs no longer assigned to this surveyor
    for (const [id, snap] of Object.entries(d.workOrders)) {
      if (seen.has(id)) continue;
      const server = db.jobs[id];
      if (server && server.surveyorId !== me && server.declineHistory?.some((h) => h.surveyorId === me) && !d.queue.some((q) => q.jobId === id)) {
        if (snap.job.status !== 'cancelled') devLog(d, `${id}: decline confirmed by Command Center – work order removed from device`, 'info');
        delete d.workOrders[id];
        delete d.localStatus[id];
        continue;
      }
      if (!server || server.surveyorId !== me || server.status === 'cancelled') {
        if (snap.job.status !== 'cancelled') devLog(d, `${id} was ${server?.status === 'cancelled' ? 'cancelled' : 're-assigned'} by operations`, 'warning');
        d.workOrders[id] = { ...snap, job: { ...snap.job, status: 'cancelled', cancelReason: server?.status === 'cancelled' ? server.cancelReason : 'Re-assigned to another surveyor' } };
        delete d.localStatus[id];
      } else {
        delete d.workOrders[id];
      }
    }
    d.lastDownloadAt = nowIso();
  });
}

export function effectiveStatus(s: DeviceState, jobId: string): JobStatus | undefined {
  return s.localStatus[jobId] ?? s.workOrders[jobId]?.job.status;
}

/* ---------------- queue ---------------- */

const LABELS: Record<SyncOpType, string> = {
  'job.accept': 'Accept work order',
  'job.decline': 'Decline work order',
  'job.start': 'Start survey (checklist & check-in)',
  'inspection.save': 'Save inspection draft',
  'evidence.upload': 'Upload evidence',
  'evidence.delete': 'Delete evidence',
  'job.submit': 'Submit report to QA/QC',
  'sos.raise': 'EMERGENCY SOS',
  'lab.dispatch': 'Dispatch sample',
};

/**
 * Queue an action for the Command Center. The queue is written to the device's storage at once; the promise
 * says whether that write succeeded, so the screen confirms "saved on device" only when it is true.
 * Sending starts after the write.
 */
export function enqueue(type: SyncOpType, jobId: string | undefined, payload: Record<string, unknown>, label?: string, sizeKb = 1): Promise<boolean> {
  mutateDevice((d) => {
    if (type === 'inspection.save') {
      const idx = d.queue.findIndex((q) => q.type === 'inspection.save' && q.jobId === jobId && q.status !== 'processing');
      if (idx >= 0) {
        d.queue[idx] = { ...d.queue[idx], payload, createdAt: nowIso(), status: 'pending', lastError: undefined };
        return;
      }
    }
    const op: SyncOp = { id: uid('OP'), type, jobId, payload, label: label ?? LABELS[type], createdAt: nowIso(), attempts: 0, status: 'pending', sizeKb };
    if (type === 'sos.raise') d.queue.unshift(op);
    else d.queue.push(op);
  });
  const saved = saveDeviceNow();
  void saved.then(() => flushQueue());
  return saved;
}

let flushing = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function flushQueue(): Promise<void> {
  const s = useDevice.getState().state;
  if (!s || flushing || !isOnline(s) || s.queue.filter((q) => q.status !== 'failed').length === 0) return;
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  const run = async () => {
    flushing = true;
    useDevice.setState({ syncing: true });
    try {
      for (;;) {
        const cur = useDevice.getState().state;
        if (!cur || !isOnline(cur)) break;
        const op = cur.queue.find((q) => q.status === 'pending');
        if (!op) break;
        mutateDevice((d) => {
          const q = d.queue.find((x) => x.id === op.id);
          if (q) q.status = 'processing';
        });
        const poor = cur.poorConnectivity;
        await sleep(poor ? 900 + Math.random() * 1600 + op.sizeKb * 2 : 220 + Math.random() * 380 + Math.min(op.sizeKb, 400));
        const after = useDevice.getState().state;
        if (after && !after.queue.some((q) => q.id === op.id)) continue; // discarded or demo reset meanwhile
        if (!after || !isOnline(after)) {
          mutateDevice((d) => {
            const q = d.queue.find((x) => x.id === op.id);
            if (q) q.status = 'pending';
          });
          break;
        }
        if (poor && op.type !== 'sos.raise' && Math.random() < 0.25) {
          mutateDevice((d) => {
            const q = d.queue.find((x) => x.id === op.id);
            if (q) {
              q.status = 'pending';
              q.attempts++;
              q.lastError = 'Network timeout (poor connectivity) – will retry';
            }
            devLog(d, `${op.label}: timeout, retrying`, 'warning');
          });
          await sleep(1200);
          continue;
        }
        try {
          applyOp(after.surveyorId, op);
          mutateDevice((d) => {
            d.queue = d.queue.filter((x) => x.id !== op.id);
            if (op.type === 'evidence.upload') {
              const ev = d.evidence[(op.payload.evidence as Evidence).id];
              if (ev) d.evidence[ev.id] = { ...ev, syncStatus: 'synced', uploadedAt: nowIso() };
            }
            d.lastSyncAt = nowIso();
            devLog(d, `${op.label}${op.jobId ? ` · ${op.jobId}` : ''} – synced`, 'success');
          });
        } catch (err) {
          const msg = err instanceof ApiError ? `${err.message}${err.details?.length ? ': ' + err.details.join('; ') : ''}` : String(err);
          mutateDevice((d) => {
            const q = d.queue.find((x) => x.id === op.id);
            if (q) {
              q.status = 'failed';
              q.attempts++;
              q.lastError = msg;
            }
            if (op.jobId && (op.type === 'job.submit' || op.type === 'job.start' || op.type === 'job.accept')) delete d.localStatus[op.jobId];
            devLog(d, `${op.label} rejected by server: ${msg}`, 'error');
          });
          useDevice.setState({ lastError: msg });
        }
      }
    } finally {
      flushing = false;
      useDevice.setState({ syncing: false });
      refreshWorkOrders();
      heartbeat();
    }
  };
  if (locks?.request) {
    await locks.request(`marine-one-sync-${s.surveyorId}`, { ifAvailable: true }, async (lock) => {
      if (lock) await run();
    });
  } else await run();
}

function applyOp(surveyorId: string, op: SyncOp) {
  const p = op.payload as Record<string, never>;
  switch (op.type) {
    case 'job.accept':
      return serverAcceptJob(surveyorId, op.jobId!, p.at);
    case 'job.decline':
      return serverDeclineJob(surveyorId, op.jobId!, p.reason, p.at);
    case 'job.start':
      return serverStartJob(surveyorId, op.jobId!, p.checklist, p.checkIn, p.at);
    case 'inspection.save':
      return serverSaveInspection(surveyorId, op.jobId!, p.draft, p.progress);
    case 'evidence.upload':
      return serverUploadEvidence(surveyorId, p.evidence);
    case 'evidence.delete':
      return serverDeleteEvidence(surveyorId, p.evidenceId);
    case 'job.submit':
      return serverSubmitJob(surveyorId, op.jobId!, p.draft, p.at);
    case 'sos.raise':
      return serverRaiseSos(surveyorId, { ...(p as object), queued: Date.now() - Date.parse(op.createdAt) > 5000 } as never);
    default:
      return undefined;
  }
}

export function retryFailed(opId?: string) {
  mutateDevice((d) => {
    for (const q of d.queue) if (q.status === 'failed' && (!opId || q.id === opId)) {
      q.status = 'pending';
      q.lastError = undefined;
    }
  });
  void flushQueue();
}

export function discardOp(opId: string) {
  mutateDevice((d) => {
    const op = d.queue.find((q) => q.id === opId);
    d.queue = d.queue.filter((q) => q.id !== opId);
    if (op?.jobId && ['job.accept', 'job.decline', 'job.start', 'job.submit'].includes(op.type)) delete d.localStatus[op.jobId];
    if (op?.type === 'evidence.upload') {
      const evId = (op.payload.evidence as Evidence | undefined)?.id;
      if (evId && d.evidence[evId]?.syncStatus === 'pending') delete d.evidence[evId];
    }
    if (op) devLog(d, `Discarded: ${op.label}${op.jobId ? ` · ${op.jobId}` : ''}`, 'warning');
  });
}

export function setSimulatedOffline(v: boolean) {
  mutateDevice((d) => {
    d.simulatedOffline = v;
    devLog(d, v ? 'Device switched to OFFLINE mode (simulated)' : 'Device back ONLINE – synchronising', v ? 'warning' : 'success');
  });
  if (!v) {
    refreshWorkOrders();
    void flushQueue();
  }
}

export function setPoorConnectivity(v: boolean) {
  mutateDevice((d) => {
    d.poorConnectivity = v;
    devLog(d, v ? 'Poor connectivity simulation ON (slow uploads, random timeouts)' : 'Poor connectivity simulation OFF', 'info');
  });
}

export function heartbeat() {
  const s = useDevice.getState().state;
  if (!s || !isOnline(s) || !useStore.getState().db) return;
  try {
    commit((tx) => {
      tx.put('heartbeats', { id: s.surveyorId, surveyorId: s.surveyorId, at: nowIso(), online: true, pending: s.queue.length, lastSyncAt: s.lastSyncAt, appVersion: 'DEV 2.0.0-demo', battery: 87 });
    });
  } catch {
    /* ignore */
  }
}

/* ---------------- keeping the offline data on the device ---------------- */

let persistAsked = false;
/** Ask once per session (again with force, from the sync center) that the browser keep this site's data. */
export async function ensurePersistentStorage(force = false) {
  if (persistAsked && !force) return;
  persistAsked = true;
  useDevice.setState({ persist: 'checking' });
  const persist = await requestPersistentStorage();
  useDevice.setState({ persist });
  await refreshStorageEstimate();
}

export async function refreshStorageEstimate() {
  useDevice.setState({ storage: await storageEstimate() });
}

/* ---------------- local actions used by the DEV UI ---------------- */

export function emptyDraft(jobId: string): InspectionDraft {
  return { jobId, checklist: { items: {} }, forms: {}, findings: '', updatedAt: nowIso() };
}

export function updateDraft(jobId: string, fn: (d: InspectionDraft) => InspectionDraft) {
  mutateDevice((s) => {
    const cur = s.drafts[jobId] ?? emptyDraft(jobId);
    s.drafts[jobId] = { ...fn(cur), updatedAt: nowIso() };
  });
}

/** Queue the draft for the Command Center; true once it is saved on the device. */
export function saveDraftToServer(jobId: string, progress: number): Promise<boolean> {
  const s = useDevice.getState().state;
  const draft = s?.drafts[jobId];
  if (!draft) return Promise.resolve(true);
  mutateDevice((d) => {
    if (d.drafts[jobId]) d.drafts[jobId] = { ...d.drafts[jobId], savedAt: nowIso() };
  });
  return enqueue('inspection.save', jobId, { draft, progress }, undefined, Math.round(JSON.stringify(draft).length / 1024) + 1);
}

export function setLocalStatus(jobId: string, status: JobStatus) {
  mutateDevice((d) => {
    d.localStatus[jobId] = status;
  });
}

/** Add a captured photo (its image is already stored by putBlob) and queue the upload; true once saved on the device. */
export function addLocalEvidence(ev: LocalEvidence): Promise<boolean> {
  mutateDevice((d) => {
    d.evidence[ev.id] = ev;
    devLog(d, `Evidence captured: ${ev.object}`, 'info');
  });
  const { syncStatus: _s, ...payload } = ev;
  void _s;
  return enqueue('evidence.upload', ev.jobId, { evidence: payload }, `Upload evidence – ${ev.object}`, ev.sizeKb);
}

export function deleteLocalEvidence(evidenceId: string) {
  const s = useDevice.getState().state;
  const ev = s?.evidence[evidenceId];
  if (!ev) return;
  const pendingUpload = s!.queue.find((q) => q.type === 'evidence.upload' && (q.payload.evidence as Evidence).id === evidenceId && q.status !== 'processing');
  mutateDevice((d) => {
    delete d.evidence[evidenceId];
    if (pendingUpload) d.queue = d.queue.filter((q) => q.id !== pendingUpload.id);
    devLog(d, `Evidence deleted: ${ev.object}`, 'warning');
  });
  if (!pendingUpload && ev.syncStatus === 'synced') enqueue('evidence.delete', ev.jobId, { evidenceId }, `Delete evidence – ${ev.object}`);
}

export function updateLocalEvidence(evidenceId: string, patch: Partial<LocalEvidence>) {
  mutateDevice((d) => {
    const ev = d.evidence[evidenceId];
    if (ev) d.evidence[evidenceId] = { ...ev, ...patch };
  });
  const s = useDevice.getState().state;
  const ev = s?.evidence[evidenceId];
  if (!ev) return;
  // re-upload metadata (annotations/notes)
  const { syncStatus: _s, ...payload } = ev;
  void _s;
  const pending = s!.queue.find((q) => q.type === 'evidence.upload' && (q.payload.evidence as Evidence).id === evidenceId && q.status === 'pending');
  if (pending) {
    mutateDevice((d) => {
      const q = d.queue.find((x) => x.id === pending.id);
      if (q) q.payload = { evidence: payload };
    });
  } else {
    mutateDevice((d) => {
      d.evidence[evidenceId] = { ...d.evidence[evidenceId], syncStatus: 'pending' };
    });
    enqueue('evidence.upload', ev.jobId, { evidence: payload }, `Update evidence – ${ev.object}`, 2);
  }
}
