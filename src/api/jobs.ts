/** Order Hub, dispatch and job lifecycle (status transitions with guards). */
import type { Assignment, Attachment, ContainerItem, ErpClassification, Job, JobStatus, Report, ServerDB, ServiceCode, User } from '@/data/types';
import { commit, getDB, type Tx } from '@/store/db';
import { DAY, HOUR, MIN, nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtEProjectRef, fmtErpOrderNo, fmtJobId, fmtReportNo, fmtWorkOrderNo, parseContainerNo, uid } from '@/lib/ids';
import { completeErp, erpErrors } from '@/data/erpMaster';
import { fmtDateTime, fmtIDR } from '@/lib/format';
import { quote } from './pricing';
import { ApiError, assert, integrate, logAct, notifyTx, PENDING_ERP_SYNC, PENDING_SIMLAB_SYNC, type Actor, requirePerm } from './core';
import { analysisRequestPayload, cancelSimlabRequestTx, ensureSimlabRequestTx } from './lab';
import { generateInvoiceTx } from './billing';
import { haversineM } from './validation';

export const DISPATCH_SLA_MIN = 120;

export const STATUS_LABEL: Record<JobStatus, string> = {
  new: 'New Order',
  confirmed: 'Confirmed – awaiting dispatch',
  assigned: 'Surveyor Assigned',
  accepted: 'Accepted by Surveyor',
  in_progress: 'Inspection in Progress',
  lab_testing: 'Laboratory Testing',
  qa_review: 'QA/QC Review',
  revision: 'Revision Requested',
  certified: 'Certificate Issued',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

export const ACTIVE_FIELD: JobStatus[] = ['assigned', 'accepted', 'in_progress', 'revision'];
export const OPEN_STATUSES: JobStatus[] = ['new', 'confirmed', 'assigned', 'accepted', 'in_progress', 'lab_testing', 'qa_review', 'revision', 'certified'];

export interface OrderInput {
  customerId: string;
  serviceCodes: ServiceCode[];
  vesselId: string;
  locationId: string;
  cargo: Job['cargo'];
  boxCount?: number;
  tonnage?: number;
  containers?: ContainerItem[];
  eta?: string;
  etd?: string;
  scheduledStart?: string;
  instructions?: string;
  customerRef?: string;
  attachments?: Attachment[];
  priority?: Job['priority'];
  /** ERP classification (Order Hub only; SIM portal orders get it from operations at confirmation). */
  erp?: Partial<ErpClassification>;
}

const hasErpInput = (erp?: Partial<ErpClassification>) => !!erp && Object.values(erp).some(Boolean);

/** requireErp: Order Hub orders carry the ERP classification from the start; others need it by confirmation. */
export function validateOrder(db: ServerDB, input: OrderInput, opts: { requireErp?: boolean } = {}): string[] {
  const errs: string[] = [];
  if (!db.customers[input.customerId]) errs.push('Customer is required');
  if (!input.serviceCodes?.length) errs.push('Select at least one service');
  if (!db.vessels[input.vesselId]) errs.push('Vessel is required');
  if (!db.locations[input.locationId]) errs.push('Port / location is required');
  if (!input.cargo?.description?.trim()) errs.push('Cargo description is required');
  for (const code of input.serviceCodes ?? []) {
    const s = db.services[code];
    if (!s) continue;
    if (s.pricingUnit === 'per_box' && !(input.boxCount && input.boxCount > 0)) errs.push(`${s.shortName}: number of containers is required`);
    if (s.pricingUnit === 'per_mt' && !(input.tonnage && input.tonnage > 0)) errs.push(`${s.shortName}: cargo quantity (MT) is required`);
  }
  for (const c of input.containers ?? []) {
    if (!c.number?.trim()) errs.push('Container number cannot be empty');
    else if (!parseContainerNo(c.number).validFormat) errs.push(`Container ${c.number}: use ISO 6346 format (4 letters + 7 digits, e.g. DEMU 123456-7)`);
  }
  if (input.containers?.length && input.boxCount && input.containers.length > input.boxCount) errs.push('More container numbers than the number of boxes');
  if (input.scheduledStart && Number.isNaN(Date.parse(input.scheduledStart))) errs.push('Requested schedule is not a valid date');
  if (opts.requireErp || hasErpInput(input.erp)) errs.push(...erpErrors(input.erp));
  return errs;
}

export function quoteFor(db: ServerDB, input: Pick<OrderInput, 'serviceCodes' | 'boxCount' | 'tonnage' | 'customerId'>) {
  return quote({ serviceCodes: input.serviceCodes, boxCount: input.boxCount, tonnage: input.tonnage, tariffs: Object.values(db.tariffs), services: Object.values(db.services), customer: db.customers[input.customerId], quotedAt: nowIso() });
}

export function createOrder(actor: Actor, input: OrderInput, source: Job['source']): string {
  requirePerm(actor, actor.role === 'customer' ? 'sim' : 'orders');
  return commit((tx) => {
    const db = getDB();
    if (actor.role === 'customer') {
      const u = tx.must('users', actor.id);
      assert(u.customerId === input.customerId, 'Customers can only create orders for their own account');
    }
    const errs = validateOrder(db, input, { requireErp: source === 'order_hub' && actor.role !== 'customer' });
    if (errs.length) throw new ApiError('Please complete the order form', errs);
    const loc = tx.must('locations', input.locationId);
    const services = input.serviceCodes.map((c) => tx.must('services', c));
    const year = wibParts(nowMs()).year;
    const seqNo = tx.nextSeq('job');
    const id = fmtJobId(year, seqNo);
    assert(!tx.get('jobs', id), `Job ID ${id} already exists – reset the demo data`);
    const q = quoteFor(db, input);
    const { warnings: _w, ...pricing } = q;
    void _w;
    const now = nowIso();
    const boxCount = input.boxCount ? Math.max(input.boxCount, input.containers?.length ?? 0) : input.containers?.length || undefined;
    const job: Job = {
      id,
      status: 'new',
      source,
      customerId: input.customerId,
      branchId: loc.branchId,
      locationId: input.locationId,
      serviceCodes: input.serviceCodes,
      vesselId: input.vesselId,
      cargo: { ...input.cargo, quantity: input.cargo.quantity ?? input.tonnage ?? boxCount },
      containers: input.containers?.map((c) => ({ ...c, number: parseContainerNo(c.number).normalized })),
      boxCount,
      eta: input.eta,
      etd: input.etd,
      scheduledStart: input.scheduledStart ?? input.eta,
      instructions: input.instructions?.trim(),
      customerRef: input.customerRef?.trim(),
      attachments: input.attachments ?? [],
      pricing,
      priority: input.priority ?? 'normal',
      anchorage: loc.type === 'anchorage',
      labRequired: services.some((s) => s.labRequired),
      erp: actor.role === 'customer' ? undefined : completeErp(input.erp),
      reportIds: [],
      revisionCount: 0,
      qaComments: [],
      createdBy: actor.id,
      createdAt: now,
      submittedAt: now,
      updatedAt: now,
    };
    if (input.tonnage && !job.cargo.unit) job.cargo.unit = 'MT';
    tx.put('jobs', job);
    const customer = tx.must('customers', job.customerId);
    const vessel = tx.must('vessels', job.vesselId);
    logAct(tx, actor, actor.role === 'customer' ? 'Order submitted via SIM portal' : source === 'eproject' ? 'Order imported from eProject' : 'Order created in Order Hub', 'job', id, id, `${services.map((s) => s.shortName).join(' + ')} · ${vessel.name} · ${loc.name}`);
    notifyTx(tx, { title: `New order ${id}`, body: `${customer.name} requested ${services.map((s) => s.name).join(' + ')} at ${loc.name}.`, level: 'info', roles: ['ops'], jobId: id, link: `/cc/orders/${id}` });
    if (actor.role === 'customer') notifyTx(tx, { title: `Order received – ${id}`, body: 'Your request was received. Operations will confirm the order and assign a surveyor.', level: 'success', customerId: job.customerId, jobId: id, link: `/sim/jobs/${id}` });
    return id;
  });
}

export function updateOrder(actor: Actor, jobId: string, input: OrderInput) {
  requirePerm(actor, 'orders');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(job.status === 'new' || job.status === 'confirmed', 'Orders can only be edited before a surveyor is assigned');
    const db = getDB();
    const errs = validateOrder(db, input, { requireErp: true });
    if (errs.length) throw new ApiError('Please complete the order form', errs);
    const loc = tx.must('locations', input.locationId);
    const services = input.serviceCodes.map((c) => tx.must('services', c));
    const { warnings: _w, ...pricing } = quoteFor(db, input);
    void _w;
    const boxCount = input.boxCount ? Math.max(input.boxCount, input.containers?.length ?? 0) : input.containers?.length || undefined;
    const erp = completeErp(input.erp);
    const labRequired = services.some((s) => s.labRequired);
    tx.patch('jobs', jobId, {
      customerId: input.customerId,
      branchId: loc.branchId,
      locationId: input.locationId,
      serviceCodes: input.serviceCodes,
      vesselId: input.vesselId,
      cargo: { ...input.cargo, quantity: input.cargo.quantity ?? input.tonnage ?? boxCount },
      containers: input.containers?.map((c) => ({ ...c, number: parseContainerNo(c.number).normalized })),
      boxCount,
      eta: input.eta,
      etd: input.etd,
      scheduledStart: input.scheduledStart ?? input.eta,
      instructions: input.instructions?.trim(),
      customerRef: input.customerRef?.trim(),
      attachments: input.attachments ?? job.attachments,
      priority: input.priority ?? job.priority,
      anchorage: loc.type === 'anchorage',
      labRequired,
      erp,
      pricing,
      updatedAt: nowIso(),
    });
    // A confirmed order already exists in ERP (and SIMLAB): keep them in step with the edit.
    if (job.status === 'confirmed') {
      const erpChanged = JSON.stringify(erp) !== JSON.stringify(job.erp);
      if (job.erpOrderNo && (erpChanged || pricing.total !== job.pricing.total || job.customerId !== input.customerId))
        integrate(tx, 'ERP', 'outbound', 'PATCH /sales-orders/{id}', 'sales-order.updated', jobId, { jobId, erpOrderNo: job.erpOrderNo === PENDING_ERP_SYNC ? null : job.erpOrderNo, ...erp, subtotal: pricing.subtotal, total: pricing.total });
      if (labRequired && !job.simlabRequestNo) ensureSimlabRequestTx(tx, jobId);
      else if (!labRequired && job.simlabRequestNo) cancelSimlabRequestTx(tx, jobId, 'Laboratory service removed from the order');
      else if (labRequired && erpChanged) integrate(tx, 'SIMLAB', 'outbound', 'PATCH /analysis-requests/{id}', 'analysis-request.updated', jobId, analysisRequestPayload(tx, tx.must('jobs', jobId)));
    }
    logAct(tx, actor, 'Order updated', 'job', jobId, jobId, `Re-priced: ${fmtIDR(pricing.total)}`);
  });
}

