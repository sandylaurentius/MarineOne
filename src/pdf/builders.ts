/**
 * PDF documents generated in the browser (jsPDF). Every document carries the
 * SUCOFINDO branding, the Job ID and a DEMO watermark; electronically approved documents
 * also carry a verification QR code. The Report of Inspection is the exception: it is a
 * form for wet-ink signatures, with no electronic approval line and no QR code.
 * Simulated values (hydrostatics, integrations, VA numbers) are labelled.
 */
import jsPDF from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { Evidence, Invoice, Job, RoiSignatory, ServerDB } from '@/data/types';
import logoUrl from '@/assets/sucofindo-logo.png';
import { fmtDate, fmtDateTime, fmtIDR, fmtNum } from '@/lib/format';
import { nowIso } from '@/lib/clock';
import { summarizeSurvey, type StageResult } from '@/lib/draftSurvey';
import { checklistItemsFor } from '@/data/checklist';
import { FORM_SCHEMAS } from '@/data/forms';
import { COAL_PARAMS, MINERAL_PARAMS } from '@/api/lab';
import { EVIDENCE_LABEL } from '@/api/validation';

export type DocKind = 'work_order' | 'inspection' | 'eir' | 'draft_survey' | 'coa' | 'certificate' | 'invoice' | 'ls' | 'lhv' | 'roi';

const NAVY: [number, number, number] = [16, 46, 80];
const OCEAN: [number, number, number] = [0, 125, 165];
const TEAL: [number, number, number] = [0, 184, 174];
const INK: [number, number, number] = [27, 42, 58];
const MUTED: [number, number, number] = [122, 138, 155];
const PAGE_W = 210;
const PAGE_H = 297;
const M = 16;

/** jsPDF standard fonts use WinAnsi encoding – replace characters it cannot render. */
const t = (s: unknown): string =>
  String(s ?? '')
    .replace(/[→⇒]/g, '->')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/Δ ?/g, 'Delta ')
    .replace(/ρ/g, 'rho')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/✓/g, 'OK')
    // The PDF core fonts (WinAnsi) have no glyphs for these – map them instead of silently dropping operators.
    .replace(/−/g, '-')
    .replace(/≈/g, '~')
    .replace(/Σ/g, 'Sum ')
    .replace(/₊/g, '+')
    .replace(/₋/g, '-')
    .replace(/[^\x00-\xFF–—•·…€]/g, '');

let logoData: Promise<string> | null = null;
function loadLogo() {
  if (!logoData)
    logoData = fetch(logoUrl)
      .then((r) => r.blob())
      .then((b) => new Promise<string>((res) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.readAsDataURL(b);
      }));
  return logoData;
}

/** Rasterise an SVG/JPEG data URL to a PNG/JPEG data URL usable by jsPDF. */
async function rasterize(src: string, maxW = 640): Promise<string | null> {
  if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/png')) return src;
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('image load failed'));
      img.src = src;
    });
    const w = Math.min(maxW, img.naturalWidth || 320);
    const h = Math.round(w * ((img.naturalHeight || 240) / (img.naturalWidth || 320)));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

export function verifyUrl(code: string) {
  const base = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  return `${base}#/verify/${encodeURIComponent(code)}`;
}

interface Ctx {
  doc: jsPDF;
  db: ServerDB;
  job: Job;
  y: number;
  title: string;
  docNo: string;
}

async function start(db: ServerDB, job: Job, title: string, docNo: string, subtitle?: string): Promise<Ctx> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `${title} – ${job.id}`, subject: 'MARINE ONE by SUCOFINDO – demo document', creator: 'Marine One prototype' });
  const logo = await loadLogo().catch(() => null);
  const ctx: Ctx = { doc, db, job, y: 0, title, docNo };
  drawHeader(ctx, logo, subtitle);
  return ctx;
}

