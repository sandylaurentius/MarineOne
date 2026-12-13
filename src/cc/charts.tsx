/**
 * Shared chart pieces for the Command Center.
 * Palette validated with the data-viz validator (light surface #ffffff):
 * ocean · orange · teal · amber – adjacent CVD ΔE ≥ 15. Three of the four sit
 * below 3:1 contrast, so every chart ships a table view and selective labels.
 */
import { type ReactNode, useState } from 'react';
import clsx from 'clsx';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table2, BarChart3 } from 'lucide-react';

export const SERIES = ['#007DA5', '#f47230', '#00B8AE', '#f2a600'] as const;
export const GRID = '#E3E9F0';
export const AXIS = '#C5D0DC';
export const TICK = '#7A8A9B';
export const REF = '#4A5B6D';
const TICK_STYLE = { fill: TICK, fontSize: 11, fontFamily: 'Inter, system-ui, sans-serif' };

export interface TableView {
  columns: string[];
  rows: (string | number)[][];
}

/** Card with a Chart / Table toggle – the table is the accessible twin of every chart. */
export function ChartCard({ title, subtitle, children, table, footnote, actions, className }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode; table: TableView; footnote?: ReactNode; actions?: ReactNode; className?: string }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <section className={clsx('card flex min-w-0 flex-col', className)}>
      <header className="flex items-start justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="card-title">{title}</h2>
          {subtitle && <p className="text-2xs text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          <div className="inline-flex rounded-md border border-line p-0.5" role="group" aria-label="Chart or table view">
            <button className={clsx('rounded p-1', view === 'chart' ? 'bg-navy text-white' : 'text-ink-muted hover:bg-navy-50')} onClick={() => setView('chart')} aria-pressed={view === 'chart'} title="Chart view">
              <BarChart3 className="h-3.5 w-3.5" />
            </button>
            <button className={clsx('rounded p-1', view === 'table' ? 'bg-navy text-white' : 'text-ink-muted hover:bg-navy-50')} onClick={() => setView('table')} aria-pressed={view === 'table'} title="Table view">
              <Table2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>
      <div className="flex-1 p-4">
        {view === 'chart' ? (
          children
        ) : (
          <div className="max-h-[320px] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  {table.columns.map((c, i) => (
                    <th key={c} className={clsx(i > 0 && 'text-right')}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j} className={clsx(j > 0 && 'num text-right')}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {footnote && <p className="border-t border-line px-4 py-2 text-2xs text-ink-muted">{footnote}</p>}
    </section>
  );
}

interface TipPayload {
  name?: string | number;
  value?: number | string | null;
  color?: string;
  dataKey?: string | number;
}
/** Tooltip: value leads (strong), series name follows; short line key in the series colour. */
export function ChartTip({ active, payload, label, fmt, names }: { active?: boolean; payload?: TipPayload[]; label?: string | number; fmt: (v: number) => string; names?: Record<string, string> }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2 shadow-pop">
      <p className="mb-1 text-2xs font-medium text-ink-muted">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-xs">
          <span className="inline-block h-0.5 w-3 rounded" style={{ background: p.color }} />
          <span className="num font-semibold text-ink">{p.value === null || p.value === undefined ? '—' : fmt(Number(p.value))}</span>
          <span className="text-ink-muted">{names?.[String(p.dataKey)] ?? p.name}</span>
        </p>
      ))}
    </div>
  );
}

