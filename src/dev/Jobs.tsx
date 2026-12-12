import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { CalendarClock, ChevronRight, CloudUpload, Download, MapPin, Ship, ClipboardList } from 'lucide-react';
import type { JobStatus, Service } from '@/data/types';
import { evaluateJob } from '@/api/validation';
import { isOnline, refreshWorkOrders, useDevice } from '@/store/device';
import { fmtDateTime, fmtNum, fmtRelative } from '@/lib/format';
import { Badge, EmptyState, ProgressBar, StatusBadge, Tabs } from '@/ui/kit';
import { toast } from '@/ui/toast';
import { useDeviceState, workOrderView, type WorkOrderView } from './common';
import { nextStepFor, servicesOf, useServices } from './bits';

export const ACTIVE: JobStatus[] = ['assigned', 'accepted', 'in_progress', 'revision'];
const SUBMITTED_S: JobStatus[] = ['qa_review', 'lab_testing'];
const DONE: JobStatus[] = ['certified', 'closed'];

export function evalView(view: WorkOrderView, services: Record<string, Service>) {
  const d = view.draft;
  return evaluateJob({ job: view.snap.job, services: servicesOf(services, view.snap.job.serviceCodes), vessel: view.snap.vessel, checklist: d?.checklist, checkIn: d?.checkIn, eir: d?.eir, draftSurvey: d?.draftSurvey, forms: d?.forms ?? {}, findings: d?.findings ?? '', declaration: d?.declaration, evidence: view.evidence, stage: 'submit' });
}

export function nextActionLabel(view: WorkOrderView, services: Record<string, Service>): { text: string; tone: 'ocean' | 'amber' | 'red' | 'teal' | 'gray' } {
  switch (view.status) {
    case 'assigned':
      return { text: 'New – review E-Instruction & accept', tone: 'ocean' };
    case 'accepted':
      return { text: 'Start survey – safety checklist', tone: 'ocean' };
    case 'in_progress': {
      const ev = evalView(view, services);
      const step = nextStepFor(view, services, ev.items);
      return { text: `Continue: ${step?.label ?? 'survey'}`, tone: 'amber' };
    }
    case 'revision':
      return { text: 'Revision requested by QA/QC', tone: 'red' };
    case 'qa_review':
      return { text: 'Submitted – QA/QC review', tone: 'teal' };
    case 'lab_testing':
      return { text: 'Submitted – laboratory testing', tone: 'teal' };
    case 'certified':
      return { text: 'Certificate issued', tone: 'teal' };
    case 'closed':
      return { text: 'Completed', tone: 'gray' };
    case 'cancelled':
      return { text: view.snap.job.cancelReason ?? 'Cancelled by operations', tone: 'gray' };
    default:
      return { text: '', tone: 'gray' };
  }
}

