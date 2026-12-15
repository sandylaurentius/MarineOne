/** Document numbering. One Job ID links every record across the ecosystem. */
export const pad = (n: number, w: number) => String(n).padStart(w, '0');

export const fmtJobId = (year: number, seq: number) => `MO-${year}-${pad(seq, 6)}`;
export const jobSeq = (jobId: string) => Number(jobId.split('-')[2] ?? 0);
export const jobYear = (jobId: string) => Number(jobId.split('-')[1] ?? 0);

export const fmtWorkOrderNo = (branchCode: string, jobId: string) => `WO/MO/${branchCode}/${jobYear(jobId)}/${pad(jobSeq(jobId), 6)}`;
export const fmtEProjectRef = (branchCode: string, jobId: string) => `EPRJ-${branchCode}-${String(jobYear(jobId)).slice(2)}-${pad(jobSeq(jobId), 5)}`;
export const fmtInvoiceNo = (year: number, month: number, seq: number) => `INV/MO/${year}/${pad(month, 2)}/${pad(seq, 5)}`;
export const fmtCertNo = (service: string, year: number, seq: number) => `MO-CERT/${service}/${year}/${pad(seq, 5)}`;
export const fmtECertRef = (year: number, seq: number) => `ECERT-${year}-${pad(seq * 7 + 100_000, 6)}`;
export const fmtComplaintNo = (year: number, seq: number) => `CMP-${year}-${pad(seq, 4)}`;
export const fmtSampleNo = (branchCode: string, year: number, seq: number) => `SMP/${branchCode}/${year}/${pad(seq, 4)}`;
export const fmtSimlabRef = (branchCode: string, year: number, seq: number) => `SIMLAB-${branchCode}-${String(year).slice(2)}-${pad(seq, 4)}`;
export const fmtCoaNo = (branchCode: string, year: number, seq: number) => `COA/${branchCode}/${year}/${pad(seq, 4)}`;
export const fmtReportNo = (jobId: string, suffix: string) => `RPT/${jobId}/${suffix}`;
export const fmtEirNo = (branchCode: string, jobId: string, n = 1) => `EIR-${branchCode}-${jobYear(jobId)}-${pad(jobSeq(jobId), 6)}-${pad(n, 2)}`;
export const fmtVaNumber = (customerId: string, invoiceSeq: number) => {
  const c = customerId.replace(/[^A-Z]/g, '').split('').map((ch) => (ch.charCodeAt(0) - 55) % 10).join('').slice(0, 4).padEnd(4, '0');
  return `8808 ${c} ${pad(Math.floor(invoiceSeq / 10000), 4)} ${pad(invoiceSeq % 10000, 4)}`;
};
export const fmtEFaktur = (year: number, seq: number) => `010.000-${String(year).slice(2)}.${pad(40_000_000 + seq * 13, 8)}`;
export const fmtErpRef = (year: number, seq: number) => `ERP-AR-${year}-${pad(seq, 6)}`;
/** ERP sales order and SIMLAB analysis request numbers (simulated – the real systems assign their own). */
export const fmtErpOrderNo = (jobId: string) => `ERP-SO-${jobYear(jobId)}-${pad(40_000 + jobSeq(jobId), 6)}`;
export const fmtSimlabRequestNo = (branchCode: string, jobId: string) => `SL-REQ/${branchCode}/${jobYear(jobId)}/${pad(jobSeq(jobId), 6)}`;
export const fmtLsNo = (type: 'LS' | 'LHV' | 'ROI', branchCode: string, year: number, seq: number) => `${type}/${branchCode}/${year}/${pad(seq, 4)}`;

let counter = 0;
export function uid(prefix: string) {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${counter.toString(36)}`;
}

/** ISO 6346 container number format check (owner code + U/J/Z + 6 digits + check digit). */
export function parseContainerNo(input: string): { normalized: string; validFormat: boolean; checkDigit?: number; computed?: number } {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const validFormat = /^[A-Z]{3}[UJZ]\d{7}$/.test(s);
  if (!validFormat) return { normalized: input.toUpperCase().trim(), validFormat };
  const vals: Record<string, number> = {};
  let v = 10;
  for (let i = 0; i < 26; i++) {
    if (v % 11 === 0) v++;
    vals[String.fromCharCode(65 + i)] = v;
    v++;
  }
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = s[i];
    const n = /\d/.test(ch) ? Number(ch) : vals[ch];
    sum += n * 2 ** i;
  }
  const computed = (sum % 11) % 10;
  return { normalized: `${s.slice(0, 4)} ${s.slice(4, 10)}-${s[10]}`, validFormat, checkDigit: Number(s[10]), computed };
}
