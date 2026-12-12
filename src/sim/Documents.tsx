import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, FileText, QrCode, Receipt } from 'lucide-react';
import { customerJobs } from '@/api/access';
import { downloadDoc } from '@/pdf';
import { useDb } from '@/ui/hooks';
import { fmtDate, fmtIDR } from '@/lib/format';
import { Badge, Card, EmptyState, PageHeader, SearchInput, Stat, Tabs } from '@/ui/kit';
import { DocRow, jobDocuments } from '@/ui/DocList';
import { useCustomer } from './common';

export default function SimDocuments() {
  const db = useDb();
  const customer = useCustomer();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as 'docs' | 'invoices') ?? 'docs';
  const [q, setQ] = useState('');
  const jobs = useMemo(() => customerJobs(db, customer.id), [db, customer.id]);
  const withDocs = jobs.map((j) => ({ j, docs: jobDocuments(db, j, { customer: true }).filter((d) => d.kind !== 'invoice') })).filter((x) => x.docs.length > 0);
  const filtered = withDocs.filter(({ j, docs }) => !q || `${j.id} ${db.vessels[j.vesselId]?.name} ${docs.map((d) => d.number).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  const invoices = Object.values(db.invoices)
    .filter((i) => i.customerId === customer.id)
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const outstanding = invoices.filter((i) => i.status !== 'paid');
  const due = outstanding.reduce((a, i) => a + i.total - i.paidAmount, 0);

  return (
    <div>
      <PageHeader
        eyebrow="B4 · Documents & invoices"
        title="Documents & invoices"
        subtitle="Only QA/QC-approved documents of your own jobs are shown. Every certificate carries a QR verification code."
        actions={
          <Link to="/verify" className="btn-secondary">
            <QrCode className="h-4 w-4" /> Verify a certificate
          </Link>
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={(k) => {
          sp.set('tab', k);
          setSp(sp, { replace: true });
        }}
        tabs={[
          { key: 'docs', label: 'Certificates & reports', count: withDocs.reduce((a, x) => a + x.docs.length, 0) },
          { key: 'invoices', label: 'Invoices', count: invoices.length },
        ]}
      />
      {tab === 'docs' ? (
        <>
          <SearchInput className="mb-3 max-w-md" value={q} onChange={setQ} placeholder="Job ID, vessel, document number…" />
          {filtered.length === 0 ? (
            <div className="card">
              <EmptyState icon={<FileText />} title="No documents yet" body="Reports and certificates are released here after QA/QC approval." />
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {filtered.map(({ j, docs }) => (
                <Card
                  key={j.id}
                  title={
                    <Link to={`/sim/jobs/${j.id}`} className="num text-ocean hover:underline">
                      {j.id}
                    </Link>
                  }
                  subtitle={`${db.vessels[j.vesselId]?.name ?? ''} · ${fmtDate(j.certifiedAt ?? j.createdAt)}`}
                >
                  {docs.map((d) => (
                    <DocRow key={`${d.kind}-${d.number}`} d={d} jobId={j.id} />
                  ))}
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="Outstanding" value={fmtIDR(due)} icon={<Receipt />} tone={outstanding.some((i) => i.status === 'overdue') ? 'red' : 'navy'} sub={`${outstanding.length} invoice(s)`} />
            <Stat label="Paid (all time)" value={fmtIDR(invoices.reduce((a, i) => a + i.paidAmount, 0))} tone="teal" icon={<Receipt />} />
            <Stat label="Payment terms" value={`${customer.paymentTermsDays} days`} icon={<Receipt />} sub="Virtual account per invoice (demo)" />
          </div>
          <div className="card overflow-hidden">
            {invoices.length === 0 ? (
              <EmptyState icon={<Receipt />} title="No invoices yet" body="Invoices are issued automatically when a certified job is closed." />
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Job ID</th>
                      <th>Issued</th>
                      <th>Due</th>
                      <th className="text-right">Total</th>
                      <th className="text-right">Outstanding</th>
                      <th>Status</th>
                      <th>Virtual account (demo)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((i) => (
                      <tr key={i.id}>
                        <td className="num font-semibold">{i.invoiceNo}</td>
                        <td>
                          <Link to={`/sim/jobs/${i.jobId}`} className="num text-ocean hover:underline">
                            {i.jobId}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap text-xs">{fmtDate(i.issuedAt)}</td>
                        <td className="whitespace-nowrap text-xs">{fmtDate(i.dueAt)}</td>
                        <td className="num text-right">{fmtIDR(i.total)}</td>
                        <td className="num text-right">{fmtIDR(i.total - i.paidAmount)}</td>
                        <td>
                          <Badge tone={i.status === 'paid' ? 'green' : i.status === 'overdue' ? 'red' : 'amber'}>{i.status === 'partially_paid' ? 'Partially paid' : i.status[0].toUpperCase() + i.status.slice(1)}</Badge>
                        </td>
                        <td className="num whitespace-nowrap text-xs">
                          {i.vaNumber} <span className="font-sans text-2xs font-semibold text-red-600">DO NOT PAY</span>
                        </td>
                        <td>
                          <button className="btn-ghost btn-sm" onClick={() => void downloadDoc('invoice', i.jobId, i.id)}>
                            <Download className="h-3.5 w-3.5" /> PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="mt-2 text-2xs text-ink-muted">Virtual account numbers are generated for the demonstration and are not connected to any bank. Payments are recorded by SUCOFINDO Finance (ERP Pranata – simulated).</p>
        </>
      )}
    </div>
  );
}
