import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ShieldCheck } from 'lucide-react';
import { useDb } from '@/ui/hooks';
import { Badge, Card, EmptyState, PageHeader, ProgressBar, ServiceTags, Stat, StatusBadge, Tabs } from '@/ui/kit';
import { qaEvaluation } from '@/api/qa';
import { fmtDateTime, fmtDuration, fmtRelative } from '@/lib/format';
import { nowMs, DAY } from '@/lib/clock';
import { svcNames } from '@/ui/jobBits';

export default function QaList() {
  const db = useDb();
  const nav = useNavigate();
  const [tab, setTab] = useState<'queue' | 'revision' | 'done'>('queue');
  const jobs = Object.values(db.jobs);
  const queue = jobs.filter((j) => j.status === 'qa_review').sort((a, b) => (a.fieldSubmittedAt ?? '').localeCompare(b.fieldSubmittedAt ?? ''));
  const revision = jobs.filter((j) => j.status === 'revision');
  const done = jobs
    .filter((j) => j.approvedAt && Date.parse(j.approvedAt) > nowMs() - 14 * DAY)
    .sort((a, b) => (b.approvedAt ?? '').localeCompare(a.approvedAt ?? ''));
  const rows = tab === 'queue' ? queue : tab === 'revision' ? revision : done;
  const evals = useMemo(() => Object.fromEntries(rows.map((j) => [j.id, qaEvaluation(db, j.id)])), [db, rows]);
  const certified30 = jobs.filter((j) => j.certifiedAt && Date.parse(j.certifiedAt) > nowMs() - 30 * DAY);
  const firstPass = certified30.filter((j) => j.revisionCount === 0).length;
  const sameDay = certified30.filter((j) => j.fieldSubmittedAt && Date.parse(j.certifiedAt!) - Date.parse(j.labCompletedAt ?? j.fieldSubmittedAt) <= 12 * 3600_000).length;

  return (
    <div>
      <PageHeader eyebrow="A8 · QA/QC" title="QA/QC Review" subtitle="Technical review against mandatory data and evidence rules. Approval issues the e-Certificate; incomplete jobs are blocked." />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Awaiting review" value={queue.length} icon={<ShieldCheck />} tone="ocean" />
        <Stat label="Blocked (incomplete)" value={queue.filter((j) => !qaEvaluation(db, j.id).ok).length} tone="red" icon={<ShieldCheck />} sub="Cannot be approved" />
        <Stat label="First-pass approval · 30 d" value={certified30.length ? `${Math.round((firstPass / certified30.length) * 100)}%` : '—'} tone="teal" icon={<ShieldCheck />} sub={`${firstPass} of ${certified30.length} without revision`} />
        <Stat label="Certificate ≤ 12 h after data · 30 d" value={certified30.length ? `${Math.round((sameDay / certified30.length) * 100)}%` : '—'} tone="navy" icon={<ShieldCheck />} sub="Same-day certificate target" />
      </div>
      <Tabs
        className="mb-3"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'queue', label: 'Review queue', count: queue.length },
          { key: 'revision', label: 'Returned for revision', count: revision.length },
          { key: 'done', label: 'Approved (14 days)', count: done.length },
        ]}
      />
      <Card pad={false}>
        <div className="scroll-thin overflow-x-auto">
          <table className="table min-w-[900px]">
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Service</th>
                <th>Surveyor</th>
                <th>{tab === 'done' ? 'Approved' : 'Submitted'}</th>
                <th>Data completeness</th>
                <th>Evidence</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => {
                const ev = evals[j.id];
                const evCount = Object.values(db.evidence).filter((e) => e.jobId === j.id && !e.deleted).length;
                return (
                  <tr key={j.id} className={clsx('row-click', j.demoTag && 'bg-teal-50/40')} onClick={() => nav(`/cc/qa/${j.id}`)}>
                    <td>
                      <span className="num font-semibold text-ocean">{j.id}</span>
                      <div className="text-2xs text-ink-muted">{db.customers[j.customerId]?.name}</div>
                    </td>
                    <td>
                      <ServiceTags codes={j.serviceCodes} />
                      <div className="max-w-[180px] truncate text-2xs text-ink-muted">{svcNames(db, j, true)}</div>
                    </td>
                    <td className="text-xs">{db.users[j.surveyorId ?? '']?.name ?? '—'}</td>
                    <td className="text-xs">
                      {tab === 'done' ? fmtDateTime(j.approvedAt) : j.fieldSubmittedAt ? fmtDateTime(j.fieldSubmittedAt) : '—'}
                      {tab === 'queue' && j.fieldSubmittedAt && <span className="block text-2xs text-ink-muted">waiting {fmtDuration(nowMs() - Date.parse(j.labCompletedAt ?? j.fieldSubmittedAt), { short: true })}</span>}
                    </td>
                    <td className="w-[200px]">
                      <div className="flex items-center gap-2">
                        <ProgressBar value={ev.percent} tone={ev.ok ? 'teal' : 'red'} className="flex-1" />
                        <span className="num w-9 text-right text-xs font-semibold">{ev.percent}%</span>
                      </div>
                      {!ev.ok && <span className="text-2xs text-red-700">{ev.failed.length} mandatory item(s) failing</span>}
                    </td>
                    <td className="num text-xs">{evCount}</td>
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={j.status} />
                        {tab === 'queue' && (ev.ok ? <Badge tone="teal">Ready to approve</Badge> : <Badge tone="red">Approval blocked</Badge>)}
                        {j.revisionCount > 0 && <span className="text-2xs text-ink-muted">{j.revisionCount} revision(s) · {fmtRelative(j.updatedAt)}</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <EmptyState icon={<ShieldCheck />} title="Nothing here" body={tab === 'queue' ? 'No reports are waiting for review.' : undefined} />}
        </div>
      </Card>
    </div>
  );
}
