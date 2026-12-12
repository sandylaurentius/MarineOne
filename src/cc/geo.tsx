/** Offline map helpers (d3-geo + bundled Natural Earth-derived outlines). */
import { useMemo } from 'react';
import { geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import type { FeatureCollection, Geometry } from 'geojson';
import region from '@/data/geo/region.json';
import type { Vessel } from '@/data/types';

export const MAP_W = 1000;
export const MAP_H = 560;

const geo = region as unknown as FeatureCollection<Geometry, { name: string; focus?: boolean }>;

export const NAV_LABEL: Record<Vessel['navStatus'], string> = {
  underway: 'Underway',
  arriving: 'Arriving',
  at_anchor: 'At anchor',
  moored: 'Moored',
};
export const NAV_COLOR: Record<Vessel['navStatus'], string> = {
  underway: '#007DA5',
  arriving: '#f47230',
  at_anchor: '#102E50',
  moored: '#009A92',
};

/** Projection fitted to the Indonesian archipelago, plus pre-built land paths. */
export function useIndonesiaProjection(width = MAP_W, height = MAP_H) {
  return useMemo(() => {
    const box: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [94.5, 6.8],
            [141.5, 6.8],
            [141.5, -11.2],
            [94.5, -11.2],
            [94.5, 6.8],
          ],
        ],
      },
    };
    const projection: GeoProjection = geoMercator().fitExtent(
      [
        [12, 12],
        [width - 12, height - 12],
      ],
      box,
    );
    const path = geoPath(projection);
    const land = geo.features.map((f) => ({ id: String(f.id ?? f.properties.name), name: f.properties.name, focus: !!f.properties.focus, d: path(f) ?? '' }));
    return { projection, land };
  }, [width, height]);
}

/** Small vessel glyph: arrow when moving, circle when stationary. */
export function VesselGlyph({ v, x, y, selected, onClick, size = 1 }: { v: Vessel; x: number; y: number; selected?: boolean; onClick?: () => void; size?: number }) {
  const c = NAV_COLOR[v.navStatus];
  const moving = v.navStatus === 'underway' || v.navStatus === 'arriving';
  return (
    <g transform={`translate(${x},${y})`} className={onClick ? 'cursor-pointer' : undefined} onClick={onClick} role={onClick ? 'button' : undefined} aria-label={`${v.name}, ${NAV_LABEL[v.navStatus]}`} tabIndex={onClick ? 0 : undefined} onKeyDown={(e) => onClick && (e.key === 'Enter' || e.key === ' ') && onClick()}>
      <circle r={12 * size} fill="transparent" />
      {selected && <circle r={11 * size} fill="none" stroke={c} strokeWidth={1.5} strokeDasharray="3 2" />}
      {moving ? (
        <path d={`M0,${-7 * size} L${5 * size},${6 * size} L0,${3 * size} L${-5 * size},${6 * size} Z`} transform={`rotate(${v.heading})`} fill={c} stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
      ) : (
        <circle r={4.5 * size} fill={c} stroke="#fff" strokeWidth={2} />
      )}
      <title>{`${v.name} – ${NAV_LABEL[v.navStatus]}${moving ? ` ${v.speed.toFixed(1)} kn` : ''}`}</title>
    </g>
  );
}
