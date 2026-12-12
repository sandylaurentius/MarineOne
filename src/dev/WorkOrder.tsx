import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, Anchor, CalendarClock, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleSlash, ClipboardCheck, Download, FileText, MapPin, Phone, Ship, Wrench, XCircle } from 'lucide-react';
import { enqueue, setLocalStatus, isOnline, useDevice } from '@/store/device';
import { CALIBRATED_TYPES } from '@/data/seed/reference';
import { nowIso, nowMs } from '@/lib/clock';
import { fmtCoord, fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { Badge, Card, KV, ProgressBar, StatusBadge } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { toast } from '@/ui/toast';
import { useDevUser, useWorkOrder } from './common';
import { MissingJob, jobSteps, nextStepFor, servicesOf, useLocalEval, useServices } from './bits';

const DECLINE_REASONS = ['Already committed to another job at that time', 'Not competent / certified for this cargo or service', 'Unfit for duty (health)', 'Assigned equipment not available', 'Site not reachable in time (transport / weather)', 'Other'];

export default function WorkOrder() {
  const { id } = useParams();
  const view = useWorkOrder(id);
  const user = useDevUser();
  const nav = useNavigate();
  const services = useServices();
  const ev = useLocalEval(view);
  const online = useDevice((s) => isOnline(s.state));
  const [declineOpen, setDeclineOpen] = useState(false);
  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const v = view.snap.vessel;
  const svcs = servicesOf(services, j.serviceCodes);
  const steps = jobSteps(view, services, ev?.items);
  const next = nextStepFor(view, services, ev?.items);
  const revisionNotes = j.qaComments.filter((c) => c.kind === 'revision');

  const accept = () => {
    enqueue('job.accept', j.id, { at: nowIso() });
    setLocalStatus(j.id, 'accepted');
    toast.success('Work order accepted', online ? 'Command Center has been notified.' : 'Offline – acceptance will sync automatically.');
  };

  return (
    <div className="mx-auto max-w-[880px] p-3 pb-6 sm:p-4">
      <div className="mb-3 flex items-start gap-2">
        <Link to="/dev/jobs" className="icon-btn -ml-1 mt-0.5" aria-label="Back to work orders">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-2xs font-semibold uppercase tracking-wider text-ocean">Work order · E-Instruction</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="num font-heading text-xl font-semibold text-navy">{j.id}</h1>
            <StatusBadge status={view.status} />
            {j.priority === 'urgent' && <Badge tone="red">Urgent</Badge>}
          </div>
          <p className="num text-xs text-ink-muted">{j.workOrderNo ?? 'WO pending'} · eProject {j.eProjectRef ?? '—'}</p>
        </div>
      </div>

      {/* Status-dependent action panel */}
      {view.status === 'assigned' && (
        <div className="card mb-4 border-ocean-200 p-4">
          <p className="font-heading text-[15px] font-semibold text-navy">New assignment from Dispatch</p>
          <p className="mt-1 text-[13px] text-ink-soft">Read the E-Instruction below, then accept the work order. Declining returns it to the Command Center for re-dispatch.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary btn-lg flex-1 sm:flex-none" onClick={accept}>
              <Check className="h-4 w-4" /> Accept work order
            </button>
            <button className="btn-danger-outline btn-lg" onClick={() => setDeclineOpen(true)}>
              <XCircle className="h-4 w-4" /> Decline
            </button>
          </div>
        </div>
      )}
      {view.status === 'accepted' && (
        <div className="card mb-4 border-ocean-200 p-4">
          <p className="font-heading text-[15px] font-semibold text-navy">Ready to start</p>
          <p className="mt-1 text-[13px] text-ink-soft">Before any data can be recorded, complete the mandatory safety checklist and check in at the job site.</p>
          <button className="btn-primary btn-lg mt-3 w-full sm:w-auto" onClick={() => nav(`/dev/jobs/${j.id}/safety`)}>
            <ClipboardCheck className="h-4 w-4" /> Start survey – safety checklist
          </button>
        </div>
      )}
      {(view.status === 'in_progress' || view.status === 'revision') && (
        <div className={clsx('card mb-4 p-4', view.status === 'revision' && 'border-red-200')}>
          {view.status === 'revision' && revisionNotes.length > 0 && (
            <div className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-red-900">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <AlertTriangle className="h-4 w-4" /> Revision requested by QA/QC ({j.revisionCount}×)
              </p>
              {revisionNotes.slice(-2).map((c) => (
                <p key={c.id} className="mt-1 text-[13px]">
                  “{c.text}” <span className="text-2xs text-red-700">· {fmtDateTime(c.at)}</span>
                </p>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <p className="font-heading text-[15px] font-semibold text-navy">Survey progress</p>
            <span className="num text-sm font-semibold text-navy">{ev?.percent ?? 0}%</span>
          </div>
          <ProgressBar value={ev?.percent ?? 0} tone={ev?.ok ? 'teal' : 'amber'} className="mt-2" />
          <ol className="mt-3 divide-y divide-line rounded-md border border-line">
            {steps.map((s, i) => (
              <li key={s.key}>
                <Link to={s.to} className="flex items-center gap-3 px-3 py-2.5 hover:bg-canvas">
                  <span className={clsx('inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', s.done ? 'bg-teal-500 text-white' : next?.key === s.key ? 'bg-navy text-white' : 'bg-slate-100 text-ink-muted')}>{s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
                  <span className={clsx('flex-1 text-[13.5px]', next?.key === s.key ? 'font-semibold text-navy' : 'text-ink')}>{s.label}</span>
                  <ChevronRight className="h-4 w-4 text-ink-muted" />
                </Link>
              </li>
            ))}
          </ol>
          {next && (
            <button className="btn-primary btn-lg mt-3 w-full sm:w-auto" onClick={() => nav(next.to)}>
              Continue: {next.label} <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
      {(view.status === 'qa_review' || view.status === 'lab_testing') && (
        <div className="card mb-4 flex items-start gap-3 border-teal-200 p-4">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
          <div>
            <p className="font-heading text-[15px] font-semibold text-navy">Report submitted</p>
            <p className="mt-0.5 text-[13px] text-ink-soft">
              {j.fieldSubmittedAt ? `Submitted ${fmtDateTime(j.fieldSubmittedAt)}. ` : 'Queued for submission. '}
              {view.status === 'lab_testing' ? 'Samples are with the laboratory (SIMLAB); QA/QC review follows the COA.' : 'The QA/QC reviewer will approve it or request a revision – you will be notified here.'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link className="btn-secondary btn-sm" to={`/dev/jobs/${j.id}/evidence`}>
                View evidence ({view.evidence.length})
              </Link>
              <Link className="btn-secondary btn-sm" to={`/dev/jobs/${j.id}/submit`}>
                View submitted data
              </Link>
            </div>
          </div>
        </div>
      )}
      {(view.status === 'certified' || view.status === 'closed') && (
        <div className="card mb-4 flex items-start gap-3 border-teal-200 p-4">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
          <div>
            <p className="font-heading text-[15px] font-semibold text-navy">Job completed</p>
            <p className="mt-0.5 text-[13px] text-ink-soft">Approved by QA/QC{j.certifiedAt ? ` on ${fmtDateTime(j.certifiedAt)}` : ''}. Certificate issued to the customer.</p>
          </div>
        </div>
      )}
      {view.status === 'cancelled' && (
        <div className="card mb-4 flex items-start gap-3 border-slate-200 p-4">
          <CircleSlash className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />
          <div>
            <p className="font-heading text-[15px] font-semibold text-navy">No longer assigned to you</p>
            <p className="mt-0.5 text-[13px] text-ink-soft">{j.cancelReason ?? 'Cancelled or re-assigned by operations.'} Data on this device is kept for reference only.</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="E-Instruction" className="lg:col-span-2">
          <div className="space-y-3">
            {svcs.map((s) => (
              <div key={s.code} className="rounded-md border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13.5px] font-semibold text-navy">{s.name}</p>
                  <span className="font-mono text-2xs text-ink-muted">{s.sopRef}</span>
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px] text-ink-soft">
                  {s.scope.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                <p className="mt-1.5 text-2xs text-ink-muted">
                  Required evidence: {s.requiredEvidence.map((r) => `${r.category.replace('_', ' ')} ×${r.min}`).join(', ')}
                  {s.labRequired ? ' · laboratory analysis required' : ''}
                </p>
              </div>
            ))}
            {j.instructions && (
              <div className="rounded-md bg-ocean-50/60 p-3 text-[13px] text-ocean-900">
                <p className="text-2xs font-semibold uppercase tracking-wide text-ocean-700">Special instructions</p>
                <p className="mt-0.5">{j.instructions}</p>
              </div>
            )}
            <KV
              items={[
                ['Customer', view.snap.customerName],
                ['Customer ref.', j.customerRef ?? '—'],
                ['Scheduled start', j.scheduledStart ? fmtDateTime(j.scheduledStart) : 'As soon as possible'],
                ['Vessel ETA / ETD', `${j.eta ? fmtDateTime(j.eta) : '—'} / ${j.etd ? fmtDateTime(j.etd) : '—'}`],
                ['Cargo', `${j.cargo.description}${j.cargo.quantity ? ` · ${fmtNum(j.cargo.quantity)} ${j.cargo.unit ?? ''}` : ''}`],
              ]}
            />
          </div>
        </Card>

        <Card title="Job site">
          <div className="flex items-start gap-2 text-[13px]">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ocean" />
            <div>
              <p className="font-semibold text-ink">{view.snap.locationName}</p>
              <p className="text-ink-muted">{view.snap.branchName}</p>
              <p className="num mt-0.5 text-2xs text-ink-muted">{fmtCoord(view.snap.locationLat, view.snap.locationLng)}</p>
              {j.anchorage && (
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                  <Anchor className="h-3.5 w-3.5" /> Anchorage – launch boat transfer, life jacket mandatory
                </p>
              )}
            </div>
          </div>
        </Card>

        <Card title="Vessel">
          {v ? (
            <div className="text-[13px]">
              <p className="flex items-center gap-1.5 font-semibold text-ink">
                <Ship className="h-4 w-4 text-ocean" /> {v.name}
              </p>
              <KV
                className="mt-2"
                items={[
                  ['IMO / call sign', `${v.imo} / ${v.callSign}`],
                  ['Type · flag', `${v.type} · ${v.flag}`],
                  ['LOA / LBP / beam', `${v.loa} / ${v.lbp} / ${v.beam} m`],
                  ['DWT / summer draft', `${fmtNum(v.dwt)} t / ${v.summerDraft} m`],
                ]}
              />
            </div>
          ) : (
            <p className="text-sm text-ink-muted">—</p>
          )}
        </Card>

        {j.containers && j.containers.length > 0 && (
          <Card title={`Containers (${j.containers.length})`} pad={false}>
            <table className="table">
              <thead>
                <tr>
                  <th>Container no.</th>
                  <th>Size / type</th>
                  <th>Seal</th>
                </tr>
              </thead>
              <tbody>
                {j.containers.map((c) => (
                  <tr key={c.number}>
                    <td className="num font-semibold">{c.number}</td>
                    <td>
                      {c.size} ft · {c.type}
                    </td>
                    <td className="num">{c.seal ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        <Card title="Contacts">
          <div className="space-y-2 text-[13px]">
            <Contact role="Operations coordinator" name={view.snap.coordinatorName} phone={view.snap.coordinatorPhone} />
            <Contact role={`Customer PIC · ${view.snap.customerName}`} name={view.snap.customerPic} phone={view.snap.customerPhone} />
            <p className="text-2xs text-ink-muted">Demo contact numbers – calling is disabled in this demonstration.</p>
          </div>
        </Card>

        <Card title="Assigned equipment">
          {view.snap.equipment.length === 0 ? (
            <p className="text-sm text-ink-muted">No equipment assigned.</p>
          ) : (
            <ul className="space-y-2">
              {view.snap.equipment.map((e) => {
                const calibrated = CALIBRATED_TYPES.includes(e.type);
                const expired = calibrated && Date.parse(e.calibrationDue) < nowMs();
                return (
                  <li key={e.id} className="flex items-center gap-2 text-[13px]">
                    <Wrench className="h-4 w-4 shrink-0 text-ink-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-ink">{e.name}</span>
                      <span className="num block text-2xs text-ink-muted">
                        {e.tag} · S/N {e.serial}
                      </span>
                    </span>
                    {calibrated ? <Badge tone={expired ? 'red' : 'green'}>{expired ? 'Calibration expired' : `Cal. due ${fmtDate(e.calibrationDue)}`}</Badge> : <Badge>No calibration</Badge>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {j.attachments.length > 0 && (
          <Card title="Attachments">
            <ul className="space-y-1.5">
              {j.attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-[13px]">
                  <FileText className="h-4 w-4 shrink-0 text-ink-muted" />
                  <span className="min-w-0 flex-1 truncate">{a.name}</span>
                  {a.dataUrl ? (
                    <a className="btn-ghost btn-sm" href={a.dataUrl} download={a.name}>
                      <Download className="h-3.5 w-3.5" /> Open
                    </a>
                  ) : (
                    <span className="text-2xs text-ink-muted">{a.sizeKb} KB</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card title="On this device">
          <KV
            items={[
              ['Downloaded', fmtDateTime(view.snap.downloadedAt)],
              ['Evidence on device', `${view.evidence.length} (${view.evidence.filter((e) => e.syncStatus === 'pending').length} not yet uploaded)`],
              ['Pending sync operations', String(view.pendingOps)],
              ['Surveyor', user.name],
            ]}
          />
          <p className="mt-2 flex items-center gap-1.5 text-2xs text-ink-muted">
            <CalendarClock className="h-3.5 w-3.5" /> Work order data stays available offline.
          </p>
        </Card>
      </div>

      <DeclineModal
        open={declineOpen}
        onClose={() => setDeclineOpen(false)}
        onDecline={(reason) => {
          enqueue('job.decline', j.id, { reason, at: nowIso() });
          setLocalStatus(j.id, 'cancelled');
          toast.warning('Work order declined', online ? 'Returned to Dispatch for re-assignment.' : 'Offline – the decline will sync automatically.');
          nav('/dev/jobs');
        }}
      />
    </div>
  );
}

function Contact({ role, name, phone }: { role: string; name: string; phone: string }) {
  return (
    <div className="flex items-center gap-2">
      <Phone className="h-4 w-4 shrink-0 text-ink-muted" />
      <div className="min-w-0 flex-1">
        <p className="text-2xs text-ink-muted">{role}</p>
        <p className="font-medium text-ink">{name}</p>
      </div>
      {phone && phone !== '—' && <span className="num text-xs text-ink-soft">{phone}</span>}
    </div>
  );
}

function DeclineModal({ open, onClose, onDecline }: { open: boolean; onClose: () => void; onDecline: (reason: string) => void }) {
  const [reason, setReason] = useState(DECLINE_REASONS[0]);
  const [note, setNote] = useState('');
  const full = reason === 'Other' ? note.trim() : note.trim() ? `${reason} – ${note.trim()}` : reason;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Decline work order"
      size="sm"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-danger" disabled={full.length < 5} onClick={() => onDecline(full)}>
            Decline
          </button>
        </>
      }
    >
      <p className="text-[13px] text-ink-soft">The Command Center is notified immediately and the job returns to the dispatch queue.</p>
      <div className="mt-3 space-y-1.5">
        {DECLINE_REASONS.map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] has-[:checked]:border-ocean has-[:checked]:bg-ocean-50">
            <input type="radio" name="decline" checked={reason === r} onChange={() => setReason(r)} />
            {r}
          </label>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="label">{reason === 'Other' ? 'Reason (required)' : 'Additional note (optional)'}</span>
        <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
    </Modal>
  );
}
