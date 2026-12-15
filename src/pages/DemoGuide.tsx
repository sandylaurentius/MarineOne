import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Check, Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import type { AppKey, ServerDB } from '@/data/types';
import { useDb, useMediaQuery } from '@/ui/hooks';
import { login } from '@/store/session';
import { BrandLockup } from '@/ui/Logo';
import { ResetDemoButton } from '@/ui/ResetDemo';
import { Badge, StatusBadge } from '@/ui/kit';
import { requiredEvidence } from '@/api/validation';
import { LangToggle } from '@/i18n/LangToggle';

interface Step {
  app: 'SIM' | 'CC' | 'DEV';
  who: string;
  title: string;
  detail: string;
  route: string;
  done: boolean;
}

const APP_KEY: Record<Step['app'], AppKey> = { SIM: 'sim', CC: 'cc', DEV: 'dev' };
const APP_TONE: Record<Step['app'], string> = { SIM: 'bg-teal-50 text-teal-700', CC: 'bg-navy-50 text-navy-600', DEV: 'bg-ocean-50 text-ocean-700' };

function featuredSteps(db: ServerDB): Step[] {
  const jid = db.meta.trackedJobId;
  const j = db.jobs[jid];
  const ins = db.inspections[jid];
  const sv = j?.surveyorId ?? 'u-sv-budi';
  const ev = Object.values(db.evidence).filter((e) => e.jobId === jid && !e.deleted).length;
  const need = j ? Object.values(requiredEvidence(j.serviceCodes.map((c) => db.services[c]).filter(Boolean))).reduce((s, n) => s + (n ?? 0), 0) : 99;
  return [
    { app: 'SIM', who: 'u-cus-nsl', title: 'Submit the container survey request', detail: `Request service → “Fill featured demo order” (MV Nusantara Star, container DEMU 123456-7, Tanjung Priok). The order receives Job ID ${jid}.`, route: j ? `/sim/jobs/${jid}` : '/sim/request', done: !!j },
    { app: 'CC', who: 'u-ops-01', title: 'Review the new order in the Order Hub', detail: 'Customer, vessel and container are captured once; the price comes from the configurable per-box tariff.', route: j ? `/cc/orders/${jid}` : '/cc/orders', done: !!j?.confirmedAt },
    { app: 'CC', who: 'u-ops-01', title: 'Confirm the order', detail: 'Check the ERP classification (Bidang Jasa → ERP Order Type, Kelompok and Objek Komoditi ERP). Confirmation issues the digital work order and opens the order in eProject and ERP (simulated).', route: `/cc/orders/${jid}`, done: !!j?.confirmedAt },
    { app: 'CC', who: 'u-ops-01', title: 'Dispatch a qualified surveyor within 2 hours', detail: 'Only surveyors with the competency and a valid certification can be assigned; the list is sorted by warnings, active jobs and distance, with the SLA countdown.', route: `/cc/dispatch?job=${jid}`, done: !!j?.assignedAt },
    { app: 'DEV', who: sv, title: 'Receive the assignment on DEV', detail: 'The work order appears on the surveyor’s phone or tablet immediately (open the device preview below).', route: '/dev', done: !!j?.acceptedAt },
    { app: 'DEV', who: sv, title: 'Read the E-Instruction and accept', detail: 'Scope, SOP reference, required evidence and contacts.', route: `/dev/jobs/${jid}`, done: !!j?.acceptedAt },
    { app: 'DEV', who: sv, title: 'Complete the safety checklist and check in', detail: 'Start stays blocked until every item is confirmed. Away from the port, a clearly labelled simulated position is used.', route: `/dev/jobs/${jid}/safety`, done: !!j?.startedAt },
    { app: 'DEV', who: sv, title: 'Record the Digital Container EIR', detail: 'Container number (ISO 6346 format check), seal, size/type and ISO code.', route: `/dev/jobs/${jid}/eir`, done: !!ins?.eir || !!j?.fieldSubmittedAt },
    { app: 'DEV', who: sv, title: 'Mark damage on the container diagram', detail: 'Tap a panel (front, sides, roof, floor, doors, corner posts, understructure), set type, severity and size, add a photo.', route: `/dev/jobs/${jid}/eir`, done: (ins?.eir?.damages.length ?? 0) > 0 },
    { app: 'DEV', who: sv, title: 'Capture geo-tagged, annotated evidence', detail: 'Camera, gallery or sample image; tap to annotate; each photo is stamped with time, position source and a SHA-256 hash.', route: `/dev/jobs/${jid}/evidence`, done: ev >= need },
    { app: 'DEV', who: sv, title: 'Optional: work offline and watch the sync queue', detail: 'Sync centre → simulate offline. Work continues; queued items upload in order when the connection returns.', route: '/dev/sync', done: !!j?.fieldSubmittedAt },
    { app: 'CC', who: 'u-ops-01', title: 'Follow live progress in Survey Operations', detail: 'Check-in, checklist, EIR, damages and evidence appear as the DEV app syncs.', route: `/cc/operations/${jid}`, done: !!j?.fieldSubmittedAt },
    { app: 'DEV', who: sv, title: 'Submit with validation', detail: 'Missing mandatory items are listed with a “Fix” link; the declaration unlocks when everything passes.', route: `/dev/jobs/${jid}/submit`, done: !!j?.fieldSubmittedAt },
    { app: 'CC', who: 'u-qa-01', title: 'QA/QC review with the evidence gate', detail: 'Approval is blocked while mandatory evidence is incomplete (try MO-2027-000117). Request a revision or approve.', route: `/cc/qa/${jid}`, done: !!j?.approvedAt },
    { app: 'CC', who: 'u-qa-01', title: 'Approve → e-Certificate with QR verification', detail: 'The certificate PDF carries the SUCOFINDO brand, Job ID, QR code and a demo watermark.', route: `/cc/qa/${jid}`, done: !!j?.certifiedAt },
    { app: 'SIM', who: 'u-cus-nsl', title: 'Customer sees “Certificate Issued”', detail: 'The tracking timeline updates in real time; only QA-approved documents are visible to the customer.', route: `/sim/jobs/${jid}`, done: !!j?.certifiedAt },
    { app: 'SIM', who: 'u-cus-nsl', title: 'Download the certificate and verify the QR', detail: 'Documents & invoices → download; the QR opens the verification page.', route: '/sim/documents', done: !!j?.certifiedAt },
    { app: 'CC', who: 'u-ops-01', title: 'Close the job → invoice issued automatically', detail: 'Closing generates the invoice, virtual account (demo) and ERP posting (simulated) – target ≤ 1 day.', route: `/cc/orders/${jid}`, done: !!j?.closedAt },
    { app: 'CC', who: 'u-fin-01', title: 'Finance reviews the invoice', detail: 'Invoice lines from the quoted tariff, e-Faktur reference and payment recording.', route: j?.invoiceId ? `/cc/billing/${j.invoiceId}` : '/cc/billing', done: !!j?.invoicedAt },
    { app: 'SIM', who: 'u-cus-nsl', title: 'Customer downloads the invoice', detail: 'Documents & invoices → Invoices → PDF. The virtual account is marked “DEMO – DO NOT PAY”.', route: '/sim/documents?tab=invoices', done: !!j?.invoicedAt },
  ];
}

