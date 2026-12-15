import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, ChevronRight, CircleAlert, CloudUpload, FileSignature, Send, Wand2 } from 'lucide-react';
import type { InspectionDraft } from '@/data/types';
import type { CheckItem } from '@/api/validation';
import { bunkerQuantity, lpgQuantity } from '@/data/forms';
import { enqueue, setLocalStatus, updateDraft, isOnline, useDevice } from '@/store/device';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { nowIso } from '@/lib/clock';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { Badge, Callout, ProgressBar } from '@/ui/kit';
import { ConfirmDialog } from '@/ui/Modal';
import { toast } from '@/ui/toast';
import { useDevUser, useWorkOrder, warnNotSavedOnDevice, type WorkOrderView } from './common';
import { EDITABLE, JobBar, JobScreen, MissingJob, NotStarted, SUBMITTED, useLocalEval } from './bits';

function fixLink(jobId: string, it: CheckItem): string | undefined {
  switch (it.target) {
    case 'checklist':
      return `/dev/jobs/${jobId}/safety`;
    case 'eir':
      return `/dev/jobs/${jobId}/eir`;
    case 'draft':
      return `/dev/jobs/${jobId}/draft`;
    case 'form':
      return `/dev/jobs/${jobId}/form/${it.key.replace('form-', '')}`;
    case 'evidence':
      return `/dev/jobs/${jobId}/evidence`;
    default:
      return undefined;
  }
}

export function draftFindings(view: WorkOrderView): string {
  const d = view.draft;
  const j = view.snap.job;
  const parts: string[] = [];
  if (d?.eir) {
    const e = d.eir;
    const dmg = e.damages.map((x, i) => `(${i + 1}) ${x.type.toLowerCase()} on ${x.locationLabel.toLowerCase()}, ${x.severity.toLowerCase()}${x.length ? `, approx. ${x.length}${x.width ? `×${x.width}` : ''} cm` : ''} – ${x.repair.toLowerCase()} recommended`);
    parts.push(`Container ${e.containerNo} (${e.size} ft ${e.type}, ISO ${e.isoCode}, seal ${e.seal}) inspected at ${e.location} on ${fmtDate(e.inspectedAt)}. Overall condition: ${e.overallCondition}; cleanliness: ${e.cleanliness.toLowerCase()}.`);
    parts.push(dmg.length ? `${dmg.length} damage record(s): ${dmg.join('; ')}.` : 'No damage observed.');
    if (e.remarks) parts.push(e.remarks);
  }
  if (d?.draftSurvey && view.snap.vessel) {
    const s = summarizeSurvey(view.snap.vessel, d.draftSurvey.stages, d.draftSurvey.operation, d.draftSurvey.blQuantity);
    if (s.cargo !== undefined) parts.push(`Draft survey (${d.draftSurvey.operation}) on ${view.snap.vessel.name}: initial and final stages calculated; cargo by draft survey ${fmtNum(s.cargo, 0)} MT${d.draftSurvey.blQuantity ? ` vs B/L ${fmtNum(d.draftSurvey.blQuantity)} MT (${s.blDifferencePct?.toFixed(2)}%)` : ''}. Hydrostatic values from the simulated demo table.`);
  }
  if (d?.forms.LPG) {
    const q = lpgQuantity(d.forms.LPG);
    if (Number.isFinite(q.mass)) parts.push(`LPG ${String(d.forms.LPG.operation ?? '').toLowerCase()}: ${q.measuredCount} tank(s) gauged, quantity transferred ${q.mass.toFixed(3)} t (simplified method)${Number.isFinite(q.diffPct) ? `, ship–shore difference ${q.diffPct.toFixed(2)}%` : ''}.`);
  }
  if (d?.forms.BUNKER) {
    const q = bunkerQuantity(d.forms.BUNKER);
    if (q.complete) parts.push(`Bunker delivered ${q.delivered.toFixed(3)} MT vs BDN ${fmtNum(q.bdn, 3)} MT (${q.diffPct.toFixed(2)}%, simplified method).`);
  }
  if (d?.forms.COAL) parts.push(`Loading supervised (${String(d.forms.COAL.loadingMethod ?? '').toLowerCase()}); ${d.forms.COAL.increments ?? '—'} increments sampled, samples sealed and dispatched to ${d.forms.COAL.labDestination ?? 'laboratory'}.`);
  if (!parts.length) parts.push(`${j.serviceCodes.join(', ')} survey performed at ${view.snap.locationName} according to the E-Instruction. Results recorded in the attached forms and evidence.`);
  return parts.join(' ');
}

