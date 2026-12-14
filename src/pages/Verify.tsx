import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, Info, SearchCheck, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ServerDB } from '@/data/types';
import { useDb } from '@/ui/hooks';
import { BrandLockup } from '@/ui/Logo';
import { KV } from '@/ui/kit';
import { fmtDateTime, fmtIDR } from '@/lib/format';
import { LangToggle } from '@/i18n/LangToggle';

type Result = { ok: boolean; kind: string; title: string; items: [string, string][]; note?: string } | null;

function lookup(db: ServerDB, raw: string): Result {
  const code = raw.trim().toUpperCase();
  if (!code) return null;
  const cert = Object.values(db.certificates).find((c) => c.verificationCode.toUpperCase() === code || c.certNo.toUpperCase() === code);
  if (cert) {
    const job = db.jobs[cert.jobId];
    const valid = cert.status === 'valid';
    return {
      ok: valid,
      kind: 'e-Certificate',
      title: valid ? 'Certificate is authentic and valid' : 'Certificate has been revoked',
      items: [
        ['Certificate no.', cert.certNo],
        ['Title', cert.title],
        ['Job ID', cert.jobId],
        ['Vessel', job ? db.vessels[job.vesselId]?.name ?? '—' : '—'],
        ['Issued to', job ? db.customers[job.customerId]?.name ?? '—' : '—'],
        ['Issued', fmtDateTime(cert.issuedAt)],
        ['e-Certificate ref.', `${cert.eCertRef} (simulated registry)`],
      ],
    };
  }
  // Invoices are verified by their invoice number (the legacy "INV-" prefix is still accepted).
  const invNo = code.replace(/^INV-(?=INV\/)/, '');
  const invoice = Object.values(db.invoices).find((i) => i.invoiceNo.toUpperCase() === invNo);
  const m = invoice ? (['', 'INV', invNo] as const) : code.match(/^(WO|RPT|COA)-(.+)$/);
  if (m) {
    const [, kind, rest] = m;
    if (kind === 'INV') {
      const inv = invoice;
      if (inv)
        return {
          ok: true,
          kind: 'Invoice',
          title: 'Invoice is genuine',
          items: [
            ['Invoice no.', inv.invoiceNo],
            ['Job ID', inv.jobId],
            ['Issued', fmtDateTime(inv.issuedAt)],
            ['Total (incl. VAT)', fmtIDR(inv.total)],
            ['Status', inv.status.replace('_', ' ')],
            ['Virtual account', `${inv.vaNumber} – DEMO, DO NOT PAY`],
          ],
        };
    } else {
      const jobId = rest.replace(/-DS$/, '');
      const job = db.jobs[jobId];
      if (job) {
        if (kind === 'WO')
          return { ok: !!job.workOrderNo, kind: 'Work order', title: job.workOrderNo ? 'Work order is registered' : 'No work order issued for this job', items: [['Job ID', job.id], ['Work order', job.workOrderNo ?? '—'], ['Vessel', db.vessels[job.vesselId]?.name ?? '—'], ['Confirmed', fmtDateTime(job.confirmedAt)]] };
        if (kind === 'COA') {
          const s = Object.values(db.labSamples).find((x) => x.jobId === job.id);
          return { ok: s?.status === 'coa_issued', kind: 'Certificate of Analysis', title: s?.status === 'coa_issued' ? 'COA is registered in SIMLAB (simulated)' : 'COA not issued yet', items: [['Job ID', job.id], ['COA no.', s?.coaNo ?? '—'], ['Sample', s?.sampleNo ?? '—'], ['Issued', fmtDateTime(s?.coaIssuedAt)]] };
        }
        const approved = !!job.approvedAt;
        return { ok: approved, kind: 'Survey report', title: approved ? 'Report approved by QA/QC' : 'Report not yet approved – draft only', items: [['Job ID', job.id], ['Vessel', db.vessels[job.vesselId]?.name ?? '—'], ['QA/QC approval', fmtDateTime(job.approvedAt)], ['Status', job.status.replace('_', ' ')]] };
      }
    }
  }
  return { ok: false, kind: 'Unknown', title: 'No document found for this code', items: [['Code', code]], note: 'Check the code printed under the QR on the document. Codes are not case-sensitive.' };
}

export default function Verify() {
  const { code = '' } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const [input, setInput] = useState(code);
  const res = lookup(db, code);
  const sample = Object.values(db.certificates).find((c) => c.status === 'valid');

  return (
    <div className="min-h-full bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-3">
          <BrandLockup app="Document verification" />
          <div className="flex items-center gap-3">
            <LangToggle />
            <Link to="/" className="text-xs font-semibold text-ocean hover:underline">
              Marine One home
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="page-title">Verify a Marine One document</h1>
        <p className="mt-1 text-[13px] text-ink-muted">Scan the QR code on a certificate, report, COA or invoice – or type the verification code printed beside it.</p>
        <form
          className="mt-4 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            nav(`/verify/${encodeURIComponent(input.trim())}`);
          }}
        >
          <input className="input min-w-0 flex-1 font-mono uppercase" value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. 7F3A-91C2-0B4D or INV/MO/2027/12/00042" aria-label="Verification code" />
          <button className="btn btn-primary" type="submit" disabled={!input.trim()}>
            <SearchCheck className="h-4 w-4" /> Verify
          </button>
        </form>
        {sample && !code && (
          <p className="mt-2 text-2xs text-ink-muted">
            Try a demo certificate:{' '}
            <button className="font-mono text-ocean hover:underline" onClick={() => { setInput(sample.verificationCode); nav(`/verify/${sample.verificationCode}`); }}>
              {sample.verificationCode}
            </button>
          </p>
        )}
        {res && (
          <section className={`card mt-6 overflow-hidden ${res.ok ? 'border-teal-300' : 'border-red-200'}`}>
            <div className={`flex items-center gap-3 px-5 py-4 ${res.ok ? 'bg-teal-50' : 'bg-red-50'}`}>
              {res.ok ? <ShieldCheck className="h-8 w-8 text-teal-600" /> : <ShieldAlert className="h-8 w-8 text-red-600" />}
              <div>
                <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">{res.kind}</p>
                <h2 className="font-heading text-lg font-semibold text-navy">{res.title}</h2>
              </div>
              {res.ok && <BadgeCheck className="ml-auto h-6 w-6 text-teal-600" />}
            </div>
            <div className="p-5">
              <KV items={res.items} />
              {res.note && <p className="mt-3 text-xs text-ink-muted">{res.note}</p>}
            </div>
          </section>
        )}
        <div className="mt-6 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Demonstration: verification checks the Marine One demo database stored in <b>this browser</b>. A QR code scanned on another device opens this page there, but that device has its own demo data. In production the lookup would query the e-Certificate registry.
          </p>
        </div>
      </main>
    </div>
  );
}