/** Single-series column chart (≤24 px columns, 4 px rounded cap, square at the baseline). */
export function ColumnChart<T extends Record<string, unknown>>({ data, x, y, name, fmt, axisFmt, height = 220, fill = false, refLine, labelKeys, color = SERIES[0] }: { data: T[]; x: keyof T & string; y: keyof T & string; name: string; fmt: (v: number) => string; axisFmt?: (v: number) => string; height?: number; /** Grow to the card's height (never below `height`), e.g. beside a taller card in the same grid row. */ fill?: boolean; refLine?: { value: number; label: string }; labelKeys?: string[]; color?: string }) {
  return (
    <div className={fill ? 'h-full' : undefined} style={fill ? { minHeight: height } : { height }}>
      <ResponsiveContainer width="100%" height="100%" minHeight={fill ? height : undefined}>
        <BarChart data={data} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
          <XAxis dataKey={x} tick={TICK_STYLE} tickLine={false} axisLine={{ stroke: AXIS }} interval={0} />
          <YAxis tick={TICK_STYLE} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => (axisFmt ?? fmt)(v)} />
          <Tooltip cursor={{ fill: 'rgba(16,46,80,0.04)' }} content={<ChartTip fmt={fmt} names={{ [y]: name }} />} />
          {refLine && <ReferenceLine y={refLine.value} stroke={REF} strokeWidth={1.5} strokeDasharray="6 4" label={{ value: refLine.label, position: 'insideTopRight', fill: REF, fontSize: 11 }} />}
          <Bar dataKey={y} name={name} fill={color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            {labelKeys && (
              <LabelList
                dataKey={y}
                position="top"
                content={(p: { x?: number | string; y?: number | string; width?: number | string; value?: unknown; index?: number }) => {
                  const row = data[p.index ?? -1];
                  if (!row || !labelKeys.includes(String(row[x]))) return null;
                  return (
                    <text x={Number(p.x) + Number(p.width) / 2} y={Number(p.y) - 5} textAnchor="middle" fill="#1B2A3A" fontSize={11} fontWeight={600}>
                      {fmt(Number(p.value))}
                    </text>
                  );
                }}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Small-multiple line (one series, optional dashed target line, end value label). */
export function MiniLine<T extends Record<string, unknown>>({ data, x, y, name, fmt, tickFmt, height = 120, target, domain = [0, 100], color = SERIES[0] }: { data: T[]; x: keyof T & string; y: keyof T & string; name: string; fmt: (v: number) => string; /** Shorter x-axis tick text; tooltip and table keep the full label. */ tickFmt?: (label: string) => string; height?: number; target?: { value: number; label: string }; domain?: [number, number]; color?: string }) {
  const lastIdx = (() => {
    for (let i = data.length - 1; i >= 0; i--) if (data[i][y] !== null && data[i][y] !== undefined) return i;
    return -1;
  })();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 14, right: 40, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          {/* Small multiples are narrow: let the axis skip labels rather than run them together. */}
          <XAxis dataKey={x} tick={TICK_STYLE} tickLine={false} axisLine={{ stroke: AXIS }} interval="equidistantPreserveStart" minTickGap={4} tickFormatter={tickFmt} />
          <YAxis domain={domain} tick={TICK_STYLE} tickLine={false} axisLine={false} width={36} tickCount={3} tickFormatter={(v: number) => fmt(v)} />
          <Tooltip cursor={{ stroke: AXIS, strokeWidth: 1 }} content={<ChartTip fmt={fmt} names={{ [y]: name }} />} />
          {target && <ReferenceLine y={target.value} stroke={REF} strokeWidth={1.5} strokeDasharray="6 4" label={{ value: target.label, position: 'insideBottomLeft', fill: REF, fontSize: 10 }} />}
          <Line
            dataKey={y}
            name={name}
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            connectNulls
            isAnimationActive={false}
            dot={(p: { cx?: number; cy?: number; index?: number }) => (p.index === lastIdx && p.cx !== undefined && p.cy !== undefined ? <circle key="end" cx={p.cx} cy={p.cy} r={4} fill={color} stroke="#fff" strokeWidth={2} /> : <g key={`d${p.index}`} />)}
            activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }}
          >
            <LabelList
              dataKey={y}
              content={(p: { x?: number | string; y?: number | string; value?: unknown; index?: number }) =>
                p.index === lastIdx && p.value !== null && p.value !== undefined ? (
                  <text x={Number(p.x) + 7} y={Number(p.y) + 4} fill="#1B2A3A" fontSize={11} fontWeight={600}>
                    {fmt(Number(p.value))}
                  </text>
                ) : null
              }
            />
          </Line>
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars (one hue, largest first), plain HTML so labels never clip. */
export function RankedBars({ rows, fmt, color = SERIES[0], onSelect, empty = 'No data in this period' }: { rows: { key: string; label: ReactNode; value: number; hint?: string }[]; fmt: (v: number) => string; color?: string; onSelect?: (key: string) => void; empty?: string }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (!rows.length || max <= 0) return <p className="py-6 text-center text-xs text-ink-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => {
        const Comp = onSelect ? 'button' : 'div';
        return (
          <li key={r.key}>
            <Comp className={clsx('grid w-full grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-left', onSelect && 'rounded hover:bg-canvas')} onClick={onSelect ? () => onSelect(r.key) : undefined} title={r.hint ?? `${typeof r.label === 'string' ? r.label : r.key}: ${fmt(r.value)}`}>
              <span className="truncate text-xs text-ink-soft">{r.label}</span>
              <span className="h-2.5 w-full">
                <span className="block h-full rounded-r" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: color }} />
              </span>
              <span className="num min-w-[4.5rem] text-right text-xs font-semibold text-ink">{fmt(r.value)}</span>
            </Comp>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Meter row: measured ratio against an optional target. Fill carries state
 * (on target / below / far below) and is always paired with a text label.
 */
export function MeterRow({ label, pct, target, standard, detail, monitored = false }: { label: ReactNode; pct: number | null; target?: { value: number; label: string }; standard?: ReactNode; detail?: ReactNode; /** An indicator with no standard: shown without a good/bad judgement. */ monitored?: boolean }) {
  const state = pct === null ? 'none' : monitored ? 'info' : target ? (pct >= target.value ? 'ok' : pct >= target.value - 15 ? 'warn' : 'bad') : pct >= 90 ? 'ok' : pct >= 75 ? 'warn' : 'bad';
  const fill = { ok: '#007DA5', warn: '#d97706', bad: '#dc3c3d', info: '#6B8299', none: '#C5D0DC' }[state];
  const track = { ok: '#C2E4F0', warn: '#fde7c2', bad: '#f8d4d4', info: '#E3E9F0', none: '#EEF3F8' }[state];
  const word = { ok: target ? 'On target' : 'Good', warn: target ? 'Below target' : 'Watch', bad: target ? 'Well below target' : 'Attention', info: 'Monitored', none: 'No data' }[state];
  return (
    <div className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-[13px] font-medium text-ink">{label}</span>
        <span className="flex shrink-0 items-baseline gap-2">
          <span className={clsx('text-2xs font-semibold', state === 'ok' ? 'text-ocean-700' : state === 'warn' ? 'text-amber-700' : state === 'bad' ? 'text-red-700' : 'text-ink-muted')}>{word}</span>
          <span className="num font-heading text-[15px] font-semibold text-navy">{pct === null ? '—' : `${pct.toFixed(pct >= 99.95 || pct === 0 ? 0 : 1)}%`}</span>
        </span>
      </div>
      <div className="relative mt-1.5 h-2 w-full rounded-full" style={{ background: track }} role="meter" aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100} aria-label={typeof label === 'string' ? label : undefined}>
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%`, background: fill }} />
        {target && <span className="absolute -top-1 h-4 border-l-[1.5px] border-dashed" style={{ left: `${target.value}%`, borderColor: REF }} title={target.label} />}
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-2xs text-ink-muted">
        <span>{detail}</span>
        <span>{target ? target.label : standard}</span>
      </div>
    </div>
  );
}
