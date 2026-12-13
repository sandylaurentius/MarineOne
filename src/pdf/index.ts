/** Lazy entry point for PDF generation (keeps jsPDF out of the initial bundle). */
import { getDB } from '@/store/db';
import { toast } from '@/ui/toast';
import type { ReportType } from '@/data/types';

export type DocKind = 'work_order' | 'inspection' | 'eir' | 'draft_survey' | 'coa' | 'certificate' | 'invoice' | 'ls' | 'lhv' | 'roi';

export const DOC_LABEL: Record<DocKind, string> = {
  work_order: 'Work Order / E-Instruction',
  inspection: 'Inspection Report',
  eir: 'Digital EIR & Survey Report',
  draft_survey: 'Draft Survey Report',
  coa: 'Certificate of Analysis',
  certificate: 'e-Certificate',
  invoice: 'Invoice',
  ls: 'Laporan Surveyor (LS)',
  lhv: 'Laporan Hasil Verifikasi (LHV)',
  roi: 'Report of Inspection (ROI)',
};

export const kindOfReport = (t: ReportType): DocKind => t as DocKind;

/** Generates and saves the PDF; true when the file was produced. */
export async function downloadDoc(kind: DocKind, jobId: string, invoiceId?: string): Promise<boolean> {
  try {
    const m = await import('./builders');
    const { doc, filename } = await m.build(kind, getDB(), jobId, invoiceId);
    doc.save(filename);
    toast.success(`${DOC_LABEL[kind]} downloaded`, [filename]);
    return true;
  } catch (err) {
    toast.error(`Could not generate ${DOC_LABEL[kind]}`, [err instanceof Error ? err.message : String(err)]);
    return false;
  }
}

/** Returns an object URL for in-app preview (iframe). Caller revokes it. */
export async function previewDoc(kind: DocKind, jobId: string, invoiceId?: string): Promise<{ url: string; filename: string } | null> {
  try {
    const m = await import('./builders');
    const { doc, filename } = await m.build(kind, getDB(), jobId, invoiceId);
    const blob = doc.output('blob');
    return { url: URL.createObjectURL(blob), filename };
  } catch (err) {
    toast.error(`Could not generate ${DOC_LABEL[kind]}`, [err instanceof Error ? err.message : String(err)]);
    return null;
  }
}