/**
 * Confirmation issues the work order and opens the order in the other systems with one set of ERP codes:
 * eProject project, ERP sales order and – for laboratory jobs – the SIMLAB analysis request, which carries
 * the ERP order number so SIMLAB does not open a second order. All simulated.
 */
export function confirmOrder(actor: Actor, jobId: string, erpInput?: Partial<ErpClassification>) {
  requirePerm(actor, 'orders');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(job.status === 'new', `Only new orders can be confirmed (current: ${STATUS_LABEL[job.status]})`);
    assert(job.pricing.total > 0, 'Order has no valid price – check tariff, number of boxes or tonnage');
    const erpErrs = erpErrors(erpInput ?? job.erp);
    if (erpErrs.length) throw new ApiError('Complete the ERP classification before confirming', erpErrs);
    const erp = completeErp(erpInput ?? job.erp)!;
    const branch = tx.must('branches', job.branchId);
    const customer = tx.must('customers', job.customerId);
    const now = nowIso();
    const workOrderNo = fmtWorkOrderNo(branch.code, jobId);
    const eProjectRef = fmtEProjectRef(branch.code, jobId);
    const wo: Report = { id: `RPT-${jobId}-WO`, reportNo: fmtReportNo(jobId, 'WO'), jobId, type: 'work_order', title: 'Digital Work Order / E-Instruction', createdAt: now, createdBy: actor.id, approved: true, approvedAt: now, approvedBy: actor.id, visibleToCustomer: false };
    tx.put('reports', wo);
    integrate(tx, 'eProject', 'outbound', 'POST /projects', 'project.created', jobId, { jobId, workOrderNo, eProjectRef, branch: branch.code, services: job.serviceCodes, value: job.pricing.subtotal });
    const erpSent = integrate(tx, 'ERP', 'outbound', 'POST /sales-orders', 'sales-order.created', jobId, {
      idempotencyKey: jobId,
      jobId,
      workOrderNo,
      customer: customer.name,
      branch: branch.code,
      ...erp,
      lines: job.pricing.lines.map((l) => ({ description: l.description, qty: l.qty, unit: l.unit, unitPrice: l.unitPrice, amount: l.amount })),
      subtotal: job.pricing.subtotal,
      total: job.pricing.total,
    });
    const erpOrderNo = erpSent ? fmtErpOrderNo(jobId) : PENDING_ERP_SYNC;
    tx.patch('jobs', jobId, { status: 'confirmed', confirmedAt: now, workOrderNo, eProjectRef, erp, erpOrderNo, reportIds: [...job.reportIds.filter((r) => r !== wo.id), wo.id], updatedAt: now });
    const simlabRequestNo = ensureSimlabRequestTx(tx, jobId);
    const refs = [`eProject ${eProjectRef}`, `ERP ${erpSent ? erpOrderNo : 'queued'}`, simlabRequestNo ? `SIMLAB ${simlabRequestNo === PENDING_SIMLAB_SYNC ? 'queued' : simlabRequestNo}` : ''].filter(Boolean).join(' · ');
    logAct(tx, actor, 'Order confirmed – digital work order issued', 'job', jobId, jobId, `${workOrderNo} · ${refs} (simulated sync) · ${fmtIDR(job.pricing.total)}`);
    notifyTx(tx, { title: `Order confirmed – ${jobId}`, body: `Work order ${workOrderNo} issued. A surveyor will be assigned shortly.`, level: 'success', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
    notifyTx(tx, { title: `Ready for dispatch – ${jobId}`, body: `Assign a surveyor within ${DISPATCH_SLA_MIN / 60} h (dispatch SLA).`, level: 'info', roles: ['ops'], jobId, link: `/cc/dispatch?job=${jobId}` });
  });
}

