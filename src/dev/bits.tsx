/**
 * Shared DEV job-screen building blocks: step navigation, local validation,
 * persistent action bar and the tablet split-screen container.
 */
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, Check, ChevronLeft, CloudUpload, Lock, Save, Send } from 'lucide-react';
import type { JobStatus, Service, ServiceCode } from '@/data/types';
import { useStore } from '@/store/db';
import { isOnline, saveDraftToServer, useDevice } from '@/store/device';
import { evaluateJob, type CheckItem } from '@/api/validation';
import { useMediaQuery } from '@/ui/hooks';
import { StatusBadge, EmptyState } from '@/ui/kit';
import { toast } from '@/ui/toast';
import { warnNotSavedOnDevice, type WorkOrderView } from './common';
import { ClipboardX } from 'lucide-react';

export const EDITABLE: JobStatus[] = ['in_progress', 'revision'];
export const SUBMITTED: JobStatus[] = ['qa_review', 'lab_testing', 'certified', 'closed'];

export function useServices(): Record<string, Service> {
  return useStore((s) => s.db?.services ?? {}) as Record<string, Service>;
}

export function servicesOf(services: Record<string, Service>, codes: ServiceCode[]): Service[] {
  return codes.map((c) => services[c]).filter(Boolean);
}

/** Validation computed on the device from the local draft and local evidence (works offline). */
export function useLocalEval(view: WorkOrderView | undefined) {
  const services = useServices();
  return useMemo(() => {
    if (!view) return undefined;
    const d = view.draft;
    return evaluateJob({
      job: view.snap.job,
      services: servicesOf(services, view.snap.job.serviceCodes),
      vessel: view.snap.vessel,
      checklist: d?.checklist,
      checkIn: d?.checkIn,
      eir: d?.eir,
      draftSurvey: d?.draftSurvey,
      forms: d?.forms ?? {},
      findings: d?.findings ?? '',
      declaration: d?.declaration,
      evidence: view.evidence,
      stage: 'submit',
    });
  }, [view, services]);
}

export interface JobStep {
  key: string;
  label: string;
  to: string;
  done: boolean;
}

export function jobSteps(view: WorkOrderView, services: Record<string, Service>, items: CheckItem[] | undefined): JobStep[] {
  const id = view.snap.job.id;
  const ok = (key: string) => !!items?.find((i) => i.key === key)?.ok;
  const started = !['assigned', 'accepted'].includes(view.status);
  const steps: JobStep[] = [{ key: 'safety', label: 'Safety & check-in', to: `/dev/jobs/${id}/safety`, done: started || (ok('checklist') && ok('checkin')) }];
  const seen = new Set<string>();
  for (const s of servicesOf(services, view.snap.job.serviceCodes)) {
    if (s.module === 'eir' && !seen.has('eir')) {
      seen.add('eir');
      steps.push({ key: 'eir', label: 'Digital EIR', to: `/dev/jobs/${id}/eir`, done: ok('eir') });
    } else if (s.module === 'draft' && !seen.has('draft')) {
      seen.add('draft');
      steps.push({ key: 'draft', label: 'Draft survey', to: `/dev/jobs/${id}/draft`, done: ok('draft') });
    } else if (s.module !== 'eir' && s.module !== 'draft') {
      steps.push({ key: `form-${s.code}`, label: `${s.shortName} form`, to: `/dev/jobs/${id}/form/${s.code}`, done: ok(`form-${s.code}`) });
    }
  }
  const evOk = !!items && items.filter((i) => i.group === 'Evidence').every((i) => i.ok);
  steps.push({ key: 'evidence', label: 'Evidence', to: `/dev/jobs/${id}/evidence`, done: evOk });
  steps.push({ key: 'submit', label: 'Review & submit', to: `/dev/jobs/${id}/submit`, done: SUBMITTED.includes(view.status) });
  return steps;
}

