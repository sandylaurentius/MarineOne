import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, CircleAlert, CloudOff, HardDrive, Info, RefreshCw, RotateCcw, Signal, Trash2, Wifi, XCircle } from 'lucide-react';
import { discardOp, ensurePersistentStorage, flushQueue, isOnline, refreshStorageEstimate, retryFailed, setPoorConnectivity, setSimulatedOffline, useDevice } from '@/store/device';
import type { PersistStatus } from '@/store/persistence';
import { fmtDateTime, fmtNum, fmtRelative, fmtTime } from '@/lib/format';
import { Badge, Callout, Card, EmptyState, Toggle } from '@/ui/kit';
import { ConfirmDialog } from '@/ui/Modal';
import { toast } from '@/ui/toast';
import { useDeviceState } from './common';

const PERSIST: Record<PersistStatus, { tone: 'green' | 'amber' | 'gray'; label: string; note: string }> = {
  checking: { tone: 'gray', label: 'Checking…', note: 'Asking the browser whether it keeps this data.' },
  granted: { tone: 'green', label: 'Yes', note: 'The browser keeps the offline data even when the device runs low on space.' },
  denied: {
    tone: 'amber',
    label: 'Not guaranteed',
    note: 'The browser may delete data that is not yet synced when the device runs low on space. Sync before long periods offline; installing the app on the home screen may let the browser keep it.',
  },
  unsupported: { tone: 'gray', label: 'Not available', note: 'This browser cannot promise to keep the data. Sync as soon as there is a connection.' },
};

/** What the surveyor can do about a failed save, by its cause (see storageErrorText and NO_STORAGE in the device store). */
const SAVE_HINT: Record<string, string> = {
  'storage is full': 'Free up space on the device.',
  'browser storage is unavailable': 'A private window or site data blocked in the browser settings can cause this.',
};

const mb = (bytes: number) => `${fmtNum(bytes / 1048576, bytes < 10 * 1048576 ? 1 : 0)} MB`;
/** Clock time with seconds, to show that a change reached the device's storage at once. */
const withSeconds = (iso: string) => `${fmtTime(iso)}:${String(new Date(iso).getUTCSeconds()).padStart(2, '0')}`;

function StorageCard() {
  const persist = useDevice((x) => x.persist);
  const storage = useDevice((x) => x.storage);
  const savedAt = useDevice((x) => x.savedAt);
  const saveError = useDevice((x) => x.saveError);
  const queued = useDevice((x) => x.state?.queue.length ?? 0);
  useEffect(() => {
    void refreshStorageEstimate();
  }, [queued, savedAt]);
  const p = PERSIST[persist];
  return (
    <Card title="Storage on this device" subtitle="Offline work stays in this browser's storage until the Command Center has it">
      <dl className="grid grid-cols-1 gap-x-4 text-xs sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-2 [&>dd]:mb-2 sm:[&>dd]:mb-0">
        <dt className="text-ink-muted">Last saved on the device</dt>
        <dd className="num font-medium text-ink">{savedAt ? withSeconds(savedAt) : '—'}</dd>
        <dt className="text-ink-muted">Kept when space runs low</dt>
        <dd>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={p.tone}>{p.label}</Badge>
            {persist === 'denied' && (
              <button className="btn-secondary btn-sm" onClick={() => void ensurePersistentStorage(true)}>
                Ask the browser again
              </button>
            )}
          </div>
          <p className="mt-1 text-ink-muted">{p.note}</p>
        </dd>
        <dt className="text-ink-muted">Space used</dt>
        <dd className="text-ink">{storage ? `${mb(storage.usage)} of ${mb(storage.quota)} available to this app (browser estimate)` : 'Not reported by this browser'}</dd>
      </dl>
      {saveError && (
        <Callout tone="danger" icon={<HardDrive />} className="mt-3" title={`Last save failed (${saveError})`}>
          New work is kept only while the app stays open. Keep it open until the queue is synced.
          {SAVE_HINT[saveError] && ` ${SAVE_HINT[saveError]}`}
        </Callout>
      )}
    </Card>
  );
}

