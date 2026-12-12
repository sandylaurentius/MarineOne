// Builds a compact GeoJSON of Indonesia and neighbouring land masses from
// Natural Earth 1:10m data (world-atlas package). Output is committed so the
// app's operations map renders fully offline (no map tile service required).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/countries-10m.json'), 'utf8'));

// ISO 3166-1 numeric ids
const KEEP = {
  '360': 'Indonesia',
  '458': 'Malaysia',
  '598': 'Papua New Guinea',
  '626': 'Timor-Leste',
  '608': 'Philippines',
  '702': 'Singapore',
  '096': 'Brunei',
  '036': 'Australia',
  '764': 'Thailand',
  '704': 'Vietnam',
  '116': 'Cambodia',
};

const pre = presimplify(topo);
const minWeight = quantile(pre, 0.55);
const simp = simplify(pre, minWeight);
const fc = feature(simp, simp.objects.countries);

const BBOX = { minLon: 92, maxLon: 144, minLat: -13.5, maxLat: 9.5 };
const round = (n) => Math.round(n * 1000) / 1000;

function ringInBox(ring) {
  return ring.some(([lon, lat]) => lon >= BBOX.minLon && lon <= BBOX.maxLon && lat >= BBOX.minLat && lat <= BBOX.maxLat);
}

const features = [];
for (const f of fc.features) {
  const id = String(f.id).padStart(3, '0');
  if (!KEEP[id]) continue;
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const kept = polys
    .filter((poly) => ringInBox(poly[0]))
    .map((poly) => poly.map((ring) => ring.map(([x, y]) => [round(x), round(y)])));
  if (!kept.length) continue;
  features.push({
    type: 'Feature',
    id,
    properties: { name: KEEP[id], focus: id === '360' },
    geometry: { type: 'MultiPolygon', coordinates: kept },
  });
}

const out = { type: 'FeatureCollection', features };
const json = JSON.stringify(out);
writeFileSync(new URL('../src/data/geo/region.json', import.meta.url), json);
console.log('wrote region.json', (json.length / 1024).toFixed(0) + ' KB', features.map((f) => f.properties.name).join(', '));