export function cancelOrder(actor: Actor, jobId: string, reason: string) {
  requirePerm(actor, actor.role === 'customer' ? 'sim' : 'orders');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(reason.trim().length >= 5, 'Please give a cancellation reason');
    const allowed: JobStatus[] = actor.role === 'customer' ? ['new', 'confirmed'] : ['new', 'confirmed', 'assigned', 'accepted'];
    assert(allowed.includes(job.status), actor.role === 'customer' ? 'This order can no longer be cancelled from the portal – please contact operations' : 'Jobs can only be cancelled before the inspection starts');
    if (actor.role === 'customer') assert(tx.must('users', actor.id).customerId === job.customerId, 'Not your order');
    releaseAssignment(tx, job, 'reassigned');
    const now = nowIso();
    tx.patch('jobs', jobId, { status: 'cancelled', cancelledAt: now, cancelReason: reason.trim(), updatedAt: now });
    if (job.erpOrderNo) integrate(tx, 'ERP', 'outbound', 'POST /sales-orders/{id}/cancel', 'sales-order.cancelled', jobId, { jobId, erpOrderNo: job.erpOrderNo === PENDING_ERP_SYNC ? null : job.erpOrderNo, reason: reason.trim() });
    cancelSimlabRequestTx(tx, jobId, reason.trim());
    logAct(tx, actor, 'Order cancelled', 'job', jobId, jobId, reason.trim());
    notifyTx(tx, { title: `Order cancelled – ${jobId}`, body: reason.trim(), level: 'warning', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
    if (job.surveyorId) notifyTx(tx, { title: `Work order cancelled – ${jobId}`, body: reason.trim(), level: 'warning', userIds: [job.surveyorId], jobId });
    if (actor.role === 'customer') notifyTx(tx, { title: `Order cancelled by customer – ${jobId}`, body: reason.trim(), level: 'warning', roles: ['ops'], jobId, link: `/cc/orders/${jobId}` });
  });
}

