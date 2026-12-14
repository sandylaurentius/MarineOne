import { useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, CircleAlert, CloudOff, Info, RefreshCw, RotateCcw, Signal, Trash2, Wifi, XCircle } from 'lucide-react';
import { discardOp, flushQueue, isOnline, retryFailed, setPoorConnectivity, setSimulatedOffline, useDevice } from '@/store/device';
import { fmtDateTime, fmtRelative, fmtTime } from '@/lib/format';
import { Badge, Callout, Card, EmptyState, Toggle } from '@/ui/kit';
import { ConfirmDialog } from '@/ui/Modal';
import { toast } from '@/ui/toast';
import { useDeviceState } from './common';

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
