import { type ReactNode, useId } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, Inbox, Loader2, Search, Timer } from 'lucide-react';
import type { JobStatus, ServiceCode } from '@/data/types';
import { fmtDuration, fmtIDR, initials } from '@/lib/format';

export const BADGE_LABEL: Record<JobStatus, string> = {
  new: 'New Order',
  confirmed: 'Confirmed',
  assigned: 'Assigned',
  accepted: 'Accepted',
  in_progress: 'In Progress',
  lab_testing: 'Lab Testing',
  qa_review: 'QA/QC Review',
  revision: 'Revision',
  certified: 'Certified',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

const STATUS_TONE: Record<JobStatus, string> = {
  new: 'bg-ocean-50 text-ocean-700 ring-ocean-200',
  confirmed: 'bg-navy-50 text-navy-600 ring-navy-100',
  assigned: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
  accepted: 'bg-sky-50 text-sky-700 ring-sky-100',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-200',
  lab_testing: 'bg-violet-50 text-violet-700 ring-violet-100',
  qa_review: 'bg-orange-50 text-orange-700 ring-orange-200',
  revision: 'bg-red-50 text-red-700 ring-red-200',
  certified: 'bg-teal-50 text-teal-700 ring-teal-200',
  closed: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  cancelled: 'bg-slate-100 text-slate-500 ring-slate-200',
};

export function StatusBadge({ status, className }: { status: JobStatus; className?: string }) {
  return <span className={clsx('badge ring-1 ring-inset', STATUS_TONE[status], className)}>{BADGE_LABEL[status]}</span>;
}

export type Tone = 'gray' | 'ocean' | 'teal' | 'navy' | 'amber' | 'red' | 'green' | 'violet';
const TONES: Record<Tone, string> = {
  gray: 'bg-slate-100 text-slate-600 ring-slate-200',
  ocean: 'bg-ocean-50 text-ocean-700 ring-ocean-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
  navy: 'bg-navy-50 text-navy-600 ring-navy-100',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-100',
};
export function Badge({ tone = 'gray', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx('badge ring-1 ring-inset', TONES[tone], className)}>
      {children}
    </span>
  );
}

export function SimTag({ children = 'Simulated', title }: { children?: ReactNode; title?: string }) {
  return (
    <span className="sim-tag" title={title ?? 'Simulated for demonstration – not connected to a production system'}>
      {children}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('h-4 w-4 animate-spin', className)} />;
}

