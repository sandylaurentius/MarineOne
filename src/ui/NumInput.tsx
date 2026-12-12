import { useEffect, useState } from 'react';
import clsx from 'clsx';

const parse = (t: string) => (t.trim() === '' ? NaN : Number(t.trim().replace(',', '.')));
const same = (a: number, b: number) => (Number.isNaN(a) && Number.isNaN(b)) || a === b;

/**
 * Numeric text input that keeps partially typed values ("5.", "0,9") and
 * accepts a decimal comma. Empty → NaN. Uses inputMode="decimal" for mobile keypads.
 */
export function NumInput({ value, onChange, disabled, className, placeholder, unit, min, max, ariaLabel, invalid }: { value: number | undefined; onChange: (n: number) => void; disabled?: boolean; className?: string; placeholder?: string; unit?: string; min?: number; max?: number; ariaLabel?: string; invalid?: boolean }) {
  const v = value ?? NaN;
  const [text, setText] = useState(Number.isFinite(v) ? String(v) : '');
  useEffect(() => {
    if (!same(parse(text), v)) setText(Number.isFinite(v) ? String(v) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  const n = parse(text);
  const bad = invalid || (text.trim() !== '' && Number.isNaN(n)) || (Number.isFinite(n) && ((min !== undefined && n < min) || (max !== undefined && n > max)));
  return (
    <div className={clsx('relative', className)}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={ariaLabel}
        className={clsx('input num pr-2', unit && 'pr-12', bad && 'input-error')}
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.,\-]/g, '');
          setText(t);
          onChange(parse(t));
        }}
      />
      {unit && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-2xs text-ink-muted">{unit}</span>}
    </div>
  );
}
