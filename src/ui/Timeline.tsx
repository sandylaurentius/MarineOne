import clsx from 'clsx';
import { AlertTriangle, Check, Minus } from 'lucide-react';
import type { TimelineStep } from '@/api/access';
import { fmtDateTime } from '@/lib/format';

const dot = (state: TimelineStep['state']) =>
  ({
    done: 'bg-teal-500 text-white border-teal-500',
    current: 'bg-white text-ocean border-ocean ring-4 ring-ocean/15',
    pending: 'bg-white text-slate-300 border-slate-300',
    skipped: 'bg-slate-50 text-slate-400 border-dashed border-slate-300',
    attention: 'bg-amber-50 text-amber-600 border-amber-400 ring-4 ring-amber-100',
  })[state];

/** Vertical tracking timeline (SIM "Track My Job", CC job detail, DEV). */
export function VerticalTimeline({ steps, compact }: { steps: TimelineStep[]; compact?: boolean }) {
  return (
    <ol className="relative">
      {steps.map((s, i) => (
        <li key={s.key} className={clsx('relative flex gap-3', compact ? 'pb-3' : 'pb-5', i === steps.length - 1 && 'pb-0')}>
          {i < steps.length - 1 && <span className={clsx('absolute left-[11px] top-6 h-[calc(100%-20px)] w-0.5', s.state === 'done' ? 'bg-teal-400' : 'bg-slate-200')} />}
          <span className={clsx('relative z-[1] mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold', dot(s.state))}>
            {s.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : s.state === 'skipped' ? <Minus className="h-3 w-3" /> : s.state === 'attention' ? <AlertTriangle className="h-3 w-3" /> : s.state === 'current' ? <span className="h-2 w-2 rounded-full bg-ocean" /> : i + 1}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className={clsx('text-[13px] font-semibold', s.state === 'pending' || s.state === 'skipped' ? 'text-ink-muted' : 'text-ink', s.state === 'current' && 'text-ocean-700')}>
                {s.label}
                {s.state === 'current' && <span className="ml-2 rounded bg-ocean-50 px-1.5 py-0.5 text-2xs font-semibold uppercase text-ocean-700">Current</span>}
              </p>
              {s.at && <span className="num text-2xs text-ink-muted">{fmtDateTime(s.at)}</span>}
            </div>
            {s.note && <p className={clsx('mt-0.5 text-xs', s.state === 'attention' ? 'text-amber-800' : 'text-ink-muted')}>{s.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Horizontal stepper for wide screens. */
export function HorizontalTimeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="flex w-full items-start">
      {steps.map((s, i) => (
        <li key={s.key} className="relative flex min-w-0 flex-1 flex-col items-center text-center">
          {i > 0 && <span className={clsx('absolute right-1/2 top-3 h-0.5 w-full', s.state === 'done' || s.state === 'current' || s.state === 'attention' ? 'bg-teal-400' : 'bg-slate-200', s.state === 'skipped' && 'bg-slate-200')} />}
          <span className={clsx('relative z-[1] inline-flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-bold', dot(s.state))}>
            {s.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : s.state === 'skipped' ? <Minus className="h-3 w-3" /> : s.state === 'attention' ? <AlertTriangle className="h-3 w-3" /> : s.state === 'current' ? <span className="h-2 w-2 rounded-full bg-ocean" /> : i + 1}
          </span>
          <span className={clsx('mt-1.5 px-1 text-2xs font-semibold leading-tight', s.state === 'pending' || s.state === 'skipped' ? 'text-ink-muted' : s.state === 'current' ? 'text-ocean-700' : 'text-ink')}>{s.label}</span>
          {s.at && <span className="num mt-0.5 text-[10px] text-ink-muted">{fmtDateTime(s.at)}</span>}
        </li>
      ))}
    </ol>
  );
}
