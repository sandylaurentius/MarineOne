import { useEffect, useState } from 'react';
import { Download, Eye, FileText, Loader2 } from 'lucide-react';
import type { Job, ServerDB } from '@/data/types';
import { DOC_LABEL, downloadDoc, previewDoc, type DocKind } from '@/pdf';
import { fmtDateTime } from '@/lib/format';
import { Modal } from './Modal';
import { Badge } from './kit';
import { roiStatusLabel } from '@/api/roi';

export interface DocEntry {
  kind: DocKind;
  title: string;
  number: string;
  at?: string;
  status: 'approved' | 'draft' | 'issued' | 'pending';
  /** Overrides the status badge text (e.g. the ROI's wet-signature progress). */
  label?: string;
  invoiceId?: string;
}

/** All documents of a job (internal view). Customers use customerDocsForJob instead. */
export function jobDocuments(db: ServerDB, job: Job, opts: { customer?: boolean } = {}): DocEntry[] {
  const out: DocEntry[] = [];
  for (const r of Object.values(db.reports).filter((x) => x.jobId === job.id)) {
    if (opts.customer && (!r.approved || !r.visibleToCustomer || r.type === 'work_order')) continue;
    if (r.type === 'certificate' || r.type === 'invoice') continue;
    out.push({
      kind: r.type as DocKind,
      title: r.title,
      number: r.reportNo,
      at: r.approvedAt ?? r.createdAt,
      status: r.approved ? 'approved' : 'draft',
    });
  }
  const cert = job.certificateId ? db.certificates[job.certificateId] : undefined;
  if (cert && (!opts.customer || (cert.status === 'valid' && ['certified', 'closed'].includes(job.status))))
    out.push({
      kind: 'certificate',
      title: cert.title,
      number: cert.certNo,
      at: cert.issuedAt,
      status: 'issued',
    });
  const inv = job.invoiceId ? db.invoices[job.invoiceId] : undefined;
  if (inv)
    out.push({
      kind: 'invoice',
      title: 'Invoice',
      number: inv.invoiceNo,
      at: inv.issuedAt,
      status: 'issued',
      invoiceId: inv.id,
    });
  if (!opts.customer) {
    for (const d of Object.values(db.exportDocs).filter((x) => x.jobId === job.id)) {
      if (d.type === 'ROI') {
        // Printable only once field data exists; its badge follows the wet-signature progress (no TTE).
        if (d.status === 'pending') continue;
        out.push({
          kind: 'roi',
          title: DOC_LABEL.roi,
          number: d.docNo,
          at: d.signedAt ?? d.printedAt ?? d.createdAt,
          status: d.status === 'signed' ? 'issued' : 'draft',
          label: roiStatusLabel(d),
        });
        continue;
      }
      out.push({
        kind: d.type === 'LS' ? 'ls' : 'lhv',
        title: DOC_LABEL[d.type === 'LS' ? 'ls' : 'lhv'],
        number: d.docNo,
        at: d.issuedAt ?? d.submittedAt ?? d.createdAt,
        status: d.status === 'issued' || d.status === 'submitted' ? 'issued' : 'pending',
      });
    }
  }
  const order: DocKind[] = ['work_order', 'eir', 'inspection', 'draft_survey', 'coa', 'certificate', 'invoice', 'ls', 'lhv', 'roi'];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

export function DocRow({ d, jobId }: { d: DocEntry; jobId: string }) {
  const [busy, setBusy] = useState<'dl' | 'pv' | null>(null);
  const [preview, setPreview] = useState<{
    url: string;
    filename: string;
  } | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/70 py-2.5 last:border-0">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-navy-50 text-navy">
        <FileText className="h-4 w-4" />
      </span>
      {/* The title keeps a readable width; status and actions wrap below it in narrow cards. */}
      <div className="min-w-[11rem] flex-1">
        <p className="truncate text-[13px] font-semibold text-ink" title={d.title}>
          {d.title}
        </p>
        <p className="num truncate text-2xs text-ink-muted">
          {d.number}
          {d.at ? ` · ${fmtDateTime(d.at)}` : ''}
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <Badge tone={d.status === 'approved' || d.status === 'issued' ? 'teal' : d.status === 'draft' ? 'amber' : 'gray'}>{d.label ?? (d.status === 'draft' ? 'Pending QA/QC' : d.status)}</Badge>
        <div className="flex gap-1">
          <button
            className="btn btn-secondary btn-sm"
            disabled={!!busy}
            onClick={async () => {
              setBusy('pv');
              const p = await previewDoc(d.kind, jobId, d.invoiceId);
              setBusy(null);
              if (p) setPreview(p);
            }}
          >
            {busy === 'pv' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} Preview
          </button>
          <button
            className="btn btn-primary btn-sm"
            disabled={!!busy}
            onClick={async () => {
              setBusy('dl');
              await downloadDoc(d.kind, jobId, d.invoiceId);
              setBusy(null);
            }}
          >
            {busy === 'dl' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} PDF
          </button>
        </div>
      </div>
      {preview && (
        <Modal
          open
          onClose={() => setPreview(null)}
          title={d.title}
          subtitle={preview.filename}
          size="xl"
          footer={
            <a className="btn btn-primary" href={preview.url} download={preview.filename}>
              <Download className="h-3.5 w-3.5" /> Download
            </a>
          }
        >
          <iframe title={d.title} src={preview.url} className="h-[70vh] w-full rounded-md border border-line" />
        </Modal>
      )}
    </div>
  );
}

export function DocList({ docs, jobId, empty = 'No documents yet' }: { docs: DocEntry[]; jobId: string; empty?: string }) {
  if (!docs.length) return <p className="py-6 text-center text-xs text-ink-muted">{empty}</p>;
  return (
    <div>
      {docs.map((d) => (
        <DocRow key={`${d.kind}-${d.number}`} d={d} jobId={jobId} />
      ))}
    </div>
  );
}