function releaseAssignment(tx: Tx, job: Job, status: Assignment['status']) {
  for (const a of tx.all('assignments').filter((x) => x.jobId === job.id && x.status === 'active')) tx.patch('assignments', a.id, { status });
}

/* ---------------- Dispatch ---------------- */

export interface SurveyorOption {
  user: User;
  eligible: boolean;
  blocks: string[];
  warnings: string[];
  reasons: string[];
  /** Straight-line distance from the surveyor's home base to the site; null when either position is unknown. */
  distanceKm: number | null;
  workload: number;
  activeJobs: Job[];
}

export function surveyorWorkload(db: ServerDB, surveyorId: string) {
  return Object.values(db.jobs).filter((j) => j.surveyorId === surveyorId && ACTIVE_FIELD.includes(j.status));
}

export function expiredCerts(u: User, at = nowMs()) {
  return (u.certifications ?? []).filter((c) => Date.parse(c.expiresAt) < at);
}

export function dispatchOptions(db: ServerDB, jobId: string): SurveyorOption[] {
  const job = db.jobs[jobId];
  if (!job) return [];
  const loc = db.locations[job.locationId];
  const now = nowMs();
  const out: SurveyorOption[] = [];
  for (const u of Object.values(db.users)) {
    if (u.role !== 'surveyor') continue;
    const blocks: string[] = [];
    const warnings: string[] = [];
    const reasons: string[] = [];
    const missing = job.serviceCodes.filter((c) => !u.competencies?.includes(c));
    if (missing.length) blocks.push(`No competency for ${missing.map((c) => db.services[c]?.shortName ?? c).join(', ')}`);
    else reasons.push('Competent for all requested services');
    const exp = expiredCerts(u, now);
    if (exp.length) blocks.push(`Certification expired: ${exp.map((c) => `${c.name} (${fmtDateTime(c.expiresAt).split(',')[0]})`).join('; ')}`);
    const soon = (u.certifications ?? []).filter((c) => Date.parse(c.expiresAt) >= now && Date.parse(c.expiresAt) < now + 30 * DAY);
    if (soon.length) warnings.push(`Certification expiring within 30 days: ${soon.map((c) => c.name).join(', ')}`);
    if (u.availability === 'leave') blocks.push('On leave');
    if (u.availability === 'off_shift') warnings.push('Off shift');
    if (u.shift?.startsWith('Night')) warnings.push('Night shift roster');
    const active = surveyorWorkload(db, u.id).filter((j) => j.id !== jobId);
    if (active.length >= 3) warnings.push(`High workload (${active.length} active jobs)`);
    const distanceKm = u.homeBase && loc ? haversineM(u.homeBase, loc) / 1000 : null;
    if (distanceKm !== null && distanceKm > 150) warnings.push(`Based ${Math.round(distanceKm)} km away – travel required`);
    if (u.branchId === job.branchId) reasons.push('Same branch');
    if (active.length === 0) reasons.push('Available now (no active field job)');
    out.push({ user: u, eligible: blocks.length === 0, blocks, warnings, reasons, distanceKm, workload: active.length, activeJobs: active });
  }
  // No weighted score: a fixed order whose every key is shown on the candidate row.
  return out.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      Number(a.warnings.length > 0) - Number(b.warnings.length > 0) ||
      a.workload - b.workload ||
      (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
      a.user.name.localeCompare(b.user.name),
  );
}

