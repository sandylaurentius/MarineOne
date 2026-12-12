import { nowMs, wibParts, startOfDayWib, DAY, WIB_OFFSET_MS } from './clock';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');

export const toMs = (v?: string | number | Date | null): number => {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  return Date.parse(v);
};

export function fmtDate(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${p.day} ${MONTHS[p.month]} ${p.year}`;
}
export function fmtDateShort(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${p.day} ${MONTHS[p.month]}`;
}
export function fmtTime(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${pad(p.hours)}:${pad(p.minutes)}`;
}
export function fmtDateTime(v?: string | number | Date | null, withTz = false): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  return `${fmtDate(ms)}, ${fmtTime(ms)}${withTz ? ' WIB' : ''}`;
}
export function fmtWeekdayDate(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${WEEKDAYS[p.weekday]}, ${p.day} ${MONTHS[p.month]} ${p.year}`;
}
export function fmtMonth(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${MONTHS[p.month]} ${String(p.year).slice(2)}`;
}
export const monthKey = (ms: number) => {
  const p = wibParts(ms);
  return `${p.year}-${pad(p.month + 1)}`;
};
export const monthLabelFromKey = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
};

/** Value for <input type="datetime-local"> in WIB. */
export function toLocalInput(v?: string | number | null): string {
  const ms = toMs(v ?? nowMs());
  if (Number.isNaN(ms)) return '';
  const p = wibParts(ms);
  return `${p.year}-${pad(p.month + 1)}-${pad(p.day)}T${pad(p.hours)}:${pad(p.minutes)}`;
}
export function fromLocalInput(s: string): string {
  if (!s) return '';
  const [d, t = '00:00'] = s.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, da, h, mi) - WIB_OFFSET_MS).toISOString();
}

export function fmtDuration(ms: number, opts: { short?: boolean } = {}): string {
  const neg = ms < 0;
  let s = Math.round(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h || d) parts.push(`${h}h`);
  if (!d) parts.push(`${m}m`);
  const out = opts.short ? parts.slice(0, 2).join(' ') : parts.join(' ');
  return neg ? `-${out}` : out;
}

export function fmtRelative(v?: string | number | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const diff = ms - nowMs();
  const abs = Math.abs(diff);
  const future = diff > 0;
  let txt: string;
  if (abs < 45_000) return future ? 'in a moment' : 'just now';
  if (abs < 3600_000) txt = `${Math.round(abs / 60_000)} min`;
  else if (abs < DAY) txt = `${Math.round(abs / 3600_000)} h`;
  else if (abs < 30 * DAY) txt = `${Math.round(abs / DAY)} d`;
  else txt = fmtDate(ms);
  if (abs >= 30 * DAY) return txt;
  return future ? `in ${txt}` : `${txt} ago`;
}

export const isToday = (v?: string | null) => {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return false;
  return startOfDayWib(ms) === startOfDayWib(nowMs());
};
export const sameDayWib = (a: number, b: number) => startOfDayWib(a) === startOfDayWib(b);

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export function fmtNum(n: number | undefined | null, decimals = 0): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (decimals === 0) return nf0.format(n);
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
}
export function fmtIDR(n: number | undefined | null): string {
  if (n == null || Number.isNaN(n)) return '—';
  // ASCII minus before the currency ("-Rp 75,000"): the PDF core fonts have no U+2212.
  return n < 0 ? `-Rp ${nf0.format(Math.round(-n))}` : `Rp ${nf0.format(Math.round(n))}`;
}
/** Compact rupiah: Rp 12.5 mn / IDR 1.24 bn */
export function fmtIDRCompact(n: number | undefined | null): string {
  if (n == null || Number.isNaN(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e12) return `IDR ${(n / 1e12).toFixed(2)} tn`;
  if (a >= 1e9) return `IDR ${(n / 1e9).toFixed(2)} bn`;
  if (a >= 1e6) return `Rp ${(n / 1e6).toFixed(1)} mn`;
  if (a >= 1e3) return `Rp ${(n / 1e3).toFixed(0)} k`;
  return `Rp ${nf0.format(n)}`;
}
export function fmtPct(n: number | undefined | null, decimals = 0): string {
  if (n == null || Number.isNaN(n)) return '—';
  return `${n.toFixed(decimals)}%`;
}
export function initials(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}
export function fmtCoord(lat?: number, lng?: number): string {
  if (lat == null || lng == null) return '—';
  const la = `${Math.abs(lat).toFixed(4)}°${lat < 0 ? 'S' : 'N'}`;
  const lo = `${Math.abs(lng).toFixed(4)}°${lng < 0 ? 'W' : 'E'}`;
  return `${la}, ${lo}`;
}
export const plural = (n: number, w: string, p = `${w}s`) => `${fmtNum(n)} ${n === 1 ? w : p}`;
