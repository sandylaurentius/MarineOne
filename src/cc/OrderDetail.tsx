import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Ban, CheckCircle2, ClipboardCheck, FileCheck2, FlaskConical, Lock, Pencil, Receipt, Send, ShieldCheck, Ship, UserCheck, Users } from 'lucide-react';
import type { ErpClassification, Job } from '@/data/types';
import { useDb, useMediaQuery, useNow } from '@/ui/hooks';
import { Badge, Card, KV, PageHeader, SlaChip, StatusBadge, Tabs, Money, SimTag, ServiceTags, Callout } from '@/ui/kit';
import { HorizontalTimeline, VerticalTimeline } from '@/ui/Timeline';
import { ConfirmDialog } from '@/ui/Modal';
import { act, ok } from '@/ui/toast';
import { FieldDataPanel, ValidationList } from '@/ui/FieldData';
import { DocList, jobDocuments } from '@/ui/DocList';
import { ErpFields } from '@/ui/ErpFields';
import { erpErrors, erpTexts, suggestErp } from '@/data/erpMaster';
import { PENDING_ERP_SYNC, PENDING_SIMLAB_SYNC } from '@/api/core';
import { customerTimeline } from '@/api/access';
import { cancelOrder, closeJob, confirmOrder, dispatchSlaLeft, STATUS_LABEL } from '@/api/jobs';
import { qaEvaluation } from '@/api/qa';
import { fmtDateTime, fmtIDR, fmtNum } from '@/lib/format';
import { svcNames } from '@/ui/jobBits';
import { useCan, useCCActor, SwitchRoleHint } from './common';

type TabKey = 'overview' | 'operations' | 'documents' | 'activity' | 'integrations';