export function assignSurveyor(actor: Actor, jobId: string, surveyorId: string) {
  requirePerm(actor, 'dispatch');
  return commit((tx) => {
    const db = getDB();
    const job = tx.must('jobs', jobId);
    assert(job.status === 'confirmed' || job.status === 'assigned', job.status === 'new' ? 'Confirm the order before dispatch' : `Cannot dispatch a job in status "${STATUS_LABEL[job.status]}"`);
    const opt = dispatchOptions(db, jobId).find((o) => o.user.id === surveyorId);
    assert(opt, 'Surveyor not found');
    if (!opt.eligible) throw new ApiError(`${opt.user.name} cannot be assigned`, opt.blocks);
    const now = nowIso();
    const reassign = job.status === 'assigned' && job.surveyorId && job.surveyorId !== surveyorId;
    if (job.status === 'assigned') releaseAssignment(tx, job, 'reassigned');
    const firstAssign = !job.assignedAt;
    const dispatchMinutes = firstAssign && job.confirmedAt ? Math.round((nowMs() - Date.parse(job.confirmedAt)) / MIN) : undefined;
    const asg: Assignment = { id: uid('ASG'), jobId, surveyorId, role: 'lead', assignedAt: now, assignedBy: actor.id, status: 'active', dispatchMinutes };
    tx.put('assignments', asg);
    tx.patch('jobs', jobId, { status: 'assigned', surveyorId, assignedAt: firstAssign ? now : job.assignedAt, updatedAt: now });
    const sv = opt.user;
    const vessel = tx.must('vessels', job.vesselId);
    const loc = tx.must('locations', job.locationId);
    integrate(tx, 'DEV Sync', 'outbound', 'PUSH /devices/work-orders', 'work_order.assigned', jobId, { jobId, surveyor: sv.name });
    logAct(tx, actor, reassign ? 'Surveyor re-assigned' : 'Surveyor assigned', 'assignment', asg.id, jobId, `${sv.name}${dispatchMinutes !== undefined ? ` · dispatch ${dispatchMinutes} min${dispatchMinutes > DISPATCH_SLA_MIN ? ' (SLA exceeded)' : ' (within 2 h SLA)'}` : ''}`);
    notifyTx(tx, { title: `New work order – ${jobId}`, body: `${db.services[job.serviceCodes[0]]?.name} · ${vessel.name} · ${loc.name}. Accept in DEV.`, level: 'info', userIds: [surveyorId], jobId, link: `/dev/jobs/${jobId}` });
    if (reassign && job.surveyorId) notifyTx(tx, { title: `Work order re-assigned – ${jobId}`, body: 'This job was re-assigned to another surveyor.', level: 'warning', userIds: [job.surveyorId], jobId });
    if (firstAssign) notifyTx(tx, { title: `Surveyor assigned – ${jobId}`, body: `${sv.name} will perform the survey (${loc.name}).`, level: 'info', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
    return asg;
  });
}

export function closeJob(actor: Actor, jobId: string) {
  requirePerm(actor, 'close');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(job.status === 'certified', 'Only jobs with an issued certificate can be closed ("Data complete? No → job cannot be closed")');
    assert(job.certificateId && tx.get('certificates', job.certificateId), 'Certificate missing – job cannot be closed');
    const now = nowIso();
    releaseAssignment(tx, job, 'completed');
    tx.patch('jobs', jobId, { status: 'closed', closedAt: now, updatedAt: now });
    logAct(tx, actor, 'Job closed', 'job', jobId, jobId, 'All mandatory data complete');
    const inv = generateInvoiceTx(tx, tx.must('jobs', jobId));
    tx.patch('jobs', jobId, { invoiceId: inv.id, invoicedAt: inv.issuedAt });
    return inv;
  });
}

/** Minutes left (negative = overdue) in the 2-hour dispatch SLA. */
export function dispatchSlaLeft(job: Job, now = nowMs()) {
  if (!job.confirmedAt) return undefined;
  return DISPATCH_SLA_MIN - (now - Date.parse(job.confirmedAt)) / MIN;
}

export const isOpen = (j: Job) => OPEN_STATUSES.includes(j.status);
export const HOURS = HOUR;
