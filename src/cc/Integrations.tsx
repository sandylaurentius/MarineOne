import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowDownLeft, ArrowUpRight, Plug, PlugZap } from 'lucide-react';
import type { IntegrationMessage, IntegrationSystem } from '@/data/types';
import { useDb, useNow } from '@/ui/hooks';
import { Badge, Callout, Card, EmptyState, PageHeader, SearchInput, SimTag, Toggle } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { ok } from '@/ui/toast';
import { setIntegrationOutage } from '@/api/system';
import { DAY } from '@/lib/clock';
import { fmtDateTime, fmtNum, fmtRelative } from '@/lib/format';
import { useCCActor } from './common';

const SYSTEMS: { key: IntegrationSystem; role: string }[] = [
  { key: 'eProject', role: 'Project / order register – Job ID and work order synchronised on confirmation' },
  { key: 'SIMLAB', role: 'Laboratory system – analysis request on confirmation, sample registration from DEV; progress, results and COA come back by webhook' },
  { key: 'e-Certificate', role: 'Certificate registry – certificate number and QR verification code' },
  { key: 'ERP', role: 'Sales order on confirmation (with the ERP classification); invoice, virtual account, e-Faktur reference and payments' },
  { key: 'AIS Feed', role: 'Vessel positions and arrival events (simulated generator)' },
  { key: 'DEV Sync', role: 'Field app synchronisation – work orders down, inspections & evidence up' },
];
const STATUS_TONE: Record<IntegrationMessage['status'], 'teal' | 'amber' | 'red' | 'ocean'> = { success: 'teal', queued: 'amber', failed: 'red', retried: 'ocean' };