function draftSteps(db: ServerDB): Step[] {
  const jid = db.meta.draftDemoJobId;
  const j = db.jobs[jid];
  const ds = db.inspections[jid]?.draftSurvey;
  const fin = ds?.stages.find((s) => s.stage === 'final');
  const sv = j?.surveyorId ?? 'u-sv-agus';
  return [
    { app: 'DEV', who: sv, title: `Open ${jid} – coal sampling + draft survey`, detail: 'MV Borneo Pride at Taboneo anchorage, B/L 50,250 MT. Initial and intermediate stages are already recorded.', route: `/dev/jobs/${jid}`, done: !!j && j.status !== 'accepted' },
    { app: 'DEV', who: sv, title: 'Add the final stage', detail: 'Draft survey → “+ Final”. Deductibles are copied from the previous stage; ballast starts at zero.', route: `/dev/jobs/${jid}/draft`, done: !!fin || !!j?.fieldSubmittedAt },
    { app: 'DEV', who: sv, title: 'Read drafts with the simulated AI assistant – then verify', detail: 'Pick a draft-mark photo; the suggestion is labelled simulated and must be checked against the marks before use.', route: `/dev/jobs/${jid}/draft`, done: !!fin?.aiAssisted || !!j?.fieldSubmittedAt },
    { app: 'DEV', who: sv, title: 'Review the calculation steps', detail: 'Perpendicular, trim and density corrections, constant compared with vessel history, B/L difference (simulated hydrostatics).', route: `/dev/jobs/${jid}/draft`, done: !!j?.fieldSubmittedAt },
    { app: 'DEV', who: sv, title: 'Complete sampling and submit', detail: 'The sample is registered by API to the SIMLAB analysis request opened at confirmation (simulated); the job moves to Laboratory Testing.', route: `/dev/jobs/${jid}/submit`, done: !!j?.fieldSubmittedAt },
    { app: 'CC', who: 'u-ops-03', title: 'Print the ROI and record the wet-ink signatures', detail: 'Report of Inspection – not signed electronically (no TTE). Print it, tick each party’s wet signature as the signed copy comes back, upload its scan and confirm.', route: `/cc/operations?tab=export&roi=ROI-${jid}`, done: db.exportDocs[`ROI-${jid}`]?.status === 'signed' },
    { app: 'CC', who: 'u-lab-01', title: 'Laboratory: follow SIMLAB progress until the COA arrives', detail: 'Analysis, verification and the COA happen in SIMLAB. Use the labelled demo control to play the SIMLAB updates; the COA and results then join the draft-survey quantity under the same Job ID.', route: `/cc/lab?job=${jid}`, done: !!j?.labCompletedAt },
    { app: 'CC', who: 'u-qa-01', title: 'QA/QC consolidates the documents and approves', detail: 'Field report (DEV) + COA (SIMLAB) are checked in one customer document package; approval issues the e-Certificate, releases the package to the SIM portal and submits the LS to INATRADE (simulated).', route: `/cc/qa/${jid}`, done: !!j?.certifiedAt },
    { app: 'CC', who: 'u-exec-01', title: 'Management view', detail: 'Executive dashboard, operations map and vessel history reflect the completed survey.', route: '/cc/dashboard', done: !!j?.closedAt },
  ];
}

