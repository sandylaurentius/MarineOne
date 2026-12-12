import { create } from 'zustand';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { ApiError } from '@/api/core';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  details?: string[];
  ttl: number;
}

const useToasts = create<{ items: ToastItem[] }>(() => ({ items: [] }));
let nextId = 1;

type Details = string | string[] | undefined;

function push(kind: ToastKind, title: string, d?: Details, ttl?: number) {
  const id = nextId++;
  const details = typeof d === 'string' ? [d] : d;
  const item: ToastItem = { id, kind, title, details, ttl: ttl ?? (kind === 'error' ? 9000 : kind === 'warning' ? 6500 : 4200) };
  // At most three toasts on screen so they never bury a phone screen during fast field work.
  useToasts.setState((s) => ({ items: [...s.items.slice(-2), item] }));
  window.setTimeout(() => dismiss(id), item.ttl);
}

export function dismiss(id: number) {
  useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
}

export const toast = {
  success: (t: string, d?: Details) => push('success', t, d),
  error: (t: string, d?: Details) => push('error', t, d),
  info: (t: string, d?: Details) => push('info', t, d),
  warning: (t: string, d?: Details) => push('warning', t, d),
};

export function showError(err: unknown) {
  if (err instanceof ApiError) toast.error(err.message, err.details);
  else if (err instanceof Error) toast.error(err.message);
  else toast.error(String(err));
}

/** Run an API action: success toast on completion, error toast with rule details on failure. */
export function act<T>(fn: () => T, success?: string | ((r: T) => string)): T | undefined {
  try {
    const r = fn();
    if (success) toast.success(typeof success === 'function' ? success(r) : success);
    return r;
  } catch (err) {
    showError(err);
    return undefined;
  }
}

/** Run an action that returns nothing; true on success. */
export function ok(fn: () => unknown, success?: string, details?: Details): boolean {
  try {
    fn();
    if (success) toast.success(success, details);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

const ICON = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
const TONE = {
  success: 'border-teal-200 [&_svg.lead]:text-teal-600',
  error: 'border-red-200 [&_svg.lead]:text-red-600',
  info: 'border-ocean-200 [&_svg.lead]:text-ocean',
  warning: 'border-amber-200 [&_svg.lead]:text-amber-600',
};

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed right-3 top-3 z-[100] flex w-[min(380px,calc(100vw-24px))] flex-col gap-2" role="status" aria-live="polite">
      {items.map((t) => {
        const Icon = ICON[t.kind];
        return (
          <div key={t.id} className={clsx('pointer-events-auto animate-slideIn rounded-lg border bg-white p-3 shadow-pop', TONE[t.kind])}>
            <div className="flex items-start gap-2.5">
              <Icon className="lead mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-ink">{t.title}</p>
                {t.details && t.details.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-soft">
                    {t.details.slice(0, 8).map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                    {t.details.length > 8 && <li>+{t.details.length - 8} more</li>}
                  </ul>
                )}
              </div>
              <button className="icon-btn -mr-1 -mt-1 h-6 w-6" onClick={() => dismiss(t.id)} aria-label="Dismiss">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