export default function OrderDetail({ tabDefault = 'overview' }: { tabDefault?: TabKey }) {
  const { id = '' } = useParams();
  const db = useDb();
  const job = db.jobs[id];
  const [tab, setTab] = useState<TabKey>(tabDefault);
  const wide = useMediaQuery('(min-width: 1100px)');
  if (!job) return <Navigate to="/cc/orders" replace />;
  const steps = customerTimeline(db, job);
  const activity = Object.values(db.activity)
    .filter((a) => a.jobId === job.id)
    .sort((a, b) => b.at.localeCompare(a.at));
  const integrations = Object.values(db.integrations)
    .filter((m) => m.jobId === job.id)
    .sort((a, b) => b.at.localeCompare(a.at));
  const docs = jobDocuments(db, job);
  const evidenceCount = Object.values(db.evidence).filter((e) => e.jobId === job.id && !e.deleted).length;

  return (
    <div>
      <PageHeader
        back
        eyebrow={`Job · ${db.branches[job.branchId]?.name}`}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="num">{job.id}</span>
            <StatusBadge status={job.status} />
            {job.priority === 'urgent' && <Badge tone="red">Urgent</Badge>}
          </span>
        }
        subtitle={`${svcNames(db, job)} · ${db.customers[job.customerId]?.name} · ${db.vessels[job.vesselId]?.name}`}
        actions={<JobActions job={job} onTab={setTab} />}
      />
      <Card className="mb-4" pad>
        {wide ? <HorizontalTimeline steps={steps} /> : <VerticalTimeline steps={steps} compact />}
        <p className="mt-3 border-t border-line pt-2 text-xs text-ink-muted">
          Internal status: <b className="text-ink">{STATUS_LABEL[job.status]}</b>
          {job.revisionCount > 0 && ` · ${job.revisionCount} revision cycle(s)`}
          {job.workOrderNo && ` · ${job.workOrderNo}`}
        </p>
      </Card>
      <Tabs<TabKey>
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'overview', label: 'Order & pricing' },
          { key: 'operations', label: 'Field operations', count: evidenceCount || undefined },
          { key: 'documents', label: 'Documents', count: docs.length },
          { key: 'activity', label: 'Audit trail', count: activity.length },
          { key: 'integrations', label: 'Integrations', count: integrations.length },
        ]}
      />
      {tab === 'overview' && <Overview job={job} />}
      {tab === 'operations' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <FieldDataPanel db={db} job={job} />
          <Card title="Data completeness" subtitle="Same rules as the QA/QC approval gate" className="xl:sticky xl:top-[72px] xl:self-start">
            {['in_progress', 'revision', 'qa_review', 'lab_testing', 'certified', 'closed'].includes(job.status) ? <ValidationList items={qaEvaluation(db, job.id).items} /> : <p className="text-xs text-ink-muted">Available once the survey has started.</p>}
          </Card>
        </div>
      )}
      {tab === 'documents' && (
        <Card title="Documents" subtitle="Generated as PDF with Job ID, verification QR code and demo watermark">
          <DocList docs={docs} jobId={job.id} empty="Documents appear once the order is confirmed." />
        </Card>
      )}
      {tab === 'activity' && (
        <Card title="Audit trail" subtitle="Every action on this Job ID across Command Center, SIM, DEV and integrations" pad={false}>
          <ol className="divide-y divide-line">
            {activity.map((a) => (
              <li key={a.id} className="flex gap-3 px-4 py-2.5">
                <span className="num w-[132px] shrink-0 text-2xs text-ink-muted">{fmtDateTime(a.at, true)}</span>
                <Badge tone={a.app === 'DEV' ? 'teal' : a.app === 'SIM' ? 'ocean' : a.app === 'CC' ? 'navy' : 'gray'} className="h-fit w-[78px] justify-center">
                  {a.app}
                </Badge>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-ink">{a.action}</p>
                  <p className="text-xs text-ink-muted">
                    {a.actorName}
                    {a.details ? ` · ${a.details}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}
      {tab === 'integrations' && (
        <Card title="Integration messages" subtitle="Simulated eProject, SIMLAB, e-Certificate, ERP and DEV sync – nothing leaves this browser" actions={<SimTag />} pad={false}>
          <div className="scroll-thin overflow-x-auto">
            <table className="table min-w-[760px]">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>System</th>
                  <th>Direction</th>
                  <th>Endpoint</th>
                  <th>Event</th>
                  <th>Status</th>
                  <th className="text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {integrations.map((m) => (
                  <tr key={m.id}>
                    <td className="num text-xs">{fmtDateTime(m.at, true)}</td>
                    <td className="font-medium">{m.system}</td>
                    <td className="text-xs">{m.direction}</td>
                    <td className="font-mono text-2xs">{m.endpoint}</td>
                    <td className="text-xs">{m.event}</td>
                    <td>
                      <Badge tone={m.status === 'success' || m.status === 'retried' ? 'teal' : m.status === 'queued' ? 'amber' : 'red'}>{m.status}</Badge>
                    </td>
                    <td className="num text-right text-xs">{m.latencyMs ? `${m.latencyMs} ms` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {integrations.length === 0 && <p className="py-6 text-center text-xs text-ink-muted">No integration messages for this job yet.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}

function JobActions({ job, onTab }: { job: Job; onTab: (t: TabKey) => void }) {
  const nav = useNavigate();
  const actor = useCCActor();
  const now = useNow(20_000);
  const canOrders = useCan('orders');
  const canDispatch = useCan('dispatch');
  const canClose = useCan('close');
  const canQa = useCan('qa');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [erpDraft, setErpDraft] = useState<Partial<ErpClassification>>({});
  const [cancelOpen, setCancelOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const sla = job.status === 'confirmed' ? dispatchSlaLeft(job, now) : undefined;
  const cancellable = ['new', 'confirmed', 'assigned', 'accepted'].includes(job.status);

  return (
    <>
      {sla !== undefined && <SlaChip minutesLeft={sla} label="Dispatch SLA" />}
      {(job.status === 'new' || job.status === 'confirmed') && canOrders && (
        <Link to={`/cc/orders/${job.id}/edit`} className="btn btn-secondary">
          <Pencil className="h-3.5 w-3.5" /> Edit
        </Link>
      )}
      {cancellable && canOrders && (
        <button className="btn btn-danger-outline" onClick={() => setCancelOpen(true)}>
          <Ban className="h-3.5 w-3.5" /> Cancel
        </button>
      )}
      {job.status === 'new' &&
        (canOrders ? (
          <button
            className="btn btn-primary"
            onClick={() => {
              setErpDraft(job.erp ?? suggestErp(job.serviceCodes, job.cargo.type));
              setConfirmOpen(true);
            }}
          >
            <ClipboardCheck className="h-4 w-4" /> Confirm order
          </button>
        ) : (
          <SwitchRoleHint perm="orders" />
        ))}
      {(job.status === 'confirmed' || job.status === 'assigned' || job.status === 'accepted') &&
        (canDispatch ? (
          <button className="btn btn-primary" onClick={() => nav(`/cc/dispatch?job=${job.id}`)}>
            <Users className="h-4 w-4" /> {job.status === 'confirmed' ? 'Assign surveyor' : 'Re-assign'}
          </button>
        ) : (
          job.status === 'confirmed' && <SwitchRoleHint perm="dispatch" />
        ))}
      {(job.status === 'in_progress' || job.status === 'revision') && (
        <button className="btn btn-primary" onClick={() => onTab('operations')}>
          <UserCheck className="h-4 w-4" /> Live field data
        </button>
      )}
      {job.status === 'lab_testing' && (
        <Link className="btn btn-primary" to={`/cc/lab?job=${job.id}`}>
          <FlaskConical className="h-4 w-4" /> Open SIMLAB
        </Link>
      )}
      {job.status === 'qa_review' && (
        <Link className="btn btn-primary" to={`/cc/qa/${job.id}`}>
          <ShieldCheck className="h-4 w-4" /> {canQa ? 'Review & approve' : 'Open QA/QC review'}
        </Link>
      )}
      {job.status === 'certified' &&
        (canClose ? (
          <button className="btn btn-teal" onClick={() => setCloseOpen(true)}>
            <CheckCircle2 className="h-4 w-4" /> Close job & issue invoice
          </button>
        ) : (
          <SwitchRoleHint perm="close" />
        ))}
      {job.status === 'closed' && job.invoiceId && (
        <Link className="btn btn-secondary" to={`/cc/billing/${job.invoiceId}`}>
          <Receipt className="h-4 w-4" /> View invoice
        </Link>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Confirm order ${job.id}?`}
        size="lg"
        confirmLabel="Confirm & issue work order"
        body={
          <div className="space-y-3">
            <p>
              {job.labRequired
                ? 'This issues the digital work order, opens the order in eProject and ERP and the analysis request in SIMLAB (all simulated), and starts the 2-hour dispatch SLA.'
                : 'This issues the digital work order, opens the order in eProject and ERP (simulated) and starts the 2-hour dispatch SLA.'}
            </p>
            <p className="rounded-md bg-canvas px-3 py-2 text-xs">
              Price: <b>{fmtIDR(job.pricing.total)}</b> incl. VAT · {job.pricing.lines.length} line(s)
            </p>
            <div>
              <p className="mb-2 text-xs font-semibold text-navy">{job.labRequired ? 'ERP classification (shared with SIMLAB)' : 'ERP classification'}</p>
              <ErpFields value={erpDraft} onChange={setErpDraft} errors={erpErrors(erpDraft)} />
              {!job.erp && <p className="mt-1.5 text-2xs text-ink-muted">Suggested from the services and cargo type – check before confirming.</p>}
            </div>
          </div>
        }
        onConfirm={() =>
          ok(() => confirmOrder(actor, job.id, erpDraft), `Order ${job.id} confirmed – work order issued`, [
            'eProject project and ERP sales order created (simulated)',
            ...(job.labRequired ? ['SIMLAB analysis request opened with the same ERP codes (simulated)'] : []),
            'Dispatch SLA started: assign a surveyor within 2 hours',
          ])
        }
      />
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel ${job.id}?`} tone="danger" confirmLabel="Cancel order" prompt="Reason (shared with customer)" minLength={5} onConfirm={(reason) => ok(() => cancelOrder(actor, job.id, reason), `${job.id} cancelled`)} />
      <ConfirmDialog
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title={`Close ${job.id}?`}
        tone="teal"
        confirmLabel="Close job & generate invoice"
        body={
          <div className="space-y-2">
            <p>Data is complete and the certificate is issued. Closing the job generates the invoice automatically in ERP (simulated) and releases it to the customer portal.</p>
            <p className="rounded-md bg-canvas px-3 py-2 text-xs">
              Invoice amount: <b>{fmtIDR(job.pricing.total)}</b>
            </p>
          </div>
        }
        onConfirm={() => {
          const inv = act(() => closeJob(actor, job.id), (i) => `Job closed – invoice ${i.invoiceNo} issued`);
          if (inv) nav(`/cc/billing/${inv.id}`);
          return !!inv;
        }}
      />
    </>
  );
}

/** ERP classification and the order numbers it produced in ERP and SIMLAB (simulated). */
function ErpCard({ job }: { job: Job }) {
  const t = job.erp ? erpTexts(job.erp) : undefined;
  return (
    <Card title="ERP & SIMLAB" subtitle="One classification for the ERP sales order and the SIMLAB analysis request" actions={<SimTag />}>
      {t ? (
        <KV
          items={[
            ['Bidang Jasa', t.bidangJasa],
            ['ERP Order Type', t.orderType],
            ['Kelompok Komoditi ERP', t.kelompokKomoditi],
            ['Objek Komoditi ERP', t.objekKomoditi],
          ]}
        />
      ) : (
        <Callout tone="warning" title="ERP classification not set yet">
          Orders from the SIM portal get Bidang Jasa and the ERP commodity fields from operations when the order is confirmed.
        </Callout>
      )}
      <KV
        className="mt-3 border-t border-line pt-3"
        items={[
          ['ERP sales order', job.erpOrderNo === PENDING_ERP_SYNC ? <Badge tone="amber">Queued – ERP unreachable</Badge> : job.erpOrderNo ?? 'Created on confirmation'],
          [
            'SIMLAB analysis request',
            !job.labRequired ? 'Not needed – no laboratory service' : job.simlabRequestNo === PENDING_SIMLAB_SYNC ? <Badge tone="amber">Queued – SIMLAB unreachable</Badge> : job.simlabRequestNo ?? 'Opened on confirmation',
          ],
        ]}
      />
    </Card>
  );
}

function Overview({ job }: { job: Job }) {
  const db = useDb();
  const v = db.vessels[job.vesselId];
  const c = db.customers[job.customerId];
  const loc = db.locations[job.locationId];
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Card title="Order">
          <KV
            items={[
              ['Job ID', <span className="num font-semibold">{job.id}</span>],
              ['Services', <span className="flex flex-wrap items-center gap-2">{svcNames(db, job)} <ServiceTags codes={job.serviceCodes} /></span>],
              ['Source', job.source === 'sim_portal' ? 'SIM customer portal' : job.source === 'eproject' ? 'eProject (simulated import)' : 'Order Hub'],
              ['Created', `${fmtDateTime(job.createdAt)} · ${db.users[job.createdBy]?.name ?? job.createdBy}`],
              ['Location', loc?.name],
              ['Requested start', job.scheduledStart ? fmtDateTime(job.scheduledStart) : '—'],
              ['Vessel ETA / ETD', `${job.eta ? fmtDateTime(job.eta) : '—'} / ${job.etd ? fmtDateTime(job.etd) : '—'}`],
              ['Cargo', `${job.cargo.description}${job.cargo.quantity ? ` · ${fmtNum(job.cargo.quantity)} ${job.cargo.unit ?? ''}` : ''}`],
              ['Customer reference', job.customerRef ?? '—'],
              ['Work order', job.workOrderNo ?? 'Issued on confirmation'],
              ['eProject reference', job.eProjectRef ? <span className="flex items-center gap-2">{job.eProjectRef} <SimTag>Sim</SimTag></span> : '—'],
              ['Laboratory', job.labRequired ? 'Required – samples go to SIMLAB after field work' : 'Not required'],
            ]}
          />
          {job.instructions && (
            <div className="mt-3 rounded-md bg-canvas px-3 py-2.5 text-[13px] text-ink-soft">
              <p className="mb-0.5 text-2xs font-semibold uppercase text-ink-muted">Instructions</p>
              {job.instructions}
            </div>
          )}
        </Card>
        <ErpCard job={job} />
        {job.containers && job.containers.length > 0 && (
          <Card title={`Containers (${job.containers.length})`} pad={false}>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Container no.</th>
                    <th>Size</th>
                    <th>Type</th>
                    <th>Seal</th>
                  </tr>
                </thead>
                <tbody>
                  {job.containers.map((x) => (
                    <tr key={x.number}>
                      <td className="font-mono font-semibold">{x.number}</td>
                      <td>{x.size} ft</td>
                      <td>{x.type}</td>
                      <td>{x.seal ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        <Card title="Pricing" subtitle={`Quoted ${fmtDateTime(job.pricing.quotedAt)} · tariff engine (mid tariffs)`} pad={false}>
          <div className="overflow-x-auto">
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
                {job.pricing.lines.map((l, i) => (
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
                  <td className="num text-right">{fmtIDR(job.pricing.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right text-ink-muted">
                    VAT {Math.round(job.pricing.taxRate * 100)}% (demo setting)
                  </td>
                  <td className="num text-right">{fmtIDR(job.pricing.tax)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right font-semibold text-navy">
                    Total
                  </td>
                  <td className="text-right">
                    <Money value={job.pricing.total} className="font-bold text-navy" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
        {job.attachments.length > 0 && (
          <Card title="Attachments">
            <ul className="space-y-1.5">
              {job.attachments.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="truncate">
                    {a.name} <span className="text-2xs text-ink-muted">({a.sizeKb} KB · {fmtDateTime(a.uploadedAt)})</span>
                  </span>
                  {a.dataUrl ? (
                    <a className="btn btn-secondary btn-sm" href={a.dataUrl} download={a.name}>
                      Download
                    </a>
                  ) : (
                    <span className="text-2xs text-ink-muted">metadata only</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <div className="space-y-4">
        <Card title="Vessel" actions={<Link to={`/cc/vessels/${v.id}`} className="btn btn-ghost btn-sm"><Ship className="h-3.5 w-3.5" /> Details</Link>}>
          <p className="font-heading text-base font-semibold text-navy">{v.name}</p>
          <p className="mb-2 text-xs text-ink-muted">
            {v.type} · {v.flag} · built {v.built}
          </p>
          <KV
            items={[
              ['IMO / MMSI', <span className="num">{v.imo} / {v.mmsi} <SimTag>Sim</SimTag></span>],
              ['LOA / LBP', `${v.loa} / ${v.lbp} m`],
              ['DWT', `${fmtNum(v.dwt)} t`],
              ['AIS status', `${v.navStatus.replace('_', ' ')} · ${v.speed.toFixed(1)} kn`],
            ]}
          />
        </Card>
        <Card title="Customer">
          <p className="text-[13px] font-semibold text-ink">{c?.name}</p>
          <p className="mb-2 text-xs text-ink-muted">
            {c?.accountTier} · {c?.industry}
          </p>
          <KV
            items={[
              ['PIC', `${c?.picName} · ${c?.picPhone}`],
              ['Payment terms', `${c?.paymentTermsDays} days`],
              ['Portal', c?.portalEnabled ? 'SIM portal active' : 'Not enabled'],
              ['Technical PIC', db.users[c?.technicalPicId ?? '']?.name ?? '—'],
            ]}
          />
        </Card>
        <Card title="Assignment">
          {sv ? (
            <>
              <p className="text-[13px] font-semibold text-ink">{sv.name}</p>
              <p className="mb-2 text-xs text-ink-muted">
                {sv.title} · {sv.yearsExperience} yrs
              </p>
              <KV
                items={[
                  ['Assigned', job.assignedAt ? fmtDateTime(job.assignedAt) : '—'],
                  ['Accepted', job.acceptedAt ? fmtDateTime(job.acceptedAt) : 'Awaiting'],
                  ['Started', job.startedAt ? fmtDateTime(job.startedAt) : '—'],
                ]}
              />
            </>
          ) : (
            <p className="text-xs text-ink-muted">No surveyor assigned yet.</p>
          )}
          {job.declineHistory && job.declineHistory.length > 0 && (
            <Callout tone="warning" className="mt-3" icon={<Lock />}>
              Declined by {job.declineHistory.map((d) => `${db.users[d.surveyorId]?.name} (${d.reason})`).join('; ')}
            </Callout>
          )}
        </Card>
        {job.qaComments.length > 0 && (
          <Card title="QA/QC notes">
            <ul className="space-y-2">
              {job.qaComments.map((q) => (
                <li key={q.id} className="text-xs">
                  <p className="font-semibold text-ink">
                    {q.kind === 'revision' ? <Send className="mr-1 inline h-3 w-3 text-red-600" /> : q.kind === 'approval' ? <FileCheck2 className="mr-1 inline h-3 w-3 text-teal-600" /> : null}
                    {db.users[q.by]?.name} · <span className="font-normal text-ink-muted">{fmtDateTime(q.at)}</span>
                  </p>
                  <p className="text-ink-soft">{q.text}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