function StepList({ steps, start = 1 }: { steps: Step[]; start?: number }) {
  const db = useDb();
  const nav = useNavigate();
  const next = steps.findIndex((s) => !s.done);
  const go = (s: Step) => {
    login(APP_KEY[s.app], s.who);
    nav(s.route);
  };
  return (
    <ol className="divide-y divide-line">
      {steps.map((s, i) => (
        <li key={i} className={clsx('flex items-start gap-3 px-4 py-3', i === next && 'bg-ocean-50/50')}>
          <span className={clsx('mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold', s.done ? 'bg-teal-500 text-white' : i === next ? 'bg-ocean text-white' : 'bg-slate-100 text-ink-muted')}>{s.done ? <Check className="h-4 w-4" /> : start + i}</span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className={clsx('rounded px-1.5 py-0.5 font-mono text-[10px] font-bold', APP_TONE[s.app])}>{s.app}</span>
              <span className="text-[13px] font-semibold text-ink">{s.title}</span>
              {i === next && <Badge tone="ocean">Next</Badge>}
            </p>
            <p className="mt-0.5 text-xs text-ink-soft">{s.detail}</p>
            <p className="mt-0.5 text-2xs text-ink-muted">As {db.users[s.who]?.name ?? s.who}</p>
          </div>
          <button className={clsx('btn-sm shrink-0', i === next ? 'btn-primary' : 'btn-secondary')} onClick={() => go(s)}>
            Go <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </li>
      ))}
    </ol>
  );
}

function setFrameSession(frame: string, userId: string) {
  try {
    localStorage.setItem(`mo.session.dev@${frame}`, userId);
  } catch {
    /* ignore */
  }
}

