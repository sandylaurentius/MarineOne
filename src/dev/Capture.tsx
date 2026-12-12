import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Camera } from 'lucide-react';
import type { EvidenceCategory } from '@/data/types';
import { updateDraft } from '@/store/device';
import { EmptyState, StatusBadge } from '@/ui/kit';
import { useDeviceState, workOrderView } from './common';
import { CapturePanel } from './CaptureFlow';

const CAPTURE_STATUSES = ['accepted', 'in_progress', 'revision'];

export default function Capture() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const s = useDeviceState();
  const jobs = useMemo(() => (s ? Object.keys(s.workOrders).map((id) => workOrderView(s, id)!).filter((v) => v && CAPTURE_STATUSES.includes(v.status)) : []), [s]);
  const jobId = sp.get('job') ?? jobs.find((v) => v.status === 'in_progress' || v.status === 'revision')?.snap.job.id ?? jobs[0]?.snap.job.id;
  const view = jobs.find((v) => v.snap.job.id === jobId);
  const damageId = sp.get('damage') ?? undefined;
  const ret = sp.get('return');

  if (!jobs.length)
    return (
      <div className="p-4">
        <EmptyState
          icon={<Camera />}
          title="No job to attach evidence to"
          body="Evidence is always linked to a Job ID. Accept a work order first – then photos can be captured, geotagged and uploaded."
          action={
            <Link className="btn-primary" to="/dev/jobs">
              My work orders
            </Link>
          }
        />
      </div>
    );

  return (
    <div className="mx-auto max-w-[760px] space-y-3 p-3 sm:p-4">
      <div>
        <h1 className="page-title">Capture evidence</h1>
        <p className="text-xs text-ink-muted">Every photo is stamped with Job ID, time and position, hashed (SHA-256) and stored on the device before upload.</p>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {jobs.map((v) => (
          <button
            key={v.snap.job.id}
            onClick={() => {
              sp.set('job', v.snap.job.id);
              sp.delete('damage');
              setSp(sp, { replace: true });
            }}
            className={clsx('shrink-0 rounded-lg border px-3 py-2 text-left', v.snap.job.id === jobId ? 'border-navy bg-navy text-white' : 'border-line bg-white')}
          >
            <span className="num block text-[13px] font-semibold">{v.snap.job.id}</span>
            <span className={clsx('block max-w-[180px] truncate text-2xs', v.snap.job.id === jobId ? 'text-white/70' : 'text-ink-muted')}>{v.snap.vessel?.name}</span>
          </button>
        ))}
      </div>
      {view && (
        <div className="card p-3 sm:p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-ink-muted">
            Attaching to <span className="num font-semibold text-navy">{view.snap.job.id}</span> <StatusBadge status={view.status} />
          </div>
          <CapturePanel
            key={`${view.snap.job.id}-${sp.get('category') ?? ''}-${damageId ?? ''}`}
            view={view}
            request={{ category: (sp.get('category') as EvidenceCategory) ?? undefined, object: sp.get('object') ?? undefined, damageId, lockCategory: !!damageId }}
            onCancel={() => nav(ret ?? `/dev/jobs/${view.snap.job.id}`)}
            onDone={(ev) => {
              if (damageId) updateDraft(view.snap.job.id, (d) => (d.eir ? { ...d, eir: { ...d.eir, damages: d.eir.damages.map((x) => (x.id === damageId ? { ...x, photoIds: [...x.photoIds, ev.id] } : x)) } } : d));
              nav(ret ?? `/dev/jobs/${view.snap.job.id}/evidence`);
            }}
          />
        </div>
      )}
    </div>
  );
}
