import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, Banknote, CheckCircle2, Clock, Receipt, Wallet } from 'lucide-react';
import { useDb } from '@/ui/hooks';
import { Badge, Card, EmptyState, PageHeader, SearchInput, Stat, StatusBadge, Tabs, SimTag, Money } from '@/ui/kit';
import { computeKpis } from '@/api/kpi';
import { fmtDate, fmtDateTime, fmtIDR, fmtIDRCompact, fmtPct, fmtRelative } from '@/lib/format';
import { nowMs, startOfDayWib, wibParts, wibToMs } from '@/lib/clock';
import { svcNames } from '@/ui/jobBits';
import type { Invoice } from '@/data/types';

export const INVOICE_TONE: Record<Invoice['status'], 'teal' | 'amber' | 'red' | 'ocean'> = { paid: 'teal', issued: 'ocean', partially_paid: 'amber', overdue: 'red' };
export const INVOICE_LABEL: Record<Invoice['status'], string> = { paid: 'Paid', issued: 'Issued', partially_paid: 'Partially paid', overdue: 'Overdue' };

export default function Billing() {
  const db = useDb();
  const nav = useNavigate();
  const [tab, setTab] = useState<'invoices' | 'ready' | 'payments'>('invoices');
  const [status, setStatus] = useState<'' | Invoice['status']>('');
  const [q, setQ] = useState('');
  const now = nowMs();
  const p = wibParts(now);
  const monthStart = wibToMs(p.year, p.month, 1);
  const kpi = useMemo(() => computeKpis(db, { from: monthStart, to: now + 1 }), [db, monthStart, now]);
  const kpi90 = useMemo(() => computeKpis(db, { from: startOfDayWib(now) - 90 * 86400_000, to: now + 1 }), [db, now]);
  const invoices = Object.values(db.invoices).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const outstanding = invoices.filter((i) => i.status !== 'paid').reduce((s, i) => s + (i.total - i.paidAmount), 0);
  const overdue = invoices.filter((i) => i.status === 'overdue');
  const ready = Object.values(db.jobs).filter((j) => j.status === 'certified');
  const rows = invoices.filter((i) => (!status || i.status === status) && (!q || [i.invoiceNo, i.jobId, db.customers[i.customerId]?.name].some((x) => x?.toLowerCase().includes(q.toLowerCase()))));
  const payments = Object.values(db.payments).sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  const erpPending = invoices.filter((i) => i.erpRef === 'PENDING-ERP-SYNC').length;

  return (
    <div>
      <PageHeader eyebrow="A9 · Billing" title="Billing · ERP Pranata" subtitle="Invoices are generated automatically when an approved job is closed. Target: invoice issued ≤ 1 day after job closure." actions={<SimTag>ERP Pranata, e-Faktur & VA simulated</SimTag>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Invoiced this month (excl. VAT)" value={fmtIDRCompact(kpi.revenue)} sub={`${kpi.invoicesIssued} invoices`} icon={<Receipt />} tone="navy" />
        <Stat label="Collected this month" value={fmtIDRCompact(kpi.collected)} icon={<Banknote />} tone="teal" />
        <Stat label="Outstanding receivables" value={fmtIDRCompact(outstanding)} sub={`${invoices.filter((i) => i.status !== 'paid').length} open invoices`} icon={<Wallet />} tone="ocean" />
        <Stat label="Overdue" value={fmtIDRCompact(overdue.reduce((s, i) => s + i.total - i.paidAmount, 0))} sub={`${overdue.length} invoices`} icon={<AlertTriangle />} tone="red" />
        <Stat label="Invoice ≤ 1 day after close · 90 d" value={fmtPct(kpi90.invoiceOneDay.pct)} sub={`${kpi90.invoiceOneDay.num}/${kpi90.invoiceOneDay.den} jobs`} icon={<Clock />} tone="amber" footnote="Target 2027: 90% (FLP process target)" />
      </div>
      {erpPending > 0 && (
        <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {erpPending} invoice(s) created locally while ERP Pranata was unavailable (simulated outage) – they sync automatically when the connection is restored (Integration Monitor).
        </div>
      )}
      <Tabs
        className="mb-3"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'invoices', label: 'Invoices', count: invoices.length },
          { key: 'ready', label: 'Certified – awaiting closure', count: ready.length },
          { key: 'payments', label: 'Payments', count: payments.length },
        ]}
      />
      {tab === 'invoices' && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <SearchInput value={q} onChange={setQ} placeholder="Invoice no., Job ID, customer…" className="w-full sm:w-72" />
            {(['', 'issued', 'partially_paid', 'overdue', 'paid'] as const).map((s) => (
              <button key={s || 'all'} className={clsx('chip', status === s && 'chip-active')} onClick={() => setStatus(s)}>
                {s ? INVOICE_LABEL[s] : 'All'}
              </button>
            ))}
          </div>
          <div className="scroll-thin overflow-x-auto">
            <table className="table min-w-[960px]">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Job ID</th>
                  <th>Customer</th>
                  <th>Issued</th>
                  <th>Due</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Outstanding</th>
                  <th>Status</th>
                  <th>ERP ref.</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 80).map((i) => (
                  <tr key={i.id} className="row-click" onClick={() => nav(`/cc/billing/${i.id}`)}>
                    <td className="num font-semibold text-ocean">{i.invoiceNo}</td>
                    <td className="num text-xs">{i.jobId}</td>
                    <td className="max-w-[180px] truncate">{db.customers[i.customerId]?.name}</td>
                    <td className="whitespace-nowrap text-xs">{fmtDate(i.issuedAt)}</td>
                    <td className={clsx('whitespace-nowrap text-xs', i.status === 'overdue' && 'font-semibold text-red-600')}>{fmtDate(i.dueAt)}</td>
                    <td className="text-right">
                      <Money value={i.total} />
                    </td>
                    <td className="text-right">
                      <Money value={i.total - i.paidAmount} className={i.total - i.paidAmount > 0 ? 'font-medium' : 'text-ink-muted'} />
                    </td>
                    <td>
                      <Badge tone={INVOICE_TONE[i.status]}>{INVOICE_LABEL[i.status]}</Badge>
                    </td>
                    <td className={clsx('whitespace-nowrap font-mono text-2xs', i.erpRef === 'PENDING-ERP-SYNC' ? 'text-amber-700' : 'text-ink-muted')}>{i.erpRef}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <EmptyState icon={<Receipt />} title="No invoices" />}
          </div>
        </Card>
      )}
      {tab === 'ready' && (
        <Card pad={false} subtitle="Invoice is generated automatically when Operations or QA/QC closes the job" title="Certified jobs">
          {ready.length === 0 ? (
            <EmptyState icon={<CheckCircle2 />} title="No certified jobs awaiting closure" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Job ID</th>
                  <th>Service</th>
                  <th>Customer</th>
                  <th>Certified</th>
                  <th className="text-right">Value</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ready.map((j) => (
                  <tr key={j.id}>
                    <td className="num font-semibold text-ocean">{j.id}</td>
                    <td className="text-xs">{svcNames(db, j, true)}</td>
                    <td>{db.customers[j.customerId]?.name}</td>
                    <td className="text-xs">
                      {fmtDateTime(j.certifiedAt)} <span className="text-ink-muted">({fmtRelative(j.certifiedAt)})</span>
                    </td>
                    <td className="text-right">
                      <Money value={j.pricing.total} />
                    </td>
                    <td className="text-right">
                      <Link to={`/cc/orders/${j.id}`} className="btn btn-secondary btn-sm">
                        Open job <StatusBadge status={j.status} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
      {tab === 'payments' && (
        <Card pad={false}>
          <table className="table">
            <thead>
              <tr>
                <th>Paid</th>
                <th>Invoice</th>
                <th>Job ID</th>
                <th>Method</th>
                <th>Reference</th>
                <th className="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.slice(0, 80).map((p) => (
                <tr key={p.id} className="row-click" onClick={() => nav(`/cc/billing/${p.invoiceId}`)}>
                  <td className="whitespace-nowrap text-xs">{fmtDateTime(p.paidAt)}</td>
                  <td className="num text-xs font-semibold text-ocean">{db.invoices[p.invoiceId]?.invoiceNo}</td>
                  <td className="num text-xs">{p.jobId}</td>
                  <td className="text-xs">{p.method}</td>
                  <td className="font-mono text-2xs">{p.reference}</td>
                  <td className="num text-right font-medium">{fmtIDR(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