export default function Integrations() {
  const db = useDb();
  const actor = useCCActor();
  const now = useNow(15_000);
  const [sp, setSp] = useSearchParams();
  const [system, setSystem] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const jobQ = sp.get('job') ?? '';
  const [open, setOpen] = useState<IntegrationMessage | null>(null);
  const [limit, setLimit] = useState(60);
  const outage = db.meta.integrationOutage;

  const msgs = useMemo(() => Object.values(db.integrations).sort((a, b) => b.at.localeCompare(a.at)), [db.integrations]);
  const rows = msgs.filter((m) => (!system || m.system === system) && (!status || m.status === status) && (!jobQ || (m.jobId ?? '').toLowerCase().includes(jobQ.toLowerCase())));
  const trace = jobQ && db.jobs[jobQ.toUpperCase()] ? msgs.filter((m) => m.jobId === jobQ.toUpperCase()).slice().reverse() : [];

  return (
    <div>
      <PageHeader eyebrow="Integration Monitor" title="Integration Monitor" subtitle="Every exchange with eProject, SIMLAB, e-Certificate, ERP, the AIS feed and the DEV app – keyed by the same Job ID." actions={<SimTag title="No connection to real SUCOFINDO systems exists. Messages are generated and stored in this browser.">All integrations simulated</SimTag>} />
      <Callout tone="sim" icon={<Plug />} className="mb-4" title="Simulated integration layer">
        Marine One is not connected to production SUCOFINDO systems in this prototype. Each call is recorded with a realistic endpoint and payload so the end-to-end flow can be demonstrated. Use “Simulate outage” to show queueing and automatic retry.
      </Callout>
      <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {SYSTEMS.map((s) => {
          const m24 = msgs.filter((m) => m.system === s.key && now - Date.parse(m.at) < DAY);
          const okN = m24.filter((m) => m.status === 'success' || m.status === 'retried').length;
          const queued = msgs.filter((m) => m.system === s.key && m.status === 'queued').length;
          const lat = m24.filter((m) => m.latencyMs > 0);
          const last = msgs.find((m) => m.system === s.key);
          const down = outage.includes(s.key);
          return (
            <div key={s.key} className={clsx('card p-4', down && 'border-amber-300 ring-1 ring-amber-200')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-heading text-[15px] font-semibold text-navy">
                    {down ? <PlugZap className="h-4 w-4 text-amber-600" /> : <Plug className="h-4 w-4 text-teal-600" />} {s.key}
                  </p>
                  <p className="mt-0.5 text-2xs text-ink-muted">{s.role}</p>
                </div>
                <Badge tone={down ? 'amber' : 'teal'}>{down ? 'Outage (sim.)' : 'Operational'}</Badge>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded bg-canvas p-1.5">
                  <dt className="text-[10px] uppercase tracking-wide text-ink-muted">24 h msgs</dt>
                  <dd className="num text-sm font-semibold text-ink">{m24.length}</dd>
                </div>
                <div className="rounded bg-canvas p-1.5">
                  <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Delivered</dt>
                  <dd className="num text-sm font-semibold text-ink">{m24.length ? `${Math.round((okN / m24.length) * 100)}%` : '—'}</dd>
                </div>
                <div className="rounded bg-canvas p-1.5">
                  <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Queued</dt>
                  <dd className={clsx('num text-sm font-semibold', queued ? 'text-amber-700' : 'text-ink')}>{queued}</dd>
                </div>
              </dl>
              <p className="mt-2 text-2xs text-ink-muted">
                Avg latency {lat.length ? `${fmtNum(lat.reduce((x, m) => x + m.latencyMs, 0) / lat.length)} ms` : '—'} · last message {last ? fmtRelative(last.at) : '—'}
              </p>
              {s.key !== 'DEV Sync' && (
                <div className="mt-3 border-t border-line pt-2">
                  <Toggle checked={down} onChange={(v) => ok(() => setIntegrationOutage(actor, s.key, v), v ? `${s.key} outage simulated` : `${s.key} restored`, v ? 'New messages are queued until the outage ends.' : queued ? `${queued} queued message(s) delivered on retry.` : undefined)} label="Simulate outage" description="Demo control – queues outbound messages" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {trace.length > 0 && (
        <Card className="mb-4" title={`Job ID trace · ${jobQ.toUpperCase()}`} subtitle="The same Job ID moving through every system, oldest first">
          <ol className="relative ml-2 border-l border-line">
            {trace.map((m) => (
              <li key={m.id} className="mb-3 ml-4">
                <span className={clsx('absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-white', m.status === 'queued' ? 'bg-amber-500' : 'bg-ocean')} />
                <p className="text-[13px] text-ink">
                  <b>{m.system}</b> · {m.event} <span className="text-ink-muted">({m.direction})</span>
                </p>
                <p className="text-2xs text-ink-muted">
                  {fmtDateTime(m.at)} · <span className="font-mono">{m.endpoint}</span> · {m.status}
                </p>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Card title="Message log" subtitle={`${rows.length} messages`} pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <select className="select w-auto" value={system} onChange={(e) => setSystem(e.target.value)} aria-label="System">
            <option value="">All systems</option>
            {SYSTEMS.map((s) => (
              <option key={s.key} value={s.key}>{s.key}</option>
            ))}
          </select>
          <select className="select w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            <option value="success">Success</option>
            <option value="queued">Queued</option>
            <option value="retried">Retried</option>
            <option value="failed">Failed</option>
          </select>
          <SearchInput value={jobQ} onChange={(v) => setSp(v ? { job: v } : {}, { replace: true })} placeholder="Trace a Job ID, e.g. MO-2027-000128" className="w-full sm:w-72" />
        </div>
        {rows.length === 0 ? (
          <EmptyState compact title="No messages" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>System</th>
                  <th>Endpoint · event</th>
                  <th>Job ID</th>
                  <th>Status</th>
                  <th className="text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((m) => (
                  <tr key={m.id} className="row-click" onClick={() => setOpen(m)}>
                    <td className="whitespace-nowrap text-xs">{fmtDateTime(m.at)}</td>
                    <td className="text-xs">
                      <span className="inline-flex items-center gap-1">
                        {m.direction === 'outbound' ? <ArrowUpRight className="h-3 w-3 text-ocean" /> : <ArrowDownLeft className="h-3 w-3 text-teal-600" />}
                        {m.system}
                      </span>
                    </td>
                    <td className="text-xs">
                      <span className="font-mono text-2xs text-ink-soft">{m.endpoint}</span>
                      <span className="block">{m.event}</span>
                    </td>
                    <td className="text-xs">
                      {m.jobId ? (
                        <Link to={`/cc/orders/${m.jobId}`} className="num font-semibold text-ocean hover:underline" onClick={(e) => e.stopPropagation()}>
                          {m.jobId}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>
                    </td>
                    <td className="num text-right text-xs">{m.latencyMs ? `${m.latencyMs} ms` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > limit && (
              <div className="border-t border-line p-3 text-center">
                <button className="btn-ghost btn-sm" onClick={() => setLimit(limit + 100)}>
                  Show more ({rows.length - limit} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </Card>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.system} · ${open.event}` : ''} subtitle={open ? `${open.direction} · ${open.endpoint} · ${fmtDateTime(open.at)}` : undefined} size="lg">
        {open && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[open.status]}>{open.status}</Badge>
              {open.jobId && <Badge tone="navy">Job ID {open.jobId}</Badge>}
              <Badge>{open.latencyMs ? `${open.latencyMs} ms` : 'not delivered yet'}</Badge>
            </div>
            <pre className="max-h-[50vh] overflow-auto rounded-md bg-navy-900 p-3 text-xs leading-relaxed text-teal-100">{(() => {
              try {
                return JSON.stringify(JSON.parse(open.payload), null, 2);
              } catch {
                return open.payload;
              }
            })()}</pre>
            <p className="text-2xs text-ink-muted">Simulated payload – shape illustrates the integration contract, not a live API.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