export function nextStepFor(view: WorkOrderView, services: Record<string, Service>, items: CheckItem[] | undefined): JobStep | undefined {
  if (['assigned'].includes(view.status)) return undefined;
  const steps = jobSteps(view, services, items);
  return steps.find((s) => !s.done) ?? steps[steps.length - 1];
}

/** Compact header for job sub-screens: back to work order, Job ID, status and step pills. */
export function JobBar({ view, current, items }: { view: WorkOrderView; current: string; items?: CheckItem[] }) {
  const services = useServices();
  const steps = jobSteps(view, services, items);
  const j = view.snap.job;
  return (
    <div className="border-b border-line bg-white">
      <div className="flex items-center gap-2 px-3 pb-1.5 pt-2.5 sm:px-4">
        <Link to={`/dev/jobs/${j.id}`} className="icon-btn -ml-1" aria-label="Back to work order">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="num truncate font-heading text-[15px] font-semibold text-navy">{j.id}</span>
            <StatusBadge status={view.status} />
          </div>
          <p className="truncate text-xs text-ink-muted">
            {view.snap.vessel?.name} · {view.snap.locationName}
          </p>
        </div>
        {view.pendingOps > 0 && (
          <Link to="/dev/sync" className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-2xs font-semibold text-amber-800 ring-1 ring-amber-200">
            <CloudUpload className="h-3 w-3" /> {view.pendingOps} to sync
          </Link>
        )}
      </div>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-2.5 sm:px-4">
        {steps.map((s, i) => (
          <Link
            key={s.key}
            to={s.to}
            className={clsx(
              'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium',
              s.key === current ? 'border-navy bg-navy text-white' : s.done ? 'border-teal-200 bg-teal-50 text-teal-800' : 'border-line bg-white text-ink-soft',
            )}
          >
            {s.done ? <Check className="h-3 w-3" /> : <span className="text-[10px] opacity-70">{i + 1}</span>}
            {s.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Persistent action bar used on all data-entry screens (Save Draft + Submit). */
export function ActionBar({ view, percent, extra, onSave, canSave = true }: { view: WorkOrderView; percent?: number; extra?: ReactNode; onSave?: () => void; canSave?: boolean }) {
  const nav = useNavigate();
  const online = useDevice((s) => isOnline(s.state));
  const saveError = useDevice((s) => s.saveError);
  const editable = EDITABLE.includes(view.status);
  const savedAt = view.draft?.savedAt;
  const dirty = !!view.draft && (!savedAt || Date.parse(view.draft.updatedAt) > Date.parse(savedAt));
  const save = () => {
    if (onSave) onSave();
    void saveDraftToServer(view.snap.job.id, percent ?? 0).then((ok) =>
      ok ? toast.success(online ? 'Draft saved' : 'Draft saved on device', online ? 'Synchronising with Command Center…' : 'Offline – it will sync automatically when the connection returns.') : warnNotSavedOnDevice('Draft not saved on this device'),
    );
  };
  return (
    <div className="z-30 shrink-0 border-t border-line bg-white/95 px-3 py-2.5 backdrop-blur sm:px-4">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-2xs leading-tight text-ink-muted">
          {editable ? (
            <>
              <span className={clsx('font-semibold', saveError ? 'text-red-700' : dirty ? 'text-amber-700' : 'text-teal-700')}>{saveError ? 'Not stored on this device' : dirty ? 'Unsynced changes' : 'All changes saved'}</span>
              <span className="block truncate">{saveError ? 'Keep the app open until it is synced' : <>Stored on device{percent !== undefined ? ` · ${percent}% complete` : ''}</>}</span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3" /> Read-only ({view.status.replace('_', ' ')})
            </span>
          )}
        </div>
        {extra}
        <button className="btn-secondary" onClick={save} disabled={!editable || !canSave}>
          <Save className="h-4 w-4" /> Save draft
        </button>
        <button className="btn-primary" onClick={() => nav(`/dev/jobs/${view.snap.job.id}/submit`)} disabled={!editable}>
          <Send className="h-4 w-4" /> Submit
        </button>
      </div>
    </div>
  );
}

/** Tablet (≥900 px): two independently scrolling panes + persistent bar. Phone: stacked with sticky bar. */
export function SplitView({ top, left, right, bar, leftClass, rightClass }: { top?: ReactNode; left: ReactNode; right: ReactNode; bar: ReactNode; leftClass?: string; rightClass?: string }) {
  const tablet = useMediaQuery('(min-width: 900px)');
  if (tablet)
    return (
      <div className="flex h-full flex-col">
        {top}
        <div className="flex min-h-0 flex-1">
          <div className={clsx('min-w-0 flex-1 overflow-y-auto p-4', leftClass)}>{left}</div>
          <div className={clsx('min-w-0 flex-1 overflow-y-auto border-l border-line bg-white/60 p-4', rightClass)}>{right}</div>
        </div>
        {bar}
      </div>
    );
  return (
    <div className="flex min-h-full flex-col">
      {top}
      <div className="flex-1 space-y-4 p-3">
        {left}
        {right}
      </div>
      <div className="sticky bottom-0">{bar}</div>
    </div>
  );
}

/** Single-column job screen with sticky bar. */
export function JobScreen({ top, children, bar }: { top?: ReactNode; children: ReactNode; bar?: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col">
      {top}
      <div className="mx-auto w-full max-w-[880px] flex-1 space-y-4 p-3 sm:p-4">{children}</div>
      {bar && <div className="sticky bottom-0">{bar}</div>}
    </div>
  );
}

export function MissingJob({ id }: { id?: string }) {
  return (
    <div className="p-4">
      <EmptyState
        icon={<ClipboardX />}
        title="Work order not on this device"
        body={`${id ?? 'This job'} is not assigned to you or has not been downloaded yet. Work orders download automatically when the device is online.`}
        action={
          <Link className="btn-primary" to="/dev/jobs">
            My work orders
          </Link>
        }
      />
    </div>
  );
}

/** Shown on data-entry screens when the survey has not been started yet. */
export function NotStarted({ view }: { view: WorkOrderView }) {
  const j = view.snap.job;
  if (view.status === 'assigned')
    return (
      <div className="card flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-amber-900">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">Accept the work order first</p>
          <p className="mt-0.5 text-sm">Read the E-Instruction and accept it before starting the survey.</p>
          <Link className="btn-primary mt-3" to={`/dev/jobs/${j.id}`}>
            Open work order
          </Link>
        </div>
      </div>
    );
  return (
    <div className="card flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-amber-900">
      <Lock className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">Survey not started</p>
        <p className="mt-0.5 text-sm">The mandatory safety checklist and location check-in must be completed before any survey data can be recorded.</p>
        <Link className="btn-primary mt-3" to={`/dev/jobs/${j.id}/safety`}>
          Go to safety checklist
        </Link>
      </div>
    </div>
  );
}

/** Push the local draft to the server a few seconds after the surveyor stops typing (live view in Command Center). */
export function useAutoSync(view: WorkOrderView | undefined, percent: number | undefined) {
  const updatedAt = view?.draft?.updatedAt;
  const savedAt = view?.draft?.savedAt;
  const editable = !!view && EDITABLE.includes(view.status);
  const jobId = view?.snap.job.id;
  const pctRef = useRef(percent);
  pctRef.current = percent;
  useEffect(() => {
    if (!editable || !jobId || !updatedAt) return;
    if (savedAt && Date.parse(savedAt) >= Date.parse(updatedAt)) return;
    const t = window.setTimeout(() => saveDraftToServer(jobId, pctRef.current ?? 0), 6000);
    return () => window.clearTimeout(t);
  }, [editable, jobId, updatedAt, savedAt]);
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="font-heading text-[13px] font-semibold uppercase tracking-wide text-navy">{children}</h3>
      {right}
    </div>
  );
}
