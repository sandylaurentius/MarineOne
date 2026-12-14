import { nowMs, wibParts, startOfDayWib, DAY, WIB_OFFSET_MS } from './clock';
import { getLang } from '@/i18n/lang';

/* Dates, durations and unit words follow the display language. Number notation (1,234.5) is the same in both
 * languages, matching the English-language documents and certificates the system issues. */
const MONTH_NAMES = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  id: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
};
const WEEKDAY_NAMES = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  id: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
};
const month = (i: number) => MONTH_NAMES[getLang()][i];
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
  return `${p.day} ${month(p.month)} ${p.year}`;
}
export function fmtDateShort(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${p.day} ${month(p.month)}`;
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
  return `${WEEKDAY_NAMES[getLang()][p.weekday]}, ${p.day} ${month(p.month)} ${p.year}`;
}
export function fmtMonth(v?: string | number | Date | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const p = wibParts(ms);
  return `${month(p.month)} ${String(p.year).slice(2)}`;
}
export const monthKey = (ms: number) => {
  const p = wibParts(ms);
  return `${p.year}-${pad(p.month + 1)}`;
};
export const monthLabelFromKey = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${month(m - 1)} ${String(y).slice(2)}`;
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
  // Indonesian spells the units out: "h" would read as hours (jam) to bilingual users, not days (hari).
  const u = getLang() === 'id' ? { d: ' hari', h: ' jam', m: ' mnt' } : { d: 'd', h: 'h', m: 'm' };
  const parts: string[] = [];
  if (d) parts.push(`${d}${u.d}`);
  if (h || d) parts.push(`${h}${u.h}`);
  if (!d) parts.push(`${m}${u.m}`);
  const out = opts.short ? parts.slice(0, 2).join(' ') : parts.join(' ');
  return neg ? `-${out}` : out;
}

export function fmtRelative(v?: string | number | null): string {
  const ms = toMs(v);
  if (Number.isNaN(ms)) return '—';
  const diff = ms - nowMs();
  const abs = Math.abs(diff);
  const future = diff > 0;
  const id = getLang() === 'id';
  let txt: string;
  if (abs < 45_000) return id ? (future ? 'sebentar lagi' : 'baru saja') : future ? 'in a moment' : 'just now';
  if (abs < 3600_000) txt = `${Math.round(abs / 60_000)} ${id ? 'mnt' : 'min'}`;
  else if (abs < DAY) txt = `${Math.round(abs / 3600_000)} ${id ? 'jam' : 'h'}`;
  else if (abs < 30 * DAY) txt = `${Math.round(abs / DAY)} ${id ? 'hari' : 'd'}`;
  else txt = fmtDate(ms);
  if (abs >= 30 * DAY) return txt;
  if (id) return future ? `dalam ${txt}` : `${txt} lalu`;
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
/** Compact rupiah: Rp 12.5 mn / IDR 1.24 bn (Indonesian: Rp 12.5 jt / Rp 1.24 M) */
export function fmtIDRCompact(n: number | undefined | null): string {
  if (n == null || Number.isNaN(n)) return '—';
  const a = Math.abs(n);
  const id = getLang() === 'id';
  if (a >= 1e12) return id ? `Rp ${(n / 1e12).toFixed(2)} T` : `IDR ${(n / 1e12).toFixed(2)} tn`;
  if (a >= 1e9) return id ? `Rp ${(n / 1e9).toFixed(2)} M` : `IDR ${(n / 1e9).toFixed(2)} bn`;
  if (a >= 1e6) return `Rp ${(n / 1e6).toFixed(1)} ${id ? 'jt' : 'mn'}`;
  if (a >= 1e3) return `Rp ${(n / 1e3).toFixed(0)} ${id ? 'rb' : 'k'}`;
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