export function Avatar({ name, size = 32, tone = 'navy' }: { name: string; size?: number; tone?: 'navy' | 'ocean' | 'teal' }) {
  const bg = tone === 'navy' ? 'bg-navy text-white' : tone === 'ocean' ? 'bg-ocean text-white' : 'bg-teal-600 text-white';
  return (
    <span className={clsx('inline-flex shrink-0 items-center justify-center rounded-full font-heading font-semibold', bg)} style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}>
      {initials(name)}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, back, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string | boolean; eyebrow?: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <button className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-navy" onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
        )}
        {eyebrow && <div className="mb-0.5 text-2xs font-semibold uppercase tracking-wider text-ocean">{eyebrow}</div>}
        <h1 className="page-title truncate">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, pad = true, subtitle }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={clsx('card', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            {title && <h2 className="card-title truncate">{title}</h2>}
            {subtitle && <p className="text-2xs text-ink-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={clsx(pad && 'p-4')}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, icon, tone = 'navy', onClick, footnote }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'navy' | 'ocean' | 'teal' | 'amber' | 'red'; onClick?: () => void; footnote?: ReactNode }) {
  const iconTone = { navy: 'bg-navy-50 text-navy', ocean: 'bg-ocean-50 text-ocean', teal: 'bg-teal-50 text-teal-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700' }[tone];
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp onClick={onClick} className={clsx('card flex min-w-0 items-start gap-3 p-3.5 text-left', onClick && 'transition hover:border-ocean-200 hover:shadow-pop')}>
      {icon && <span className={clsx('mt-0.5 hidden h-9 w-9 shrink-0 sm:inline-flex items-center justify-center rounded-md [&>svg]:h-[18px] [&>svg]:w-[18px]', iconTone)}>{icon}</span>}
      <div className="min-w-0">
        <div className="text-2xs font-semibold uppercase leading-snug tracking-wide text-ink-muted">{label}</div>
        <div className="num mt-0.5 font-heading text-lg font-semibold sm:text-xl leading-tight text-navy">{value}</div>
        {sub && <div className="mt-0.5 text-xs text-ink-soft">{sub}</div>}
        {footnote && <div className="mt-1 text-2xs text-ink-muted">{footnote}</div>}
      </div>
    </Comp>
  );
}

export function EmptyState({ icon, title, body, action, compact }: { icon?: ReactNode; title: ReactNode; body?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={clsx('flex flex-col items-center justify-center text-center', compact ? 'py-6' : 'py-12')}>
      <span className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-navy-50 text-navy-400 [&>svg]:h-5 [&>svg]:w-5">{icon ?? <Inbox />}</span>
      <p className="font-heading text-sm font-semibold text-navy">{title}</p>
      {body && <p className="mt-1 max-w-sm text-xs text-ink-muted">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export interface TabDef<K extends string> {
  key: K;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}
export function Tabs<K extends string>({ tabs, value, onChange, className }: { tabs: TabDef<K>[]; value: K; onChange: (k: K) => void; className?: string }) {
  return (
    <div className={clsx('no-scrollbar flex overflow-x-auto border-b border-line', className)} role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} className={clsx('tab', value === t.key && 'tab-active')} onClick={() => onChange(t.key)}>
          {t.icon}
          {t.label}
          {t.count !== undefined && <span className={clsx('rounded-full px-1.5 text-2xs font-semibold', value === t.key ? 'bg-ocean-50 text-ocean-700' : 'bg-slate-100 text-ink-muted')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Form field. Renders a <label> around a single control; with `group` it renders role="group" instead,
 * for radio/checkbox sets whose options carry their own labels (labels must not be nested).
 */
export function Field({ label, error, hint, children, required, className, group }: { label: ReactNode; error?: string | false; hint?: ReactNode; children: ReactNode; required?: boolean; className?: string; group?: boolean }) {
  const id = useId();
  const caption = (
    <span className="label" id={group ? id : undefined}>
      {label}
      {required && <span className="ml-0.5 text-red-500">*</span>}
    </span>
  );
  const foot = error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null;
  if (group)
    return (
      <div role="group" aria-labelledby={id} className={clsx('block', className)}>
        {caption}
        {children}
        {foot}
      </div>
    );
  return (
    <label className={clsx('block', className)}>
      {caption}
      {children}
      {foot}
    </label>
  );
}

export function KV({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={clsx('kv', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt>{k}</dt>
          <dd className="min-w-0 break-words">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ProgressBar({ value, tone = 'ocean', className, height = 6 }: { value: number; tone?: 'ocean' | 'teal' | 'amber' | 'red' | 'navy'; className?: string; height?: number }) {
  const bg = { ocean: 'bg-ocean', teal: 'bg-teal-500', amber: 'bg-amber-500', red: 'bg-red-500', navy: 'bg-navy' }[tone];
  return (
    <div className={clsx('w-full overflow-hidden rounded-full bg-slate-100', className)} style={{ height }} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={clsx('h-full rounded-full transition-all', bg)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={clsx('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input className="input pl-8" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Segmented<K extends string>({ options, value, onChange, size = 'md' }: { options: { key: K; label: ReactNode }[]; value: K; onChange: (k: K) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex rounded-md border border-line bg-white p-0.5">
      {options.map((o) => (
        <button key={o.key} onClick={() => onChange(o.key)} className={clsx('rounded px-2.5 font-medium transition-colors', size === 'sm' ? 'py-1 text-xs' : 'py-1.5 text-[13px]', value === o.key ? 'bg-navy text-white' : 'text-ink-soft hover:bg-navy-50')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled, description }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; description?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3">
      {label && (
        <label htmlFor={id} className="min-w-0 cursor-pointer">
          <span className="block text-[13px] font-medium text-ink">{label}</span>
          {description && <span className="block text-xs text-ink-muted">{description}</span>}
        </label>
      )}
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={clsx('relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors disabled:opacity-50', checked ? 'bg-ocean' : 'bg-slate-300')}>
        <span className={clsx('inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}

export function Money({ value, className }: { value: number | undefined; className?: string }) {
  return <span className={clsx('num', className)}>{fmtIDR(value)}</span>;
}

export function JobLink({ id, to, className }: { id: string; to: string; className?: string }) {
  return (
    <Link to={to} className={clsx('num font-semibold text-ocean hover:underline', className)} onClick={(e) => e.stopPropagation()}>
      {id}
    </Link>
  );
}

/** Countdown chip for the 2-hour dispatch SLA. */
export function SlaChip({ minutesLeft, label = 'SLA' }: { minutesLeft: number | undefined; label?: string }) {
  if (minutesLeft === undefined) return null;
  const tone = minutesLeft < 0 ? 'bg-red-50 text-red-700 ring-red-200' : minutesLeft < 30 ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-teal-50 text-teal-700 ring-teal-200';
  return (
    <span className={clsx('badge ring-1 ring-inset normal-case tracking-normal', tone)} title="Dispatch SLA: surveyor assigned within 2 hours of order confirmation">
      <Timer className="h-3 w-3" />
      {label} {minutesLeft < 0 ? `overdue ${fmtDuration(-minutesLeft * 60_000, { short: true })}` : `${fmtDuration(minutesLeft * 60_000, { short: true })} left`}
    </span>
  );
}

export function ServiceTags({ codes, max = 3 }: { codes: ServiceCode[]; max?: number }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {codes.slice(0, max).map((c) => (
        <span key={c} className="rounded bg-navy-50 px-1.5 py-0.5 font-mono text-2xs font-semibold text-navy-600">
          {c}
        </span>
      ))}
      {codes.length > max && <span className="text-2xs text-ink-muted">+{codes.length - max}</span>}
    </span>
  );
}

export function Dot({ tone = 'gray', pulse }: { tone?: 'gray' | 'green' | 'amber' | 'red' | 'ocean'; pulse?: boolean }) {
  const c = { gray: 'bg-slate-400', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500', ocean: 'bg-ocean' }[tone];
  return (
    <span className="relative inline-flex h-2 w-2">
      {pulse && <span className={clsx('absolute inline-flex h-full w-full animate-pulseRing rounded-full', c)} />}
      <span className={clsx('relative inline-flex h-2 w-2 rounded-full', c)} />
    </span>
  );
}

export function Callout({ tone = 'info', title, children, icon, className, action }: { tone?: 'info' | 'warning' | 'danger' | 'success' | 'sim'; title?: ReactNode; children?: ReactNode; icon?: ReactNode; className?: string; action?: ReactNode }) {
  const c = {
    info: 'border-ocean-200 bg-ocean-50/60 text-ocean-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-teal-200 bg-teal-50 text-teal-800',
    sim: 'border-amber-200 bg-amber-50/70 text-amber-900',
  }[tone];
  return (
    <div className={clsx('flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-[13px]', c, className)}>
      {icon && <span className="mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={clsx(title && 'mt-0.5', 'text-[13px] opacity-90')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