function DeviceFrame({ frame, w, h, scale, label, icon, nonce }: { frame: string; w: number; h: number; scale: number; label: string; icon: React.ReactNode; nonce: number }) {
  const src = `${window.location.pathname}?frame=${frame}#/dev`;
  return (
    <figure>
      <figcaption className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
        {icon} {label} · {w}×{h}
      </figcaption>
      <div className="overflow-hidden rounded-[18px] border-[6px] border-navy bg-white shadow-pop" style={{ width: w * scale + 12, height: h * scale + 12 }}>
        <iframe key={nonce} title={label} src={src} style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: '0 0', border: 0 }} />
      </div>
    </figure>
  );
}

export default function DemoGuide() {
  const db = useDb();
  const wide = useMediaQuery('(min-width: 1280px)');
  const [nonce, setNonce] = useState(0);
  const featured = db.jobs[db.meta.trackedJobId];
  const draft = db.jobs[db.meta.draftDemoJobId];
  const fSteps = featuredSteps(db);
  const dSteps = draftSteps(db);
  const signIn = (uid: string) => {
    setFrameSession('phone', uid);
    setFrameSession('tablet', uid);
    setNonce((n) => n + 1);
  };

  return (
    <div className="min-h-full bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <BrandLockup app="Demo guide" />
          <div className="flex items-center gap-2">
            <LangToggle />
            <Link to="/" className="btn btn-ghost">
              Entry page
            </Link>
            <ResetDemoButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-6">
        <h1 className="page-title">Board demonstration script</h1>
        <p className="mt-1 max-w-3xl text-[13px] text-ink-muted">
          Each “Go” button signs in as the right demo persona and opens the right screen. Steps tick automatically from the live data, so the script always shows where the demo stands. All data stays in this browser; integrations are simulated.
        </p>

        <section className="card mt-5">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 className="card-title">Scenario 1 · Container condition survey, end to end</h2>
              <p className="text-2xs text-ink-muted">
                {db.meta.trackedJobId} · MV Nusantara Star · DEMU 123456-7 · Nusantara Shipping Logistics (Demo) · {fSteps.filter((s) => s.done).length}/{fSteps.length} steps
              </p>
            </div>
            {featured ? <StatusBadge status={featured.status} /> : <Badge tone="amber">Not submitted yet (clean start)</Badge>}
          </header>
          <StepList steps={fSteps} />
        </section>

        <section className="card mt-5">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 className="card-title">Scenario 2 · Draft survey + coal quality (I-Marine evolution)</h2>
              <p className="text-2xs text-ink-muted">
                {db.meta.draftDemoJobId} · MV Borneo Pride · Taboneo anchorage · {dSteps.filter((s) => s.done).length}/{dSteps.length} steps
              </p>
            </div>
            {draft && <StatusBadge status={draft.status} />}
          </header>
          <StepList steps={dSteps} />
        </section>

        <section className="card mt-5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="card-title">DEV device preview</h2>
              <p className="text-2xs text-ink-muted">The field app at phone and tablet size, live on the same demo data. Previews keep their own sign-in.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-secondary btn-sm" onClick={() => signIn('u-sv-budi')}>
                Sign in as Budi (container)
              </button>
              <button className="btn-secondary btn-sm" onClick={() => signIn('u-sv-agus')}>
                Sign in as Agus (draft)
              </button>
              <button className="btn-ghost btn-sm" onClick={() => setNonce((n) => n + 1)}>
                <RefreshCw className="h-3.5 w-3.5" /> Reload
              </button>
            </div>
          </div>
          <div className="scroll-thin mt-4 flex flex-wrap items-start gap-6 overflow-x-auto">
            <DeviceFrame frame="phone" w={390} h={844} scale={wide ? 0.68 : 0.6} label="Phone" icon={<Smartphone className="h-3.5 w-3.5" />} nonce={nonce} />
            <DeviceFrame frame="tablet" w={1024} h={768} scale={wide ? 0.68 : 0.55} label="Tablet landscape" icon={<Tablet className="h-3.5 w-3.5" />} nonce={nonce} />
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-2xs text-ink-muted">
            <Monitor className="h-3 w-3" /> For a full-size field demo, open the DEV app on a phone or tablet, or use your browser’s device toolbar.
          </p>
        </section>
      </main>
    </div>
  );
}
