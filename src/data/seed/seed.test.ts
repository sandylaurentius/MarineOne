import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateSeed } from './index';
import { evaluateJob } from '@/api/validation';
import { summarizeSurvey } from '@/lib/draftSurvey';

describe('demo seed', () => {
  const db = generateSeed('presubmitted');
  const jobs = Object.values(db.jobs);
  it('has 128 jobs with the featured job as New Order', () => {
    expect(jobs.length).toBe(128);
    const f = db.jobs['MO-2027-000128'];
    expect(f).toBeTruthy();
    expect(f.status).toBe('new');
    expect(f.containers?.[0].number).toBe('DEMU 123456-7');
    expect(db.vessels[f.vesselId].name).toBe('MV Nusantara Star');
    expect(db.customers[f.customerId].name).toBe('Nusantara Shipping Logistics (Demo)');
    expect(db.meta.seq.job).toBe(128);
  });
  it('draft demo job is MO-2027-000126 with initial stage', () => {
    const j = db.jobs['MO-2027-000126'];
    expect(j.demoTag).toBe('featured_draft');
    const insp = db.inspections[j.id];
    expect(insp.draftSurvey?.stages[0].stage).toBe('initial');
    const v = db.vessels[j.vesselId];
    const s = summarizeSurvey(v, insp.draftSurvey!.stages, 'loading');
    console.log('A15 initial constant', s.initial?.constant.toFixed(1), 'intermediate cargo', s.intermediateCargo?.toFixed(0));
    expect(Math.round(s.initial!.constant)).toBeGreaterThan(250);
  });
  it('clean mode has 127 jobs and next id 128', () => {
    const c = generateSeed('clean');
    expect(Object.keys(c.jobs).length).toBe(127);
    expect(c.meta.seq.job).toBe(127);
  });
  it('status distribution and consistency', () => {
    const by: Record<string, number> = {};
    for (const j of jobs) by[j.status] = (by[j.status] ?? 0) + 1;
    console.log('statuses', by);
    // closed jobs have invoices and certificates
    for (const j of jobs.filter((x) => x.status === 'closed')) {
      expect(j.invoiceId && db.invoices[j.invoiceId]).toBeTruthy();
      expect(j.certificateId && db.certificates[j.certificateId]).toBeTruthy();
      expect(new Date(j.invoicedAt!).getTime()).toBeLessThan(new Date(db.meta.seededAt).getTime());
    }
    // ids are chronological
    const sorted = [...jobs].sort((a, b) => a.id.localeCompare(b.id));
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].createdAt >= sorted[i - 1].createdAt).toBe(true);
  });
  it('closed jobs pass the approval rules; incomplete QA job fails', () => {
    let failures = 0;
    for (const j of jobs.filter((x) => x.status === 'closed')) {
      const insp = db.inspections[j.id];
      const res = evaluateJob({ job: j, services: j.serviceCodes.map((c) => db.services[c]), vessel: db.vessels[j.vesselId], checklist: insp?.checklist, checkIn: insp?.checkIn, eir: insp?.eir, draftSurvey: insp?.draftSurvey, forms: insp?.forms ?? {}, findings: insp?.findings ?? '', declaration: insp?.declaration, evidence: Object.values(db.evidence), labVerified: Object.values(db.labSamples).some((s) => s.jobId === j.id && s.status === 'coa_issued'), stage: 'approve' });
      if (!res.ok) {
        failures++;
        if (failures < 4) console.log('FAIL', j.id, j.serviceCodes, res.failed.map((f) => `${f.label}: ${f.detail}`));
      }
    }
    expect(failures).toBe(0);
    const qa = jobs.filter((x) => x.status === 'qa_review');
    // the evidence-gate demo job (README: MO-2027-000117 lists the missing mandatory items)
    const incomplete = db.jobs['MO-2027-000117'];
    expect(qa).toContain(incomplete);
    expect(incomplete.serviceCodes).toEqual(['CTR']);
    const insp = db.inspections[incomplete.id];
    const res = evaluateJob({ job: incomplete, services: [db.services.CTR], checklist: insp.checklist, checkIn: insp.checkIn, eir: insp.eir, forms: insp.forms, findings: insp.findings, declaration: insp.declaration, evidence: Object.values(db.evidence), stage: 'approve' });
    console.log('incomplete', incomplete.id, res.failed.map((f) => f.label + ' – ' + f.detail));
    expect(res.ok).toBe(false);
  });
  it('size is reasonable', () => {
    const size = JSON.stringify(db).length;
    console.log('seed size KB', Math.round(size / 1024), 'evidence', Object.keys(db.evidence).length, 'activity', Object.keys(db.activity).length, 'invoices', Object.keys(db.invoices).length);
    const inv = Object.values(db.invoices);
    console.log('invoice status', inv.reduce((m, i) => ({ ...m, [i.status]: (m[i.status] ?? 0) + 1 }), {} as Record<string, number>));
    const rev = inv.reduce((s, i) => s + i.subtotal, 0);
    console.log('revenue (subtotal) IDR bn', (rev / 1e9).toFixed(2));
    expect(size).toBeLessThan(8_000_000);
  });
});

describe('demo seed is independent of the time of day it is generated', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  // Timestamps move with the clock by design; every other field must be identical.
  const fingerprint = (at: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(at));
    const db = generateSeed('presubmitted');
    vi.useRealTimers();
    const strip = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'string' && /^\d{4}-\d\d-\d\dT/.test(x) ? 'T' : x));
    const pick = <T,>(c: Record<string, T>) => Object.keys(c).sort().map((id) => strip(c[id]));
    return { jobs: pick(db.jobs), invoices: pick(db.invoices), payments: pick(db.payments), assignments: pick(db.assignments), labResults: pick(db.labResults) };
  };
  it('morning, afternoon and late-evening seeds share jobs, invoices, payments, assignments and lab results', () => {
    const morning = fingerprint('2026-12-12T01:30:00Z'); // 08:30 WIB
    const afternoon = fingerprint('2026-12-12T08:30:00Z'); // 15:30 WIB
    const evening = fingerprint('2026-12-12T15:50:00Z'); // 22:50 WIB
    expect(afternoon).toEqual(morning);
    expect(evening).toEqual(morning);
  });
});