export default function Submit() {
  const { id } = useParams();
  const view = useWorkOrder(id);
  const ev = useLocalEval(view);
  const user = useDevUser();
  const nav = useNavigate();
  const online = useDevice((s) => isOnline(s.state));
  const [confirm, setConfirm] = useState(false);
  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const top = <JobBar view={view} current="submit" items={ev?.items} />;
  if (view.status === 'assigned' || view.status === 'accepted')
    return (
      <JobScreen top={top}>
        <NotStarted view={view} />
      </JobScreen>
    );
  const editable = EDITABLE.includes(view.status);
  const d = view.draft;
  const items = ev?.items ?? [];
  const groups = Array.from(new Set(items.map((i) => i.group)));
  const failed = items.filter((i) => !i.ok);
  const blockingBeforeDecl = failed.filter((i) => i.key !== 'declaration');
  const pendingUploads = view.evidence.filter((e) => e.syncStatus === 'pending').length;
  const revisionNotes = j.qaComments.filter((c) => c.kind === 'revision');

  const setFindings = (text: string) => updateDraft(j.id, (x) => ({ ...x, findings: text }));
  const setDecl = (on: boolean) => updateDraft(j.id, (x) => ({ ...x, declaration: on ? { accepted: true, at: nowIso(), name: user.name } : undefined }));

  const submit = () => {
    if (!ev?.ok || !d) return;
    const at = nowIso();
    const payload: InspectionDraft = { ...d, declaration: d.declaration ?? { accepted: true, at, name: user.name }, updatedAt: at };
    const saved = enqueue('job.submit', j.id, { draft: payload, at }, view.status === 'revision' ? 'Resubmit report to QA/QC' : 'Submit report to QA/QC', Math.round(JSON.stringify(payload).length / 1024) + 1);
    setLocalStatus(j.id, j.labRequired ? 'lab_testing' : 'qa_review');
    nav(`/dev/jobs/${j.id}`);
    // the queue and the new local status are written together; confirm only once they are on the device
    void saved.then((ok) =>
      ok
        ? toast.success(view.status === 'revision' ? 'Report resubmitted' : 'Report submitted', online ? `QA/QC is notified${pendingUploads ? ` after ${pendingUploads} photo upload(s) complete` : ''}.` : 'Offline – the report and photos are queued and will be delivered automatically.')
        : warnNotSavedOnDevice('Report not saved on this device'),
    );
  };

  return (
    <JobScreen
      top={top}
      bar={
        editable && (
          <div className="border-t border-line bg-white/95 px-3 py-2.5 backdrop-blur sm:px-4">
            <div className="mx-auto flex max-w-[880px] items-center gap-3">
              <div className="min-w-0 flex-1">
                <ProgressBar value={ev?.percent ?? 0} tone={ev?.ok ? 'teal' : 'amber'} />
                <p className="mt-1 text-2xs text-ink-muted">{ev?.ok ? 'Ready to submit' : `${failed.length} item(s) still open – submission is blocked`}</p>
              </div>
              <button className="btn-primary btn-lg" disabled={!ev?.ok} onClick={() => setConfirm(true)}>
                <Send className="h-4 w-4" /> {view.status === 'revision' ? 'Resubmit' : 'Submit to QA/QC'}
              </button>
            </div>
          </div>
        )
      }
    >
      <div>
        <h1 className="page-title">{editable ? 'Review & submit' : 'Submitted report'}</h1>
        <p className="text-[13px] text-ink-muted">The same completeness rules are enforced again by the server and by QA/QC – incomplete reports cannot be submitted or approved.</p>
      </div>

      {view.status === 'revision' && revisionNotes.length > 0 && (
        <Callout tone="danger" icon={<AlertTriangle />} title={`QA/QC requested a revision (${j.revisionCount}×)`}>
          {revisionNotes.slice(-2).map((c) => (
            <p key={c.id}>
              “{c.text}” <span className="text-2xs">· {fmtDateTime(c.at)}</span>
            </p>
          ))}
        </Callout>
      )}
      {SUBMITTED.includes(view.status) && (
        <Callout tone="success" icon={<CheckCircle2 />} title="Submitted">
          {j.fieldSubmittedAt ? `Received by Command Center ${fmtDateTime(j.fieldSubmittedAt)}.` : 'Waiting in the sync queue – it is delivered automatically when the device is online.'}
        </Callout>
      )}
      {pendingUploads > 0 && editable && (
        <Callout tone="info" icon={<CloudUpload />}>
          {pendingUploads} photo(s) are still uploading. They are sent before the report, so QA/QC receives the complete package.
        </Callout>
      )}

      <section className="card">
        <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="card-title">Completeness check</h2>
          <span className={clsx('num text-sm font-semibold', ev?.ok ? 'text-teal-700' : 'text-amber-700')}>{ev?.percent ?? 0}%</span>
        </header>
        {groups.map((g) => (
          <div key={g} className="border-b border-line last:border-0">
            <p className="bg-canvas px-4 py-1.5 text-2xs font-semibold uppercase tracking-wide text-ink-muted">{g}</p>
            <ul>
              {items
                .filter((i) => i.group === g)
                .map((it) => {
                  const to = fixLink(j.id, it);
                  return (
                    <li key={it.key} className="flex items-start gap-2.5 px-4 py-2">
                      {it.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block text-[13px]', it.ok ? 'text-ink' : 'font-medium text-ink')}>{it.label}</span>
                        {it.detail && <span className={clsx('block text-xs', it.ok ? 'text-ink-muted' : 'text-amber-800')}>{it.detail}</span>}
                      </span>
                      {!it.ok && to && editable && (
                        <Link to={to} className="btn-ghost btn-sm shrink-0">
                          Fix <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </section>

      <section className="card p-4" id="findings">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="card-title">Findings & remarks</h2>
          {editable && (
            <button className="btn-ghost btn-sm" onClick={() => setFindings(draftFindings(view))}>
              <Wand2 className="h-3.5 w-3.5" /> Draft from recorded data
            </button>
          )}
        </div>
        <textarea className="textarea min-h-[120px]" disabled={!editable} value={d?.findings ?? ''} onChange={(e) => setFindings(e.target.value)} placeholder="Summarise the inspection result, observations and recommendations (min. 15 characters)" />
        <p className="mt-1 text-2xs text-ink-muted">“Draft from recorded data” composes text from the EIR, calculations and forms – review and edit before submitting.</p>
      </section>

      <section className={clsx('card p-4', d?.declaration?.accepted && 'border-teal-200')}>
        <label className={clsx('flex items-start gap-3', editable && 'cursor-pointer')}>
          <input type="checkbox" className="mt-1 h-4 w-4" disabled={!editable || blockingBeforeDecl.length > 0} checked={!!d?.declaration?.accepted} onChange={(e) => setDecl(e.target.checked)} />
          <span>
            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-navy">
              <FileSignature className="h-4 w-4" /> Surveyor declaration
            </span>
            <span className="mt-0.5 block text-[13px] text-ink-soft">I, {user.name}, declare that this report reflects the inspection I performed at the recorded location and time, and that the photographic evidence has not been altered other than annotations.</span>
            {d?.declaration?.accepted && <span className="mt-1 block text-2xs text-teal-700">Signed electronically {fmtDateTime(d.declaration.at)}</span>}
            {editable && blockingBeforeDecl.length > 0 && <span className="mt-1 block text-2xs text-amber-700">Available once all other items are complete.</span>}
          </span>
        </label>
      </section>

      {d?.declaration?.accepted && SUBMITTED.includes(view.status) && <Badge tone="teal">Declaration signed by {d.declaration.name}</Badge>}

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={view.status === 'revision' ? 'Resubmit report?' : 'Submit report to QA/QC?'}
        body={
          <>
            <p>
              {j.id} · {view.evidence.length} evidence item(s){d?.eir ? ` · ${d.eir.damages.length} damage record(s)` : ''}.
            </p>
            <p className="mt-1">After submission the data is locked on the device unless QA/QC requests a revision.{!online && ' The device is offline – it will be delivered automatically.'}</p>
          </>
        }
        confirmLabel={view.status === 'revision' ? 'Resubmit' : 'Submit'}
        onConfirm={submit}
      />
    </JobScreen>
  );
}