function drawHeader(ctx: Ctx, logo: string | null, subtitle?: string) {
  const { doc } = ctx;
  if (logo) doc.addImage(logo, 'PNG', M, 10, 21, 14.6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text('MARINE ONE', M + 26, 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text('by SUCOFINDO · Integrated Marine TIC Platform', M + 26, 19.5);
  doc.text('Prototype demo document', M + 26, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...INK);
  doc.text(t(`Job ID  ${ctx.job.id}`), PAGE_W - M, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED);
  doc.text(t(ctx.docNo), PAGE_W - M, 18.5, { align: 'right' });
  doc.text(t(`Generated ${fmtDateTime(nowIso())} WIB`), PAGE_W - M, 23, { align: 'right' });
  doc.setDrawColor(...OCEAN);
  doc.setLineWidth(0.6);
  doc.line(M, 28, PAGE_W - M, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text(t(ctx.title), M, 38);
  let y = 38;
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(t(subtitle), M, 43.5);
    y = 43.5;
  }
  ctx.y = y + 7;
}

function finish(ctx: Ctx, extraFooter?: string) {
  const { doc } = ctx;
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    // watermark
    doc.saveGraphicsState();
    doc.setGState(new (doc as unknown as { GState: new (o: object) => unknown }).GState({ opacity: 0.08 }) as never);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(40);
    doc.setTextColor(...NAVY);
    doc.text('DEMO – NOT A VALID DOCUMENT', PAGE_W / 2, PAGE_H / 2 + 10, { align: 'center', angle: 32 });
    doc.restoreGraphicsState();
    // footer
    doc.setDrawColor(227, 233, 240);
    doc.setLineWidth(0.3);
    doc.line(M, PAGE_H - 14, PAGE_W - M, PAGE_H - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(t(`MARINE ONE by SUCOFINDO · ${ctx.title} · Job ID ${ctx.job.id}`), M, PAGE_H - 9.5);
    doc.text(t(extraFooter ?? 'Prototype for demonstration – fictional data, simulated integrations. Not a certified SUCOFINDO document.'), M, PAGE_H - 6);
    doc.text(`Page ${i} of ${n}`, PAGE_W - M, PAGE_H - 9.5, { align: 'right' });
  }
}

function ensure(ctx: Ctx, needed: number) {
  if (ctx.y + needed > PAGE_H - 22) {
    ctx.doc.addPage();
    ctx.y = 20;
  }
}

function section(ctx: Ctx, title: string) {
  ensure(ctx, 14);
  const { doc } = ctx;
  doc.setFillColor(238, 243, 248);
  doc.rect(M, ctx.y - 4.2, PAGE_W - 2 * M, 6.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text(t(title.toUpperCase()), M + 2, ctx.y);
  ctx.y += 5;
}

function para(ctx: Ctx, text: string, size = 9, color: [number, number, number] = INK) {
  const { doc } = ctx;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  const lines = doc.splitTextToSize(t(text), PAGE_W - 2 * M);
  ensure(ctx, lines.length * size * 0.45 + 2);
  doc.text(lines, M, ctx.y);
  ctx.y += lines.length * size * 0.42 + 2.5;
}

function kv(ctx: Ctx, rows: [string, unknown][], cols: 1 | 2 = 2) {
  const body: RowInput[] = [];
  if (cols === 2) {
    for (let i = 0; i < rows.length; i += 2) {
      const a = rows[i];
      const b = rows[i + 1];
      body.push([t(a[0]), t(a[1] ?? '—'), b ? t(b[0]) : '', b ? t(b[1] ?? '—') : '']);
    }
  } else rows.forEach((r) => body.push([t(r[0]), t(r[1] ?? '—')]));
  autoTable(ctx.doc, {
    startY: ctx.y,
    body,
    theme: 'plain',
    margin: { left: M, right: M },
    styles: { fontSize: 8.5, cellPadding: { top: 1.1, bottom: 1.1, left: 1.5, right: 2 }, textColor: INK, overflow: 'linebreak' },
    columnStyles: cols === 2 ? { 0: { textColor: MUTED, cellWidth: 32 }, 1: { fontStyle: 'bold', cellWidth: 57 }, 2: { textColor: MUTED, cellWidth: 32 }, 3: { fontStyle: 'bold' } } : { 0: { textColor: MUTED, cellWidth: 48 }, 1: { fontStyle: 'bold' } },
  });
  ctx.y = (ctx.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
}

function table(ctx: Ctx, head: string[], body: unknown[][], opts: { colStyles?: Record<number, object>; fontSize?: number; foot?: unknown[][] } = {}) {
  autoTable(ctx.doc, {
    startY: ctx.y,
    head: [head.map(t)],
    body: body.map((r) => r.map(t)),
    foot: opts.foot?.map((r) => r.map(t)),
    theme: 'grid',
    margin: { left: M, right: M },
    styles: { fontSize: opts.fontSize ?? 8, cellPadding: 1.6, textColor: INK, lineColor: [227, 233, 240], lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: (opts.fontSize ?? 8) - 0.2 },
    footStyles: { fillColor: [238, 243, 248], textColor: NAVY, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: opts.colStyles,
  });
  ctx.y = (ctx.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
}

async function qr(text: string) {
  return QRCode.toDataURL(text, { margin: 1, width: 260, color: { dark: '#102E50', light: '#FFFFFF' } });
}

async function verificationBlock(ctx: Ctx, code: string, label = 'Scan to verify this document') {
  ensure(ctx, 36);
  const img = await qr(verifyUrl(code));
  const { doc } = ctx;
  doc.setDrawColor(227, 233, 240);
  doc.roundedRect(M, ctx.y, PAGE_W - 2 * M, 30, 1.5, 1.5);
  doc.addImage(img, 'PNG', M + 3, ctx.y + 3, 24, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text(t(label), M + 31, ctx.y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...INK);
  doc.text(t(`Verification code: ${code}`), M + 31, ctx.y + 14.5);
  doc.setTextColor(...MUTED);
  doc.text(t('Opens the Marine One verification page (demo). The page confirms the Job ID, document number and status.'), M + 31, ctx.y + 19.5);
  doc.text(t(verifyUrl(code)).slice(0, 110), M + 31, ctx.y + 24);
  ctx.y += 35;
}

function signature(ctx: Ctx, left: [string, string, string], right?: [string, string, string]) {
  ensure(ctx, 30);
  const { doc } = ctx;
  const draw = (x: number, [role, name, date]: [string, string, string]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(t(role), x, ctx.y);
    doc.setDrawColor(...TEAL);
    doc.setLineWidth(0.4);
    doc.line(x, ctx.y + 13, x + 62, ctx.y + 13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK);
    doc.text(t(name), x, ctx.y + 17.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(t(date), x, ctx.y + 21.5);
    doc.setFontSize(7);
    doc.text('Digitally approved in Marine One (demo)', x, ctx.y + 9);
  };
  draw(M, left);
  if (right) draw(PAGE_W / 2 + 4, right);
  ctx.y += 28;
}

function jobFacts(ctx: Ctx) {
  const { db, job } = ctx;
  const v = db.vessels[job.vesselId];
  const c = db.customers[job.customerId];
  const loc = db.locations[job.locationId];
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  kv(ctx, [
    ['Customer', c?.name],
    ['Service', job.serviceCodes.map((s) => db.services[s]?.name).join(' + ')],
    ['Vessel', v ? `${v.name} (${v.type})` : '—'],
    ['IMO / Flag', v ? `${v.imo} (simulated) · ${v.flag}` : '—'],
    ['Location', loc?.name],
    ['Branch', db.branches[job.branchId]?.name],
    ['Surveyor', sv?.name ?? 'Not assigned'],
    ['Customer ref.', job.customerRef ?? '—'],
    ['Work order', job.workOrderNo ?? '—'],
    ['eProject ref.', job.eProjectRef ? `${job.eProjectRef} (simulated)` : '—'],
  ]);
}

async function evidenceGrid(ctx: Ctx, evidence: Evidence[], max = 9) {
  const list = evidence.slice(0, max);
  if (!list.length) return;
  const cols = 3;
  const gap = 4;
  const w = (PAGE_W - 2 * M - gap * (cols - 1)) / cols;
  const h = w * 0.75;
  for (let i = 0; i < list.length; i += cols) {
    ensure(ctx, h + 14);
    for (let c = 0; c < cols && i + c < list.length; c++) {
      const e = list[i + c];
      const x = M + c * (w + gap);
      const img = await rasterize(e.src ?? e.thumb);
      if (img) ctx.doc.addImage(img, img.startsWith('data:image/png') ? 'PNG' : 'JPEG', x, ctx.y, w, h);
      else {
        ctx.doc.setDrawColor(200);
        ctx.doc.rect(x, ctx.y, w, h);
      }
      ctx.doc.setFont('helvetica', 'bold');
      ctx.doc.setFontSize(7);
      ctx.doc.setTextColor(...INK);
      ctx.doc.text(t(`${EVIDENCE_LABEL[e.category]} – ${e.object}`).slice(0, 52), x, ctx.y + h + 3.2);
      ctx.doc.setFont('helvetica', 'normal');
      ctx.doc.setTextColor(...MUTED);
      const gps = e.lat !== undefined ? `${e.lat.toFixed(5)}, ${e.lng?.toFixed(5)}${e.gpsSource === 'simulated' ? ' (SIMULATED)' : ''}` : 'GPS n/a';
      ctx.doc.text(t(`${fmtDateTime(e.capturedAt)} · ${gps}`).slice(0, 60), x, ctx.y + h + 6.6);
    }
    ctx.y += h + 10;
  }
  if (evidence.length > max) para(ctx, `+ ${evidence.length - max} further evidence item(s) stored in Marine One under Job ID ${ctx.job.id}.`, 8, MUTED);
}

/* ---------------- documents ---------------- */

async function workOrder(db: ServerDB, job: Job) {
  const ctx = await start(db, job, 'Digital Work Order / E-Instruction', job.workOrderNo ?? `WO pending – ${job.id}`, `Issued ${fmtDateTime(job.confirmedAt ?? job.createdAt)} WIB`);
  jobFacts(ctx);
  section(ctx, 'Schedule & cargo');
  kv(ctx, [
    ['Requested start', job.scheduledStart ? fmtDateTime(job.scheduledStart) : '—'],
    ['Vessel ETA', job.eta ? fmtDateTime(job.eta) : '—'],
    ['Cargo', job.cargo.description],
    ['Quantity', job.cargo.quantity ? `${fmtNum(job.cargo.quantity)} ${job.cargo.unit ?? (job.boxCount ? 'boxes' : '')}` : job.boxCount ? `${job.boxCount} boxes` : '—'],
    ['Priority', job.priority === 'urgent' ? 'URGENT' : 'Normal'],
    ['Laboratory', job.labRequired ? 'Required (SIMLAB)' : 'Not required'],
  ]);
  if (job.containers?.length) table(ctx, ['Container no.', 'Size', 'Type', 'Seal'], job.containers.map((c) => [c.number, `${c.size} ft`, c.type, c.seal ?? '—']));
  for (const code of job.serviceCodes) {
    const s = db.services[code];
    if (!s) continue;
    section(ctx, `Scope – ${s.name}`);
    para(ctx, `${s.description} Reference: ${s.sopRef} (demo reference).`);
    table(ctx, ['#', 'Scope item'], s.scope.map((x, i) => [i + 1, x]), { colStyles: { 0: { cellWidth: 10 } } });
    table(ctx, ['Mandatory evidence', 'Minimum'], s.requiredEvidence.map((r) => [EVIDENCE_LABEL[r.category], r.min]), { colStyles: { 1: { cellWidth: 25, halign: 'center' } } });
  }
  section(ctx, 'Assigned equipment & calibration');
  const eq = job.equipmentIds.map((id) => db.equipment[id]).filter(Boolean);
  if (eq.length) table(ctx, ['Tag', 'Equipment', 'Serial', 'Calibration due'], eq.map((e) => [e.tag, e.name, e.serial, fmtDate(e.calibrationDue)]));
  else para(ctx, 'Equipment is allocated at dispatch.', 8.5, MUTED);
  section(ctx, 'Safety requirements (mandatory before start)');
  table(ctx, ['Group', 'Checklist item'], checklistItemsFor(job).map((i) => [i.group, i.label]));
  if (job.instructions) {
    section(ctx, 'Instructions');
    para(ctx, job.instructions);
  }
  await verificationBlock(ctx, `WO-${job.id}`, 'Work order verification');
  finish(ctx);
  return { doc: ctx.doc, filename: `${job.id}_WorkOrder.pdf` };
}

async function fieldReport(db: ServerDB, job: Job, kind: 'eir' | 'inspection') {
  const insp = db.inspections[job.id];
  const rep = Object.values(db.reports).find((r) => r.jobId === job.id && (r.type === 'eir' || r.type === 'inspection' || r.type === 'draft_survey'));
  const title = kind === 'eir' ? 'Digital EIR & Container Survey Report' : `${db.services[job.serviceCodes[0]]?.shortName ?? ''} Inspection Report`;
  const ctx = await start(db, job, title, rep?.reportNo ?? `RPT/${job.id}`, `${rep?.approved ? 'Approved by QA/QC' : 'Draft – pending QA/QC approval'} · inspection ${insp?.checkIn ? fmtDateTime(insp.checkIn.at) : '—'} WIB`);
  jobFacts(ctx);
  if (insp?.checkIn) {
    section(ctx, 'Site check-in & safety');
    kv(ctx, [
      ['Check-in time', fmtDateTime(insp.checkIn.at)],
      ['Position', `${insp.checkIn.lat.toFixed(5)}, ${insp.checkIn.lng.toFixed(5)}${insp.checkIn.source === 'simulated' ? ' (SIMULATED GPS)' : ' (device GPS)'}`],
      ['Distance to site', `${fmtNum(insp.checkIn.distanceM)} m`],
      ['Safety checklist', insp.checklist?.completedAt ? `Completed ${fmtDateTime(insp.checklist.completedAt)}` : 'Incomplete'],
    ]);
  }
  const eir = insp?.eir;
  if (eir) {
    section(ctx, 'Equipment interchange receipt (EIR)');
    kv(ctx, [
      ['EIR no.', eir.eirNo],
      ['Container no.', eir.containerNo],
      ['Size / type', `${eir.size} ft · ${eir.type}`],
      ['ISO code', eir.isoCode],
      ['Seal no.', eir.seal],
      ['Location', eir.location],
      ['Movement', eir.movement],
      ['Cleanliness', eir.cleanliness],
      ['Overall condition', eir.overallCondition],
      ['Damage records', eir.damages.length],
    ]);
    if (eir.damages.length)
      table(
        ctx,
        ['#', 'Component', 'Location', 'Damage', 'Severity', 'Size (cm)', 'Repair', 'Condition'],
        eir.damages.map((d, i) => [i + 1, d.component.replace('_', ' '), d.locationLabel, d.type, d.severity, [d.length, d.width, d.depth].filter((x) => x !== undefined).join(' × ') || '—', d.repair, d.condition]),
        { fontSize: 7.5 },
      );
    if (eir.remarks) para(ctx, `Remarks: ${eir.remarks}`);
  }
  const forms = insp?.forms ?? {};
  for (const code of job.serviceCodes) {
    const s = db.services[code];
    const schema = s ? FORM_SCHEMAS[s.module] : undefined;
    const data = forms[code];
    if (!schema || !data) continue;
    section(ctx, `${s!.name} – field data`);
    table(ctx, ['Group', 'Field', 'Value'], schema.filter((f) => data[f.key] !== undefined && data[f.key] !== '').map((f) => [f.group, f.label, typeof data[f.key] === 'boolean' ? (data[f.key] ? 'Yes' : 'No') : f.type === 'datetime' ? fmtDateTime(String(data[f.key])) : `${data[f.key]}${f.unit ? ' ' + f.unit : ''}`]), { fontSize: 7.5 });
  }
  section(ctx, 'Findings & conclusion');
  para(ctx, insp?.findings || 'No findings recorded.');
  const ev = Object.values(db.evidence).filter((e) => e.jobId === job.id && !e.deleted);
  section(ctx, `Photo evidence (${ev.length} items, geo-tagged & time-stamped)`);
  await evidenceGrid(ctx, ev, kind === 'eir' ? 9 : 6);
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  const qa = job.qaReviewerId ? db.users[job.qaReviewerId] : undefined;
  if (insp?.declaration?.accepted) para(ctx, `Surveyor declaration accepted by ${insp.declaration.name} on ${fmtDateTime(insp.declaration.at)}: the data and evidence in this report were captured by me on site and are complete and true.`, 8, MUTED);
  signature(ctx, ['Field surveyor', sv?.name ?? '—', job.fieldSubmittedAt ? fmtDateTime(job.fieldSubmittedAt) : '—'], ['QA/QC reviewer', qa && job.approvedAt ? qa.name : 'Pending review', job.approvedAt ? fmtDateTime(job.approvedAt) : '—']);
  const cert = job.certificateId ? db.certificates[job.certificateId] : undefined;
  await verificationBlock(ctx, cert?.verificationCode ?? `RPT-${job.id}`);
  finish(ctx);
  return { doc: ctx.doc, filename: `${job.id}_${kind === 'eir' ? 'EIR_Report' : 'Inspection_Report'}.pdf` };
}

function stageTable(ctx: Ctx, label: string, r: StageResult) {
  section(ctx, `${label} draft survey`);
  table(
    ctx,
    ['Step', 'Formula', 'Value'],
    r.steps.map((s) => [s.label, s.formula, `${fmtNum(s.value, s.dp)} ${s.unit}`]),
    { fontSize: 7.2, colStyles: { 0: { cellWidth: 55 }, 2: { cellWidth: 32, halign: 'right' } } },
  );
}

async function draftReport(db: ServerDB, job: Job) {
  const insp = db.inspections[job.id];
  const v = db.vessels[job.vesselId];
  const ctx = await start(db, job, 'Draft Survey Report', `RPT/${job.id}/DS`, 'Calculation with SIMULATED hydrostatic data – demonstration, not a certified method');
  jobFacts(ctx);
  section(ctx, 'Vessel particulars (simulated)');
  kv(ctx, [
    ['LBP', `${v.lbp} m`],
    ['Beam', `${v.beam} m`],
    ['Summer draft', `${v.summerDraft} m`],
    ['Lightship', `${fmtNum(v.lightship)} t`],
    ['DWT', `${fmtNum(v.dwt)} t`],
    ['Draft marks', v.draftMarks ? `F ${v.draftMarks.fwdFromFP.toFixed(2)} m aft of FP · A ${v.draftMarks.aftFromAP.toFixed(2)} m fwd of AP` : '—'],
  ]);
  const ds = insp?.draftSurvey;
  if (!ds) {
    para(ctx, 'No draft survey data recorded.');
  } else {
    const sum = summarizeSurvey(v, ds.stages, ds.operation, ds.blQuantity);
    table(
      ctx,
      ['Stage', 'Time', 'F (P/S)', 'M (P/S)', 'A (P/S)', 'Density', 'Deductibles'],
      ds.stages.map((s) => [s.stage, fmtDateTime(s.at), `${s.readings.fwdP} / ${s.readings.fwdS}`, `${s.readings.midP} / ${s.readings.midS}`, `${s.readings.aftP} / ${s.readings.aftS}`, s.density, `${fmtNum(s.deductibles.ballast + s.deductibles.freshWater + s.deductibles.fuelOil + s.deductibles.dieselOil + s.deductibles.lubOil + s.deductibles.others)} t`]),
      { fontSize: 7.5 },
    );
    if (sum.initial) stageTable(ctx, 'Initial', sum.initial);
    if (sum.intermediate) stageTable(ctx, 'Intermediate', sum.intermediate);
    if (sum.final) stageTable(ctx, 'Final', sum.final);
    section(ctx, 'Result');
    kv(ctx, [
      ['Operation', ds.operation === 'loading' ? 'Loading' : 'Discharging'],
      ['Cargo by draft survey', sum.cargo !== undefined ? `${fmtNum(sum.cargo, 3)} MT` : 'Incomplete'],
      ['Bill of lading', ds.blQuantity ? `${fmtNum(ds.blQuantity, 3)} MT` : '—'],
      ['Difference', sum.blDifference !== undefined ? `${fmtNum(sum.blDifference, 3)} MT (${sum.blDifferencePct?.toFixed(2)}%)` : '—'],
      ['Ship constant (initial)', sum.initial ? `${fmtNum(sum.initial.constant, 1)} t` : '—'],
      ['Intermediate cargo', sum.intermediateCargo !== undefined ? `${fmtNum(sum.intermediateCargo, 1)} MT` : '—'],
    ]);
    para(ctx, 'Hydrostatic particulars are generated by a simulated model for demonstration purposes. Corrections for keel thickness, list and squat are not applied. Results must not be used for commercial settlement.', 7.5, MUTED);
  }
  const lab = Object.values(db.labSamples).find((s) => s.jobId === job.id);
  const res = lab ? Object.values(db.labResults).find((r) => r.sampleId === lab.id) : undefined;
  if (lab) {
    section(ctx, 'Quality (SIMLAB – simulated integration)');
    kv(ctx, [
      ['Sample no.', lab.sampleNo],
      ['COA no.', lab.coaNo ?? 'Pending'],
      ['Laboratory', lab.lab],
      ['Status', lab.status.replace('_', ' ')],
    ]);
    if (res) table(ctx, ['Parameter', 'Result'], Object.entries(res.values).map(([k, val]) => [k, fmtNum(val, 2)]), { fontSize: 7.5 });
  }
  section(ctx, 'Findings');
  para(ctx, insp?.findings || '—');
  const ev = Object.values(db.evidence).filter((e) => e.jobId === job.id && !e.deleted);
  if (ev.length) {
    section(ctx, `Evidence (${ev.length})`);
    await evidenceGrid(ctx, ev, 6);
  }
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  const qa = job.qaReviewerId ? db.users[job.qaReviewerId] : undefined;
  signature(ctx, ['Field surveyor', sv?.name ?? '—', job.fieldSubmittedAt ? fmtDateTime(job.fieldSubmittedAt) : '—'], ['QA/QC reviewer', qa && job.approvedAt ? qa.name : 'Pending review', job.approvedAt ? fmtDateTime(job.approvedAt) : '—']);
  const cert = job.certificateId ? db.certificates[job.certificateId] : undefined;
  await verificationBlock(ctx, cert?.verificationCode ?? `RPT-${job.id}-DS`);
  finish(ctx, 'Prototype – simulated hydrostatic data and integrations. Not a certified draft survey.');
  return { doc: ctx.doc, filename: `${job.id}_Draft_Survey_Report.pdf` };
}

async function coa(db: ServerDB, job: Job) {
  const s = Object.values(db.labSamples).find((x) => x.jobId === job.id);
  const res = s ? Object.values(db.labResults).find((r) => r.sampleId === s.id) : undefined;
  const ctx = await start(db, job, 'Certificate of Analysis', s?.coaNo ?? 'COA pending', `${s?.lab ?? ''} · SIMLAB ref. ${s?.simlabRef ?? '—'} (simulated)`);
  jobFacts(ctx);
  if (s) {
    section(ctx, 'Sample');
    kv(ctx, [
      ['Sample no.', s.sampleNo],
      ['Description', s.description],
      ['Seal no.', s.sealNo],
      ['Gross mass', s.massKg ? `${fmtNum(s.massKg)} kg` : '—'],
      ['Collected', fmtDateTime(s.collectedAt)],
      ['Received', s.receivedAt ? fmtDateTime(s.receivedAt) : '—'],
    ]);
    const params = s.type === 'mineral' ? MINERAL_PARAMS : COAL_PARAMS;
    if (res) {
      section(ctx, 'Results');
      table(
        ctx,
        ['Parameter', 'Basis', 'Unit', 'Result', 'Specification', 'Status'],
        params.map((p) => {
          const val = res.values[p.key];
          const spec = s.spec[p.key];
          const specTxt = spec ? [spec.min !== undefined ? `min ${spec.min}` : '', spec.max !== undefined ? `max ${spec.max}` : ''].filter(Boolean).join(' / ') || '—' : '—';
          const ok = val === undefined || !spec ? '—' : (spec.min === undefined || val >= spec.min) && (spec.max === undefined || val <= spec.max) ? 'Within spec' : 'Off spec';
          return [p.label, p.basis, p.unit, val === undefined ? '—' : fmtNum(val, p.unit === 'kcal/kg' ? 0 : 2), specTxt, ok];
        }),
        { fontSize: 7.8 },
      );
      const officer = db.users[res.enteredBy];
      const verifier = res.verifiedBy ? db.users[res.verifiedBy] : undefined;
      signature(ctx, ['Analyst', officer?.name ?? '—', fmtDateTime(res.enteredAt)], ['Verified by', verifier?.name ?? 'Pending', res.verifiedAt ? fmtDateTime(res.verifiedAt) : '—']);
      if (res.verifiedBy && res.verifiedBy === res.enteredBy) para(ctx, 'Note: results were entered and verified by the same officer, which the demo allows for convenience. Production would enforce four-eyes verification by a second officer.', 7.5, MUTED);
    } else para(ctx, 'Results not yet entered.');
  }
  para(ctx, 'Laboratory results are simulated for demonstration. Test method references are illustrative.', 7.5, MUTED);
  await verificationBlock(ctx, `COA-${job.id}`);
  finish(ctx);
  return { doc: ctx.doc, filename: `${job.id}_COA.pdf` };
}

async function certificate(db: ServerDB, job: Job) {
  const cert = job.certificateId ? db.certificates[job.certificateId] : undefined;
  if (!cert) throw new Error('Certificate not issued yet');
  const svc = db.services[job.serviceCodes[0]];
  const ctx = await start(db, job, cert.title, cert.certNo, `e-Certificate ref. ${cert.eCertRef} (simulated) · issued ${fmtDateTime(cert.issuedAt)} WIB`);
  const { doc } = ctx;
  const v = db.vessels[job.vesselId];
  const c = db.customers[job.customerId];
  const loc = db.locations[job.locationId];
  const insp = db.inspections[job.id];
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.8);
  doc.rect(M - 4, 31, PAGE_W - 2 * M + 8, PAGE_H - 52);
  doc.setLineWidth(0.25);
  doc.rect(M - 2.5, 32.5, PAGE_W - 2 * M + 5, PAGE_H - 55);
  para(ctx, `This is to certify that, at the request of ${c?.name ?? 'the customer'}, a surveyor of PT SUCOFINDO attended ${loc?.name ?? 'the location'} and carried out the ${svc?.name ?? 'survey'} described below under Job ID ${job.id}.`, 10);
  section(ctx, 'Particulars');
  kv(ctx, [
    ['Vessel', v ? `${v.name} · IMO ${v.imo} (simulated)` : '—'],
    ['Location', loc?.name],
    ['Date of inspection', insp?.checkIn ? fmtDate(insp.checkIn.at) : job.startedAt ? fmtDate(job.startedAt) : '—'],
    ['Cargo / object', job.containers?.length ? job.containers.map((x) => x.number).join(', ') : job.cargo.description],
    ['Work order', job.workOrderNo],
    ['Report', Object.values(db.reports).filter((r) => r.jobId === job.id && r.type !== 'work_order' && r.type !== 'coa').map((r) => r.reportNo).join(', ') || '—'],
  ]);
  section(ctx, 'Result');
  const eir = insp?.eir;
  if (eir) para(ctx, `Container ${eir.containerNo} (${eir.size} ft ${eir.type}, seal ${eir.seal}) was found: ${eir.overallCondition.toUpperCase()}. ${eir.damages.length} damage record(s) documented with geo-tagged photo evidence${eir.damages.length ? ': ' + eir.damages.map((d) => `${d.type.toLowerCase()} on ${d.component.replace('_', ' ')} (${d.severity.toLowerCase()})`).join('; ') : ''}.`, 9.5);
  if (insp?.draftSurvey) {
    const sum = summarizeSurvey(v, insp.draftSurvey.stages, insp.draftSurvey.operation, insp.draftSurvey.blQuantity);
    if (sum.cargo !== undefined) para(ctx, `Quantity of cargo ${insp.draftSurvey.operation === 'loading' ? 'loaded' : 'discharged'} as determined by draft survey: ${fmtNum(sum.cargo, 3)} metric tons (calculated with simulated hydrostatic data – demonstration).`, 9.5);
  }
  const s = Object.values(db.labSamples).find((x) => x.jobId === job.id);
  if (s?.coaNo) para(ctx, `Quality as per Certificate of Analysis ${s.coaNo} (${s.lab}).`, 9.5);
  if (insp?.findings) para(ctx, `Findings: ${insp.findings}`, 9);
  para(ctx, 'This certificate is issued based on the inspection performed and the evidence available at the time and place of inspection. It reflects the findings at that time only.', 8, MUTED);
  const qa = db.users[cert.issuedBy];
  signature(ctx, ['For and on behalf of PT SUCOFINDO (demo)', qa?.name ?? 'QA/QC Reviewer', `QA/QC Reviewer · ${fmtDateTime(cert.issuedAt)}`]);
  await verificationBlock(ctx, cert.verificationCode, 'Scan to verify this e-Certificate');
  finish(ctx, 'DEMO e-Certificate – fictional data. e-Certificate integration is simulated; not a valid SUCOFINDO certificate.');
  return { doc: ctx.doc, filename: `${job.id}_Certificate_${cert.certNo.replace(/\//g, '-')}.pdf` };
}

async function invoiceDoc(db: ServerDB, job: Job, inv: Invoice) {
  const ctx = await start(db, job, 'Invoice', inv.invoiceNo, `Issued ${fmtDateTime(inv.issuedAt)} WIB · due ${fmtDate(inv.dueAt)}`);
  const c = db.customers[inv.customerId];
  section(ctx, 'Bill to');
  kv(ctx, [
    ['Customer', c?.name],
    ['NPWP', c?.npwp ? `${c.npwp} (demo)` : '—'],
    ['Address', c ? `${c.address}, ${c.city}` : '—'],
    ['Attention', c?.picName],
    ['Job ID', job.id],
    ['Customer ref.', job.customerRef ?? '—'],
    ['Certificate', job.certificateId ? db.certificates[job.certificateId]?.certNo : '—'],
    ['Payment terms', `${c?.paymentTermsDays ?? 30} days`],
  ]);
  section(ctx, 'Charges');
  table(
    ctx,
    ['Description', 'Qty', 'Unit', 'Unit price', 'Amount'],
    inv.lines.map((l) => [l.description, fmtNum(l.qty), l.unit, fmtIDR(l.unitPrice), fmtIDR(l.amount)]),
    {
      colStyles: { 1: { halign: 'right', cellWidth: 14 }, 2: { cellWidth: 18 }, 3: { halign: 'right', cellWidth: 30 }, 4: { halign: 'right', cellWidth: 32 } },
      foot: [
        ['Subtotal', '', '', '', fmtIDR(inv.subtotal)],
        [`VAT ${Math.round(inv.taxRate * 100)}% (demo setting)`, '', '', '', fmtIDR(inv.tax)],
        ['TOTAL', '', '', '', fmtIDR(inv.total)],
      ],
    },
  );
  section(ctx, 'Payment');
  kv(ctx, [
    ['Virtual account', `${inv.vaNumber}  (DEMO – DO NOT PAY)`],
    ['Bank', 'Demo bank (simulated VA)'],
    ['e-Faktur no.', `${inv.eFakturNo} (simulated)`],
    ['ERP Pranata ref.', `${inv.erpRef} (simulated)`],
    ['Status', inv.status.replace('_', ' ').toUpperCase()],
    ['Paid', inv.paidAmount ? fmtIDR(inv.paidAmount) : '—'],
  ]);
  para(ctx, 'This is a demonstration invoice generated automatically when the job was closed. The virtual account number is fictional – do not transfer any money.', 8, [185, 28, 28]);
  await verificationBlock(ctx, inv.invoiceNo, 'Invoice verification');
  finish(ctx, 'DEMO invoice – fictional data. ERP Pranata, e-Faktur and virtual account are simulated. DO NOT PAY.');
  return { doc: ctx.doc, filename: `${inv.invoiceNo.replace(/\//g, '-')}.pdf` };
}

async function exportDoc(db: ServerDB, job: Job, type: 'LS' | 'LHV') {
  const d = Object.values(db.exportDocs).find((x) => x.jobId === job.id && x.type === type);
  const ctx = await start(db, job, type === 'LS' ? 'Laporan Surveyor (LS) – export verification' : 'Laporan Hasil Verifikasi (LHV)', d?.docNo ?? `${type} pending`, 'INATRADE submission is simulated');
  jobFacts(ctx);
  kv(ctx, [
    ['Document', d?.docNo],
    ['Status', d?.status],
    ['Quantity', d?.quantityMt ? `${fmtNum(d.quantityMt)} MT` : '—'],
    ['INATRADE ref.', d?.inatradeRef ?? '—'],
    ['Submitted', d?.submittedAt ? fmtDateTime(d.submittedAt) : '—'],
    ['Issued', d?.issuedAt ? fmtDateTime(d.issuedAt) : '—'],
  ]);
  para(ctx, d?.qualitySummary ?? 'Quality per Certificate of Analysis under the same Job ID.');
  finish(ctx);
  return { doc: ctx.doc, filename: `${job.id}_${type}.pdf` };
}

/** One box per party: role, organisation, a blank area for the wet-ink signature, a stamp area, name and date lines. */
function wetSignatureGrid(ctx: Ctx, parties: RoiSignatory[]) {
  const { doc } = ctx;
  const gap = 6;
  const w = (PAGE_W - 2 * M - gap) / 2;
  const h = 46;
  const first = (s: string, width: number) => String(doc.splitTextToSize(t(s), width)[0] ?? '');
  for (let i = 0; i < parties.length; i += 2) {
    ensure(ctx, h + 4);
    for (let c = 0; c < 2 && i + c < parties.length; c++) {
      const p = parties[i + c];
      const x = M + c * (w + gap);
      const y = ctx.y;
      doc.setDrawColor(190, 200, 212);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, y, w, h, 1.5, 1.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(first(`${i + c + 1}. ${p.role}`, w - 6), x + 3, y + 5.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      doc.text(p.organisation ? first(p.organisation, w - 6) : 'Organisation: ________________________', x + 3, y + 10);
      // stamp area (dashed)
      doc.setLineDashPattern([1, 1], 0);
      doc.roundedRect(x + w - 26, y + 13, 23, 18, 1, 1);
      doc.setLineDashPattern([], 0);
      doc.setFontSize(7);
      doc.text('Stamp', x + w - 14.5, y + 23, { align: 'center' });
      // signature line
      doc.setDrawColor(...INK);
      doc.line(x + 3, y + 31, x + w - 30, y + 31);
      doc.text('Wet-ink signature', x + 3, y + 34.5);
      doc.setFontSize(8);
      doc.setTextColor(...INK);
      doc.text(first(`Name: ${p.name ?? '____________________________'}`, w - 6), x + 3, y + 39.5);
      doc.text('Date: ______ / ______ / ____________', x + 3, y + 44);
    }
    ctx.y += h + 4;
  }
}

async function roiDoc(db: ServerDB, job: Job) {
  const d = Object.values(db.exportDocs).find((x) => x.jobId === job.id && x.type === 'ROI');
  if (!d || d.status === 'pending') throw new Error('The ROI is available once the field data is submitted');
  const ctx = await start(db, job, 'Report of Inspection (ROI)', d.docNo, 'Wet-ink signatures of all parties required – not electronically signed (no TTE)');
  jobFacts(ctx);
  const insp = db.inspections[job.id];
  const v = db.vessels[job.vesselId];
  const ds = insp?.draftSurvey;
  const sum = ds && v ? summarizeSurvey(v, ds.stages, ds.operation, ds.blQuantity) : undefined;
  const sample = Object.values(db.labSamples).find((s) => s.jobId === job.id);
  const related = Object.values(db.exportDocs).filter((x) => x.jobId === job.id && x.type !== 'ROI').map((x) => x.docNo);
  section(ctx, 'Inspection');
  kv(ctx, [
    ['Inspection period', job.startedAt ? `${fmtDateTime(job.startedAt)} – ${job.fieldSubmittedAt ? fmtDateTime(job.fieldSubmittedAt) : 'ongoing'}` : '—'],
    ['Cargo', job.cargo.description],
    ['Qty by draft survey', sum?.cargo !== undefined ? `${fmtNum(sum.cargo, 3)} MT (simulated hydrostatics)` : 'Not measured by draft survey'],
    ['Nominated quantity', job.cargo.quantity ? `${fmtNum(job.cargo.quantity)} ${job.cargo.unit ?? 'MT'}` : '—'],
    ['Sample / seal', sample ? `${sample.sampleNo} · seal ${sample.sealNo}` : '—'],
    ['Laboratory', sample?.lab ?? '—'],
    ['Field report', db.reports[`RPT-${job.id}-FLD`]?.reportNo ?? '—'],
    ['Export documents', related.join(' · ') || '—'],
  ]);
  section(ctx, 'Findings');
  para(ctx, insp?.findings || job.summary?.findings || '—');
  section(ctx, `Wet-ink signatures (${(d.signatories ?? []).length} parties)`);
  para(ctx, 'Each party signs this printed copy in wet ink and applies a company stamp where applicable. This report carries no electronic signature (TTE) and no verification QR code. The signed original stays with the parties; operations files a scan of it in Marine One.', 8, MUTED);
  wetSignatureGrid(ctx, d.signatories ?? []);
  finish(ctx, 'DEMO – fictional data. Requires the wet-ink signatures of all parties; not electronically signed (no TTE).');
  return { doc: ctx.doc, filename: `${job.id}_ROI_${d.docNo.replace(/\//g, '-')}.pdf` };
}

export async function build(kind: DocKind, db: ServerDB, jobId: string, invoiceId?: string): Promise<{ doc: jsPDF; filename: string }> {
  const job = db.jobs[jobId];
  if (!job) throw new Error(`Job ${jobId} not found`);
  switch (kind) {
    case 'work_order':
      return workOrder(db, job);
    case 'eir':
      return fieldReport(db, job, 'eir');
    case 'inspection':
      return fieldReport(db, job, 'inspection');
    case 'draft_survey':
      return draftReport(db, job);
    case 'coa':
      return coa(db, job);
    case 'certificate':
      return certificate(db, job);
    case 'invoice': {
      const inv = db.invoices[invoiceId ?? job.invoiceId ?? ''];
      if (!inv) throw new Error('Invoice not issued yet');
      return invoiceDoc(db, job, inv);
    }
    case 'ls':
      return exportDoc(db, job, 'LS');
    case 'lhv':
      return exportDoc(db, job, 'LHV');
    case 'roi':
      return roiDoc(db, job);
  }
}
