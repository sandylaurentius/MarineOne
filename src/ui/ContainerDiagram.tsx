import clsx from 'clsx';
import type { ContainerComponent, DamageRecord, Severity } from '@/data/types';
import { COMPONENT_LABEL, describeLocation } from '@/lib/container';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Unfolded container layout (all dimensions in SVG units). */
const PARTS: { key: ContainerComponent; label: string; short?: string; rects: Rect[] }[] = [
  { key: 'roof', label: COMPONENT_LABEL.roof, rects: [{ x: 160, y: 14, w: 330, h: 58 }] },
  { key: 'front', label: COMPONENT_LABEL.front, short: 'Front', rects: [{ x: 32, y: 84, w: 104, h: 96 }] },
  { key: 'left', label: COMPONENT_LABEL.left, rects: [{ x: 160, y: 84, w: 330, h: 96 }] },
  { key: 'doors', label: COMPONENT_LABEL.doors, rects: [{ x: 514, y: 84, w: 104, h: 96 }] },
  { key: 'right', label: COMPONENT_LABEL.right, rects: [{ x: 160, y: 192, w: 330, h: 96 }] },
  { key: 'floor', label: COMPONENT_LABEL.floor, rects: [{ x: 160, y: 300, w: 330, h: 44 }] },
  { key: 'understructure', label: COMPONENT_LABEL.understructure, rects: [{ x: 160, y: 352, w: 330, h: 40 }] },
  {
    key: 'corner_posts',
    label: COMPONENT_LABEL.corner_posts,
    rects: [
      { x: 140, y: 84, w: 16, h: 96 },
      { x: 494, y: 84, w: 16, h: 96 },
      { x: 140, y: 192, w: 16, h: 96 },
      { x: 494, y: 192, w: 16, h: 96 },
    ],
  },
];

export { COMPONENT_LABEL, describeLocation };

export const SEVERITY_COLOR: Record<Severity, string> = { Minor: '#0EA5E9', Moderate: '#F59E0B', Major: '#EA580C', Critical: '#DC2626' };

export function ContainerDiagram({
  damages,
  onPick,
  selectedId,
  onSelectDamage,
  readOnly,
  highlight,
  className,
}: {
  damages: DamageRecord[];
  onPick?: (component: ContainerComponent, x: number, y: number, label: string) => void;
  selectedId?: string;
  onSelectDamage?: (id: string) => void;
  readOnly?: boolean;
  highlight?: ContainerComponent;
  className?: string;
}) {
  const handle = (e: React.MouseEvent<SVGRectElement>, comp: ContainerComponent, r: Rect, idx: number) => {
    if (readOnly || !onPick) return;
    const svg = (e.target as SVGRectElement).ownerSVGElement!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    const fx = Math.min(1, Math.max(0, (p.x - r.x) / r.w));
    const fy = Math.min(1, Math.max(0, (p.y - r.y) / r.h));
    onPick(comp, idx > 0 ? (idx + fx) / 4 : fx, fy, describeLocation(comp, fx, fy, idx));
  };
  const markerPos = (d: DamageRecord) => {
    const part = PARTS.find((p) => p.key === d.component)!;
    if (d.component === 'corner_posts') {
      const idx = Math.min(3, Math.floor(d.x * 4));
      const r = part.rects[idx];
      return { x: r.x + r.w / 2, y: r.y + d.y * r.h };
    }
    const r = part.rects[0];
    return { x: r.x + d.x * r.w, y: r.y + d.y * r.h };
  };
  return (
    <svg viewBox="0 0 650 420" className={clsx('w-full select-none', className)} role="img" aria-label="Container diagram – select a component to record damage">
      <defs>
        <pattern id="corr" width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="#EEF3F8" />
          <line x1="5" y1="0" x2="5" y2="10" stroke="#C9D6E3" strokeWidth="2" />
        </pattern>
        <pattern id="floorp" width="22" height="10" patternUnits="userSpaceOnUse">
          <rect width="22" height="10" fill="#F3EBDD" />
          <line x1="0" y1="10" x2="22" y2="10" stroke="#D6C6A8" strokeWidth="1.5" />
        </pattern>
        <pattern id="under" width="24" height="10" patternUnits="userSpaceOnUse">
          <rect width="24" height="10" fill="#E2E8F0" />
          <line x1="12" y1="0" x2="12" y2="10" stroke="#94A3B8" strokeWidth="3" />
        </pattern>
      </defs>
      {PARTS.map((p) =>
        p.rects.map((r, i) => {
          const isHl = highlight === p.key;
          const count = damages.filter((d) => d.component === p.key).length;
          const fill = p.key === 'floor' ? 'url(#floorp)' : p.key === 'understructure' ? 'url(#under)' : p.key === 'corner_posts' ? '#94A3B8' : 'url(#corr)';
          return (
            <g key={`${p.key}-${i}`}>
              <rect
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                rx={3}
                fill={fill}
                stroke={isHl ? '#007DA5' : count ? '#EA580C' : '#7F9CBE'}
                strokeWidth={isHl ? 3 : 1.5}
                className={clsx(!readOnly && 'cursor-crosshair transition-opacity hover:opacity-80')}
                onClick={(e) => handle(e, p.key, r, i)}
              >
                <title>{p.label}</title>
              </rect>
              {i === 0 && p.key !== 'corner_posts' && (
                <text x={r.x + 7} y={r.y + 23} fontSize="21" fontWeight={600} fill="#102E50" stroke="#fff" strokeWidth={4} paintOrder="stroke" pointerEvents="none" fontFamily="Inter, sans-serif">
                  {p.short ?? p.label}
                  {count ? ` (${count})` : ''}
                </text>
              )}
            </g>
          );
        }),
      )}
      {/* door details */}
      <g pointerEvents="none" stroke="#7F9CBE" strokeWidth="1.5">
        <line x1="566" y1="88" x2="566" y2="176" />
        <line x1="540" y1="92" x2="540" y2="172" strokeWidth="2.5" />
        <line x1="592" y1="92" x2="592" y2="172" strokeWidth="2.5" />
      </g>
      <text x={325} y={414} fontSize="18" fill="#5B6B7C" textAnchor="middle" fontFamily="Inter, sans-serif" pointerEvents="none">
        Dark bars at each end of the side walls = corner posts
      </text>
      {damages.map((d, i) => {
        const pos = markerPos(d);
        const sel = d.id === selectedId;
        return (
          <g key={d.id} className={clsx(onSelectDamage && 'cursor-pointer')} onClick={() => onSelectDamage?.(d.id)}>
            {/* invisible enlarged touch target */}
            <circle cx={pos.x} cy={pos.y} r={22} fill="transparent" />
            {sel && <circle cx={pos.x} cy={pos.y} r={18} fill="none" stroke="#102E50" strokeWidth={2.5} strokeDasharray="4 3" />}
            <circle cx={pos.x} cy={pos.y} r={13} fill={SEVERITY_COLOR[d.severity]} stroke="#fff" strokeWidth={2.5} />
            <text x={pos.x} y={pos.y + 4.5} fontSize="13" fontWeight={700} fill="#fff" textAnchor="middle" fontFamily="Inter, sans-serif" pointerEvents="none">
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function SeverityLegend() {
  return (
    <div className="flex flex-wrap gap-3 text-2xs text-ink-muted">
      {(Object.keys(SEVERITY_COLOR) as Severity[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEVERITY_COLOR[s] }} /> {s}
        </span>
      ))}
    </div>
  );
}