export function WorkOrderCard({ view, compact }: { view: WorkOrderView; compact?: boolean }) {
  const services = useServices();
  const j = view.snap.job;
  const na = nextActionLabel(view, services);
  const pct = ['in_progress', 'revision'].includes(view.status) ? evalView(view, services).percent : undefined;
  const svc = servicesOf(services, j.serviceCodes)
    .map((s) => s.shortName)
    .join(' + ');
  const toneCls = { ocean: 'text-ocean-700', amber: 'text-amber-700', red: 'text-red-700', teal: 'text-teal-700', gray: 'text-ink-muted' }[na.tone];
  return (
    <Link to={`/dev/jobs/${j.id}`} className={clsx('card block p-3.5 transition hover:border-ocean-200 active:bg-canvas', view.status === 'assigned' && 'border-ocean-300 ring-1 ring-ocean-200', view.status === 'revision' && 'border-red-200 ring-1 ring-red-100')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="num font-heading text-[15px] font-semibold text-navy">{j.id}</span>
            {j.priority === 'urgent' && <Badge tone="red">Urgent</Badge>}
            {j.demoTag && <Badge tone="violet">Demo</Badge>}
          </div>
          <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{svc}</p>
        </div>
        <StatusBadge status={view.status} />
      </div>
      {!compact && (
        <div className="mt-2 grid gap-1 text-xs text-ink-soft">
          <span className="flex items-center gap-1.5 truncate">
            <Ship className="h-3.5 w-3.5 shrink-0 text-ink-muted" /> {view.snap.vessel?.name ?? '—'}
            {j.containers?.length ? <span className="num text-ink-muted">· {j.containers[0].number}{j.containers.length > 1 ? ` +${j.containers.length - 1}` : ''}</span> : j.cargo.quantity ? <span className="num text-ink-muted">· {fmtNum(j.cargo.quantity)} {j.cargo.unit}</span> : null}
          </span>
          <span className="flex items-center gap-1.5 truncate">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-ink-muted" /> {view.snap.locationName}
          </span>
          <span className="flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-ink-muted" /> {j.scheduledStart ? fmtDateTime(j.scheduledStart) : 'As soon as possible'}
          </span>
        </div>
      )}
      {pct !== undefined && (
        <div className="mt-2.5 flex items-center gap-2">
          <ProgressBar value={pct} tone={pct === 100 ? 'teal' : 'amber'} className="flex-1" />
          <span className="num text-2xs font-semibold text-ink-soft">{pct}%</span>
        </div>
      )}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2">
        <span className={clsx('truncate text-xs font-semibold', toneCls)}>{na.text}</span>
        <span className="flex shrink-0 items-center gap-2">
          {view.pendingOps > 0 && (
            <span className="inline-flex items-center gap-1 text-2xs font-semibold text-amber-700">
              <CloudUpload className="h-3 w-3" /> {view.pendingOps}
            </span>
          )}
          <ChevronRight className="h-4 w-4 text-ink-muted" />
        </span>
      </div>
    </Link>
  );
}

export function useWorkOrderViews(): WorkOrderView[] {
  const s = useDeviceState();
  return useMemo(() => {
    if (!s) return [];
    return Object.keys(s.workOrders)
      .map((id) => workOrderView(s, id)!)
      .filter(Boolean)
      .sort((a, b) => {
        const rank = (v: WorkOrderView) => (v.status === 'revision' ? 0 : v.status === 'assigned' ? 1 : v.status === 'in_progress' ? 2 : v.status === 'accepted' ? 3 : 5);
        return rank(a) - rank(b) || (a.snap.job.scheduledStart ?? a.snap.job.createdAt).localeCompare(b.snap.job.scheduledStart ?? b.snap.job.createdAt);
      });
  }, [s]);
}

export default function DevJobs() {
  const views = useWorkOrderViews();
  const state = useDeviceState();
  const online = useDevice((s) => isOnline(s.state));
  const [tab, setTab] = useState<'active' | 'submitted' | 'done' | 'cancelled'>('active');
  const groups = {
    active: views.filter((v) => ACTIVE.includes(v.status)),
    submitted: views.filter((v) => SUBMITTED_S.includes(v.status)),
    done: views.filter((v) => DONE.includes(v.status)),
    cancelled: views.filter((v) => v.status === 'cancelled'),
  };
  const list = groups[tab];
  return (
    <div className="mx-auto max-w-[880px] p-3 sm:p-4">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <h1 className="page-title">Work orders</h1>
          <p className="text-xs text-ink-muted">Downloaded to this device {state?.lastDownloadAt ? fmtRelative(state.lastDownloadAt) : '—'} · available offline</p>
        </div>
        <button
          className="btn-secondary btn-sm"
          onClick={() => {
            if (!online) return toast.warning('Device is offline', 'Work orders already on the device stay available. New assignments download when back online.');
            refreshWorkOrders();
            toast.success('Work orders refreshed');
          }}
        >
          <Download className="h-4 w-4" /> Refresh
        </button>
      </div>
      <Tabs
        className="mb-3"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'active', label: 'Active', count: groups.active.length },
          { key: 'submitted', label: 'Submitted', count: groups.submitted.length },
          { key: 'done', label: 'Completed', count: groups.done.length },
          { key: 'cancelled', label: 'Cancelled', count: groups.cancelled.length },
        ]}
      />
      {list.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title={tab === 'active' ? 'No active work orders' : 'Nothing here yet'} body={tab === 'active' ? 'New assignments from Dispatch appear here immediately when the device is online.' : undefined} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((v) => (
            <WorkOrderCard key={v.snap.job.id} view={v} />
          ))}
        </div>
      )}
    </div>
  );
}
