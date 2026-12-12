/**
 * Demo clock.
 * The prototype simulates Marine One operating in December 2027 (post go-live of
 * DEV and SIM per the FLP 2026 roadmap). The real time-of-day (WIB) is kept and
 * the date is moved to the anchor date when demo data is seeded or reset, so
 * SLA countdowns and timestamps flow in real time during the presentation.
 */
let offsetMs = 0;

export const WIB_OFFSET_MS = 7 * 3600_000; // Asia/Jakarta, UTC+7, no DST
export const DEMO_ANCHOR = { year: 2027, monthIndex: 11, day: 13 }; // Monday 13 Dec 2027

export function setClockOffset(ms: number) {
  offsetMs = ms;
}
export function getClockOffset() {
  return offsetMs;
}
export function nowMs(): number {
  return Date.now() + offsetMs;
}
export function now(): Date {
  return new Date(nowMs());
}
export function nowIso(): string {
  return new Date(nowMs()).toISOString();
}

/** Offset that maps the current real WIB time-of-day onto the anchor date. */
export function computeAnchorOffset(realMs = Date.now()): number {
  const wib = new Date(realMs + WIB_OFFSET_MS);
  const anchorUtc = Date.UTC(
    DEMO_ANCHOR.year,
    DEMO_ANCHOR.monthIndex,
    DEMO_ANCHOR.day,
    wib.getUTCHours(),
    wib.getUTCMinutes(),
    wib.getUTCSeconds(),
    wib.getUTCMilliseconds(),
  ) - WIB_OFFSET_MS;
  return anchorUtc - realMs;
}

/** Start of the WIB calendar day containing `ms` (returned as UTC epoch ms). */
export function startOfDayWib(ms: number): number {
  const shifted = ms + WIB_OFFSET_MS;
  return shifted - (shifted % 86_400_000) - WIB_OFFSET_MS;
}

export function wibParts(ms: number) {
  const d = new Date(ms + WIB_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hours: d.getUTCHours(),
    minutes: d.getUTCMinutes(),
    seconds: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  };
}

/** Build an epoch ms for a WIB wall-clock date/time. */
export function wibToMs(year: number, monthIndex: number, day: number, h = 0, m = 0): number {
  return Date.UTC(year, monthIndex, day, h, m) - WIB_OFFSET_MS;
}

export const HOUR = 3600_000;
export const MIN = 60_000;
export const DAY = 86_400_000;