export default function SyncCenter() {
  const s = useDeviceState()!;
  const navOnline = useDevice((x) => x.navOnline);
  const syncing = useDevice((x) => x.syncing);
  const online = isOnline(s);
  const [discard, setDiscard] = useState<string>();
  const failed = s.queue.filter((q) => q.status === 'failed');
  const kb = s.queue.reduce((a, q) => a + q.sizeKb, 0);
  const op = s.queue.find((q) => q.id === discard);
  const state = !navOnline ? 'No network' : s.simulatedOffline ? 'Offline (simulated)' : s.poorConnectivity ? 'Online – weak signal (simulated)' : 'Online';

  return (
    <div className="mx-auto max-w-[880px] space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="page-title">Sync center</h1>
        <p className="text-xs text-ink-muted">Offline-first: every action is saved on the device, then sent to the Command Center in the original order.</p>
      </div>

      <section className={clsx('card flex items-center gap-3 p-4', online ? 'border-teal-200' : 'border-amber-300')}>
        <span className={clsx('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full', online ? (s.poorConnectivity ? 'bg-amber-50 text-amber-700' : 'bg-teal-50 text-teal-700') : 'bg-amber-100 text-amber-800')}>
          {online ? s.poorConnectivity ? <Signal className="h-5 w-5" /> : <Wifi className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-[15px] font-semibold text-navy">{state}</p>
          <p className="text-xs text-ink-muted">
            {`${s.queue.length} pending (${kb.toLocaleString('en-US')} KB) · last sync ${s.lastSyncAt ? fmtRelative(s.lastSyncAt) : 'never'} · device ${s.deviceId}`}
          </p>
        </div>
        <button
          className="btn-primary"
          disabled={syncing || s.queue.length === 0}
          onClick={() => {
            if (!online) return toast.warning('Device is offline', 'Items stay queued and are sent automatically when the connection returns.');
            void flushQueue();
          }}
        >
          <RefreshCw className={clsx('h-4 w-4', syncing && 'animate-spin')} /> {syncing ? 'Syncing…' : 'Sync now'}
        </button>
      </section>

      <Card title="Connectivity simulation" subtitle="Demo controls – show offline capture and automatic synchronisation without unplugging the network">
        <div className="space-y-4">
          <Toggle checked={s.simulatedOffline} onChange={setSimulatedOffline} label="Offline mode" description="Device behaves as if there is no signal (e.g. at anchorage). Work continues; nothing is lost." />
          <Toggle checked={s.poorConnectivity} onChange={setPoorConnectivity} label="Poor connectivity" description="Slow uploads and random time-outs (25%) with automatic retry. SOS is always sent first." />
          {!navOnline && (
            <Callout tone="warning" icon={<Info />}>
              The browser reports no network connection. The queue resumes automatically when it returns.
            </Callout>
          )}
        </div>
      </Card>

      <Card
        title={`Upload queue (${s.queue.length})`}
        pad={false}
        actions={
          failed.length > 0 && (
            <button className="btn-secondary btn-sm" onClick={() => retryFailed()}>
              <RotateCcw className="h-3.5 w-3.5" /> Retry rejected ({failed.length})
            </button>
          )
        }
      >
        {s.queue.length === 0 ? (
          <EmptyState compact icon={<CheckCircle2 />} title="Everything is synchronised" body="New work, photos and status changes appear here until they reach the Command Center." />
        ) : (
          <ul className="divide-y divide-line">
            {s.queue.map((q, i) => (
              <li key={q.id} className={clsx('px-4 py-2.5', q.type === 'sos.raise' && 'bg-red-50')}>
                <div className="flex items-start gap-3">
                  <span className="num mt-0.5 w-5 shrink-0 text-right text-2xs text-ink-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className={clsx('text-[13px] font-medium', q.type === 'sos.raise' ? 'text-red-700' : 'text-ink')}>{q.label}</p>
                    <p className="text-2xs text-ink-muted">
                      {q.jobId ?? 'device'} · queued {fmtTime(q.createdAt)} · {q.sizeKb} KB{q.attempts ? ` · ${q.attempts} attempt(s)` : ''}
                    </p>
                    {q.lastError && <p className={clsx('mt-0.5 text-xs', q.status === 'failed' ? 'text-red-700' : 'text-amber-700')}>{q.lastError}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {q.status === 'processing' ? (
                      <Badge tone="ocean">
                        <RefreshCw className="h-3 w-3 animate-spin" /> Sending
                      </Badge>
                    ) : q.status === 'failed' ? (
                      <Badge tone="red">
                        <XCircle className="h-3 w-3" /> Rejected
                      </Badge>
                    ) : (
                      <Badge tone="amber">Pending</Badge>
                    )}
                    {q.status === 'failed' && (
                      <button className="icon-btn" title="Retry" onClick={() => retryFailed(q.id)}>
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                    {q.status !== 'processing' && q.type !== 'sos.raise' && (
                      <button className="icon-btn text-red-600" title="Discard" onClick={() => setDiscard(q.id)}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <StorageCard />

      <Card title="Device log" pad={false}>
        {s.log.length === 0 ? (
          <p className="px-4 py-3 text-sm text-ink-muted">No activity yet.</p>
        ) : (
          <ul className="max-h-[360px] divide-y divide-line overflow-y-auto">
            {[...s.log].reverse().slice(0, 80).map((l, i) => (
              <li key={i} className="flex items-start gap-2 px-4 py-2 text-xs">
                {l.level === 'error' ? <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" /> : l.level === 'warning' ? <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" /> : l.level === 'success' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ocean" />}
                <span className="min-w-0 flex-1 text-ink-soft">{l.text}</span>
                <span className="num shrink-0 text-2xs text-ink-muted" title={fmtDateTime(l.at)}>
                  {fmtTime(l.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={!!discard}
        onClose={() => setDiscard(undefined)}
        tone="danger"
        title="Discard this item?"
        body={op ? `“${op.label}” will not be sent to the Command Center. ${op.type === 'evidence.upload' ? 'The photo is removed from the device.' : op.type === 'job.submit' ? 'The report returns to draft on this device.' : ''}` : ''}
        confirmLabel="Discard"
        onConfirm={() => {
          if (discard) discardOp(discard);
        }}
      />
    </div>
  );
}
