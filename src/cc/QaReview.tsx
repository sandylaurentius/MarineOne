import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { CheckCircle2, CircleDashed, Clock, FileCheck2, Lock, MessageSquare, PackageCheck, RotateCcw, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { useDb } from '@/ui/hooks';
import { Badge, Callout, Card, PageHeader, ProgressBar, StatusBadge } from '@/ui/kit';
import { ConfirmDialog } from '@/ui/Modal';
import { act, ok } from '@/ui/toast';
import { FieldDataPanel, ValidationList } from '@/ui/FieldData';
import { DocList, jobDocuments } from '@/ui/DocList';
import { customerPackage, qaApprove, qaComment, qaEvaluation, qaRequestRevision, type PackageItem } from '@/api/qa';
import { closeJob } from '@/api/jobs';
import { fmtDateTime } from '@/lib/format';
import { svcNames } from '@/ui/jobBits';
import { useCan, useCCActor, SwitchRoleHint } from './common';

export default function QaReview() {
  const { id = '' } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const actor = useCCActor();
  const canQa = useCan('qa');
  const canClose = useCan('close');
  const canComment = useCan('operations');
  const [revOpen, setRevOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [comment, setComment] = useState('');
  const job = db.jobs[id];
  if (!job) return <Navigate to="/cc/qa" replace />;
  const ev = qaEvaluation(db, job.id);
  const inReview = job.status === 'qa_review';
  const docs = jobDocuments(db, job);
  const pkg = customerPackage(db, job);
  const legacy = job.source === 'eproject' && !ev.ok;

  return (
    <div>
      <PageHeader
        back="/cc/qa"
        eyebrow="A8 · QA/QC technical review"
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="num">{job.id}</span> <StatusBadge status={job.status} />
          </span>
        }
        subtitle={`${svcNames(db, job)} · ${db.vessels[job.vesselId]?.name} · surveyor ${db.users[job.surveyorId ?? '']?.name ?? '—'}`}
        actions={
          <>
            <Link to={`/cc/orders/${job.id}`} className="btn btn-secondary">
              Job overview
            </Link>
            {inReview &&
              (canQa ? (
                <>
                  <button className="btn btn-danger-outline" onClick={() => setRevOpen(true)}>
                    <RotateCcw className="h-3.5 w-3.5" /> Request revision
                  </button>
                  <button
                    className={clsx('btn', ev.ok ? 'btn-teal' : 'btn-secondary border-red-300 text-red-700')}
                    onClick={() => {
                      if (ev.ok) setApproveOpen(true);
                      else act(() => qaApprove(actor, job.id, ''));
                    }}
                    title={ev.ok ? 'Approve and issue the e-Certificate' : 'Blocked: mandatory evidence or data incomplete'}
                  >
                    {ev.ok ? <ShieldCheck className="h-4 w-4" /> : <Lock className="h-4 w-4" />} Approve & issue e-Certificate
                  </button>
                </>
              ) : (
                <SwitchRoleHint perm="qa" />
              ))}
            {job.status === 'certified' &&
              (canClose ? (
                <button
                  className="btn btn-teal"
                  onClick={() => {
                    const inv = act(() => closeJob(actor, job.id), (i) => `Job closed – invoice ${i.invoiceNo} issued`);
                    if (inv) nav(`/cc/billing/${inv.id}`);
                  }}
                >
                  <CheckCircle2 className="h-4 w-4" /> Close job & issue invoice
                </button>
              ) : (
                <SwitchRoleHint perm="close" />
              ))}
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {!inReview && (
            <Callout tone={job.status === 'certified' || job.status === 'closed' ? 'success' : 'info'} icon={<FileCheck2 />} title={job.status === 'certified' || job.status === 'closed' ? `Approved ${fmtDateTime(job.approvedAt)} – e-Certificate ${db.certificates[job.certificateId ?? '']?.certNo ?? ''}` : `This job is "${job.status.replace('_', ' ')}"`}>
              {job.status === 'revision' ? 'Returned to the surveyor; it re-enters the queue when resubmitted from DEV.' : job.status === 'lab_testing' ? 'Waiting for the SIMLAB Certificate of Analysis before review.' : null}
            </Callout>
          )}
          <FieldDataPanel db={db} job={job} />
        </div>
        <div className="space-y-4 xl:sticky xl:top-[72px] xl:self-start">
          <Card title="Approval gate" subtitle="Mandatory data & evidence rules, enforced on approval">
            <div className="mb-3 flex items-center gap-3">
              <ProgressBar value={ev.percent} tone={ev.ok ? 'teal' : 'red'} className="flex-1" height={8} />
              <span className="num font-heading text-lg font-semibold text-navy">{ev.percent}%</span>
            </div>
            {ev.ok ? (
              <Callout tone="success" icon={<ShieldCheck />} title="All mandatory items complete" className="mb-3">
                The report can be approved.
              </Callout>
            ) : (
              <Callout tone="danger" icon={<ShieldAlert />} title="Approval blocked – mandatory evidence incomplete" className="mb-3">
                {ev.failed.length} item(s) failing. Request a revision so the surveyor can complete them in DEV.
                {legacy && <span className="mt-1 block text-2xs">Legacy upload from eProject (transition period) – DEV evidence rules were not applied at capture.</span>}
              </Callout>
            )}
            <ValidationList items={ev.items} />
          </Card>
          <Card title="Customer document package" subtitle="Consolidated here – approval releases the reports and the e-Certificate to the SIM portal together" actions={<PackageCheck className="h-4 w-4 text-ink-muted" />}>
            <ul className="space-y-2.5">
              {pkg.map((d) => (
                <PackageRow key={d.key} d={d} />
              ))}
            </ul>
            <p className="mt-3 border-t border-line pt-2 text-2xs text-ink-muted">Export documents (LS/LHV) and the wet-signed ROI are internal; they are listed under Documents.</p>
          </Card>
          <Card title="Review notes" subtitle="Visible to operations and the surveyor">
            <ul className="mb-3 space-y-2">
              {job.qaComments.length === 0 && <li className="text-xs text-ink-muted">No notes yet.</li>}
              {job.qaComments.map((q) => (
                <li key={q.id} className="rounded-md border border-line px-2.5 py-2 text-xs">
                  <div className="mb-0.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{db.users[q.by]?.name ?? q.by}</span>
                    <Badge tone={q.kind === 'revision' ? 'red' : q.kind === 'approval' ? 'teal' : 'gray'}>{q.kind}</Badge>
                  </div>
                  <p className="text-ink-soft">{q.text}</p>
                  <p className="mt-0.5 text-2xs text-ink-muted">{fmtDateTime(q.at)}</p>
                </li>
              ))}
            </ul>
            {canComment ? (
              <div className="flex gap-2">
                <input className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a review note…" onKeyDown={(e) => e.key === 'Enter' && comment.trim() && ok(() => qaComment(actor, job.id, comment), 'Note added') && setComment('')} />
                <button className="btn btn-secondary" disabled={!comment.trim()} onClick={() => ok(() => qaComment(actor, job.id, comment), 'Note added') && setComment('')} aria-label="Add note">
                  <MessageSquare className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <SwitchRoleHint perm="operations" compact />
            )}
          </Card>
          <Card title="Documents">
            <DocList docs={docs} jobId={job.id} />
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={revOpen}
        onClose={() => setRevOpen(false)}
        title={`Request revision – ${job.id}`}
        tone="danger"
        confirmLabel="Return to surveyor"
        body="The job returns to the surveyor's DEV app with your comment. The customer sees that additional checks are in progress."
        prompt="What must be corrected?"
        promptPlaceholder={ev.failed.length ? `e.g. ${ev.failed.map((f) => f.label).slice(0, 2).join('; ')}` : 'Describe the correction'}
        minLength={10}
        onConfirm={(text) => ok(() => qaRequestRevision(actor, job.id, text), `Revision requested – ${job.id} returned to DEV`)}
      />
      <ConfirmDialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        title={`Approve ${job.id}?`}
        tone="teal"
        confirmLabel="Approve & issue e-Certificate"
        body="Approval issues the e-Certificate (simulated e-Certificate system), releases approved documents to the customer portal and records the vessel history."
        prompt="Approval note (optional)"
        promptPlaceholder="Technical review completed. Results, calculations and evidence verified."
        onConfirm={(note) => {
          const cert = act(() => qaApprove(actor, job.id, note), (c) => `e-Certificate ${c.certNo} issued`);
          return !!cert;
        }}
      />
    </div>
  );
}

function PackageRow({ d }: { d: PackageItem }) {
  const icon = {
    ready: <CheckCircle2 className="h-4 w-4 text-teal-600" />,
    waiting: <Clock className="h-4 w-4 text-amber-600" />,
    later: <CircleDashed className="h-4 w-4 text-slate-400" />,
    missing: <XCircle className="h-4 w-4 text-red-600" />,
  }[d.state];
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-medium text-ink">
          {d.label} <Badge tone={d.released ? 'teal' : 'gray'}>{d.source}</Badge>
        </p>
        <p className="text-2xs text-ink-muted">
          {d.number && <span className="num">{d.number} · </span>}
          {d.note}
        </p>
      </div>
    </li>
  );
}
