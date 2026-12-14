import { useState } from 'react';
import clsx from 'clsx';
import { LANGS, useLang } from './lang';
import { setLanguage } from './runtime';
import { toast } from '@/ui/toast';

/** EN | ID switch. The labels are language codes, so the control itself is never translated. */
export function LangToggle({ dark, className }: { dark?: boolean; className?: string }) {
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const pick = async (key: (typeof LANGS)[number]['key']) => {
    if (key === lang || busy) return;
    setBusy(true);
    try {
      await setLanguage(key);
    } catch {
      toast.error('Language could not be loaded', ['Check the connection and try again.']);
      setBusy(false);
    }
  };
  return (
    <div
      role="group"
      aria-label={lang === 'id' ? 'Bahasa tampilan' : 'Display language'}
      data-no-translate
      className={clsx('inline-flex shrink-0 overflow-hidden rounded-md border text-[11px] font-semibold', dark ? 'border-white/25' : 'border-line', className)}
    >
      {LANGS.map((l) => (
        <button
          key={l.key}
          type="button"
          lang={l.key}
          title={l.name}
          aria-pressed={lang === l.key}
          disabled={busy}
          onClick={() => void pick(l.key)}
          className={clsx(
            'min-w-[30px] px-2 py-1.5 leading-none transition-colors',
            lang === l.key ? (dark ? 'bg-white text-navy' : 'bg-navy text-white') : dark ? 'text-white/80 hover:bg-white/10' : 'text-ink-muted hover:bg-canvas',
          )}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
