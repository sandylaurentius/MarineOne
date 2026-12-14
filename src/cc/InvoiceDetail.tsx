import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { BellRing, CreditCard, Download } from 'lucide-react';
import type { Payment } from '@/data/types';
import { useDb } from '@/ui/hooks';
import { Badge, Callout, Card, Field, KV, PageHeader, SimTag, Money } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { ok } from '@/ui/toast';
import { recordPayment, sendReminder } from '@/api/billing';
import { downloadDoc } from '@/pdf';
import { fmtDate, fmtDateTime, fmtIDR, fmtNum, fromLocalInput, toLocalInput } from '@/lib/format';
import { nowIso } from '@/lib/clock';
import { INVOICE_LABEL, INVOICE_TONE } from './Billing';
import { useCan, useCCActor, SwitchRoleHint } from './common';

export default function InvoiceDetail() {
  const { id = '' } = useParams();
  const db = useDb();
  const actor = useCCActor();
  const canBill = useCan('billing');
  const [payOpen, setPayOpen] = useState(false);
  const inv = db.invoices[id];
  if (!inv) return <Navigate to="/cc/billing" replace />;
  const job = db.jobs[inv.jobId];
  const c = db.customers[inv.customerId];
  const payments = Object.values(db.payments).filter((p) => p.invoiceId === inv.id);
  const outstanding = inv.total - inv.paidAmount;
  const closeToInvoiceH = job?.closedAt ? (Date.parse(inv.issuedAt) - Date.parse(job.closedAt)) / 3600_000 : undefined;

  return (
    <div>
      <PageHeader
        back="/cc/billing"
        eyebrow="A9 · Invoice"
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="num">{inv.invoiceNo}</span> <Badge tone={INVOICE_TONE[inv.status]}>{INVOICE_LABEL[inv.status]}</Badge>
          </span>
        }
        subtitle={`${c?.name} · Job ${inv.jobId}`}
        actions={
          <>
            <button className="btn btn-secondary" onClick={() => void downloadDoc('invoice', inv.jobId, inv.id)}>
              <Download className="h-3.5 w-3.5" /> Invoice PDF
            </button>
            {canBill ? (
              <>
                <button className="btn btn-secondary" disabled={inv.status === 'paid'} onClick={() => ok(() => sendReminder(actor, inv.id), 'Reminder sent to the customer portal (in-app notification)')}>
                  <BellRing className="h-3.5 w-3.5" /> Send reminder
                </button>
                <button className="btn btn-primary" disabled={inv.status === 'paid'} onClick={() => setPayOpen(true)}>
                  <CreditCard className="h-4 w-4" /> Record payment
                </button>
              </>
            ) : (
              <SwitchRoleHint perm="billing" />
            )}
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Card title="Charges" pad={false}>
            <table className="table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Unit price</th>
                  <th className="text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {inv.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{l.description}</td>
                    <td className="num text-right">
                      {fmtNum(l.qty)} {l.unit}
                    </td>
                    <td className="num text-right">{fmtIDR(l.unitPrice)}</td>
                    <td className="num text-right">{fmtIDR(l.amount)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={3} className="text-right text-ink-muted">
                    Subtotal
                  </td>
                  <td className="num text-right">{fmtIDR(inv.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right text-ink-muted">
                    VAT {Math.round(inv.taxRate * 100)}% (demo setting)
                  </td>
                  <td className="num text-right">{fmtIDR(inv.tax)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right font-semibold text-navy">
                    Total
                  </td>
                  <td className="text-right">
                    <Money value={inv.total} className="font-bold text-navy" />
                  </td>
                </tr>
              </tbody>
            </table>
          </Card>
          <Card title="Payments" pad={false}>
            {payments.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-ink-muted">No payments recorded.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Paid</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th>Recorded by</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap text-xs">{fmtDateTime(p.paidAt)}</td>
                      <td className="text-xs">{p.method}</td>
                      <td className="font-mono text-2xs">{p.reference}</td>
                      <td className="text-xs">{db.users[p.recordedBy]?.name ?? 'ERP Pranata (sim.)'}</td>
                      <td className="num text-right font-medium">{fmtIDR(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Summary">
            <KV
              items={[
                ['Issued', fmtDateTime(inv.issuedAt)],
                ['Due', fmtDate(inv.dueAt)],
                ['Outstanding', <Money value={outstanding} className="font-semibold" />],
                ['Paid', inv.paidAmount ? fmtIDR(inv.paidAmount) : '—'],
                ['Reminders', inv.remindersSent],
                ['Close → invoice', closeToInvoiceH !== undefined ? `${closeToInvoiceH < 1 ? '< 1' : fmtNum(closeToInvoiceH, 1)} h ${closeToInvoiceH <= 24 ? '(≤ 1 day ✓)' : '(> 1 day)'}` : 'Manual invoice (pre-pilot)'],
              ]}
            />
          </Card>
          <Card title="ERP Pranata & tax" actions={<SimTag />}>
            <KV
              items={[
                ['ERP reference', <span className="font-mono text-xs">{inv.erpRef}</span>],
                ['e-Faktur', <span className="font-mono text-xs">{inv.eFakturNo}</span>],
                ['Virtual account', <span className="font-mono text-xs">{inv.vaNumber}</span>],
              ]}
            />
            <Callout tone="danger" className="mt-3">
              Demo virtual account – <b>DO NOT PAY</b>. No real bank or ERP is connected.
            </Callout>
          </Card>
          {job && (
            <Card title="Job">
              <Link to={`/cc/orders/${job.id}`} className="num font-semibold text-ocean hover:underline">
                {job.id}
              </Link>
              <p className="text-xs text-ink-muted">
                Certificate {db.certificates[job.certificateId ?? '']?.certNo ?? '—'} · closed {job.closedAt ? fmtDateTime(job.closedAt) : '—'}
              </p>
            </Card>
          )}
        </div>
      </div>
      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} outstanding={outstanding} onSave={(p) => ok(() => recordPayment(actor, inv.id, p), 'Payment recorded')} vaRef={`VA-${inv.vaNumber.replace(/\s/g, '').slice(-6)}`} />
    </div>
  );
}

function PaymentModal({ open, onClose, outstanding, onSave, vaRef }: { open: boolean; onClose: () => void; outstanding: number; onSave: (p: { amount: number; method: Payment['method']; reference: string; paidAt: string }) => boolean; vaRef: string }) {
  const [amount, setAmount] = useState(String(outstanding));
  const [method, setMethod] = useState<Payment['method']>('Virtual Account');
  const [reference, setReference] = useState(`${vaRef}-${Date.now().toString().slice(-5)}`);
  const [paidAt, setPaidAt] = useState(toLocalInput(nowIso()));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record payment"
      subtitle={`Outstanding ${fmtIDR(outstanding)}`}
      size="sm"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => onSave({ amount: Number(amount), method, reference, paidAt: fromLocalInput(paidAt) }) && onClose()}>
            Save payment
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Amount (Rp)" required hint="Partial payments are allowed">
          <input type="number" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Method">
          <select className="select" value={method} onChange={(e) => setMethod(e.target.value as Payment['method'])}>
            <option value="Virtual Account">Virtual Account</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Giro">Giro</option>
          </select>
        </Field>
        <Field label="Reference" required>
          <input className="input font-mono" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label="Payment date (WIB)">
          <input type="datetime-local" className="input" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
