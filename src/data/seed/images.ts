/**
 * Illustrative evidence images (SVG). Used for seeded demo records and as an
 * explicit "sample photo" option in DEV when no camera is available.
 * Every image carries the stamp "ILLUSTRATIVE DEMO IMAGE".
 */
import type { EvidenceCategory } from '../types';

export interface StampInfo {
  jobId: string;
  time: string; // formatted
  coords?: string;
  label?: string;
}

const W = 320;
const H = 240;

function stamp(s: StampInfo) {
  return `<rect x="0" y="${H - 30}" width="${W}" height="30" fill="rgba(7,22,41,.78)"/><text x="8" y="${H - 18}" font-family="Arial" font-size="8.5" font-weight="700" fill="#FCD34D">ILLUSTRATIVE DEMO IMAGE</text><text x="8" y="${H - 7}" font-family="Arial" font-size="8" fill="#fff">${esc(s.label ?? '')}</text><text x="${W - 8}" y="${H - 18}" font-family="Arial" font-size="8" fill="#fff" text-anchor="end">${esc(s.jobId)} · ${esc(s.time)}</text><text x="${W - 8}" y="${H - 7}" font-family="Arial" font-size="8" fill="#B0C4DB" text-anchor="end">${esc(s.coords ?? 'GPS: n/a')}</text>`;
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wrap(body: string, s: StampInfo, bg = '#DCE6EF') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${bg}"/>${body}${stamp(s)}</svg>`;
}

export function svgToDataUrl(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const CONTAINER_COLORS = ['#8B2E2E', '#1F4E79', '#2F6B3B', '#6B6F75', '#9A5B13', '#5B3A7A'];

function containerSide(color: string, damage?: 'dent' | 'hole' | 'corrosion' | 'bent', dx = 0.55, dy = 0.45) {
  let ribs = '';
  for (let x = 40; x < 290; x += 9) ribs += `<rect x="${x}" y="58" width="4" height="122" fill="rgba(0,0,0,.18)"/>`;
  let dmg = '';
  const cx = 40 + 250 * dx;
  const cy = 58 + 122 * dy;
  if (damage === 'dent') dmg = `<ellipse cx="${cx}" cy="${cy}" rx="26" ry="18" fill="rgba(0,0,0,.35)"/><ellipse cx="${cx - 5}" cy="${cy - 4}" rx="14" ry="9" fill="rgba(255,255,255,.18)"/>`;
  if (damage === 'hole') dmg = `<path d="M${cx - 10} ${cy - 8} l14 -4 l9 9 l-4 12 l-15 3 l-8 -9z" fill="#111"/>`;
  if (damage === 'corrosion') dmg = `<circle cx="${cx}" cy="${cy}" r="20" fill="#8B5A2B" opacity=".75"/><circle cx="${cx + 12}" cy="${cy + 8}" r="9" fill="#6B3E16" opacity=".8"/>`;
  if (damage === 'bent') dmg = `<path d="M40 176 Q ${cx} ${cy + 40} 290 176" stroke="#222" stroke-width="5" fill="none"/>`;
  const ring = damage ? `<circle cx="${cx}" cy="${cy}" r="34" fill="none" stroke="#EF4444" stroke-width="3" stroke-dasharray="6 4"/>` : '';
  return `<rect x="0" y="182" width="${W}" height="30" fill="#9AA5B1"/><rect x="34" y="50" width="262" height="136" fill="${color}"/><rect x="34" y="50" width="262" height="8" fill="rgba(0,0,0,.3)"/><rect x="34" y="178" width="262" height="8" fill="rgba(0,0,0,.35)"/>${ribs}<rect x="30" y="46" width="12" height="12" fill="#333"/><rect x="288" y="46" width="12" height="12" fill="#333"/><rect x="30" y="178" width="12" height="12" fill="#333"/><rect x="288" y="178" width="12" height="12" fill="#333"/>${dmg}${ring}`;
}

function containerDoor(color: string, number: string, iso: string, seal?: string) {
  let bars = '';
  for (const x of [92, 128, 196, 232]) bars += `<rect x="${x}" y="40" width="5" height="160" fill="#C9CED6"/><rect x="${x - 4}" y="112" width="13" height="8" fill="#9AA0A8"/>`;
  return `<rect x="70" y="30" width="182" height="178" fill="${color}"/><line x1="161" y1="30" x2="161" y2="208" stroke="rgba(0,0,0,.45)" stroke-width="3"/>${bars}<text x="244" y="52" font-family="Arial" font-weight="700" font-size="13" fill="#fff" text-anchor="end">${esc(number)}</text><text x="244" y="68" font-family="Arial" font-weight="700" font-size="11" fill="#fff" text-anchor="end">${esc(iso)}</text>${seal ? `<rect x="198" y="124" width="22" height="9" rx="2" fill="#F59E0B"/><text x="226" y="132" font-family="Arial" font-size="8" fill="#fff">${esc(seal)}</text>` : ''}`;
}

function sealCloseUp(seal: string) {
  return `<rect x="40" y="70" width="240" height="110" rx="10" fill="#7C8794"/><rect x="60" y="102" width="200" height="16" fill="#C9CED6"/><rect x="140" y="80" width="40" height="70" rx="6" fill="#F59E0B" stroke="#B45309" stroke-width="2"/><rect x="152" y="150" width="16" height="22" fill="#D1D5DB"/><text x="160" y="104" font-family="Arial" font-weight="700" font-size="10" fill="#111" text-anchor="middle">SEAL</text><text x="160" y="122" font-family="Arial" font-weight="700" font-size="9" fill="#111" text-anchor="middle">${esc(seal)}</text>`;
}

function draftMarks(level: number, label: string) {
  // level 0..1 position of water line
  let marks = '';
  const meters = [12, 11, 10, 9, 8, 7, 6, 5, 4];
  meters.forEach((m, i) => {
    const y = 30 + i * 20;
    marks += `<text x="150" y="${y + 14}" font-family="Arial" font-weight="700" font-size="16" fill="#fff">${i % 5 === 0 ? m + 'M' : m}</text><rect x="140" y="${y + 3}" width="6" height="12" fill="#fff"/>`;
  });
  const wy = 30 + level * 160;
  return `<rect x="60" y="20" width="220" height="${H}" fill="#1F2937"/><rect x="60" y="${wy - 30}" width="220" height="${H}" fill="#7F1D1D"/>${marks}<path d="M0 ${wy} q 20 -6 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 V ${H} H 0z" fill="#0E7490" opacity=".88"/><text x="290" y="40" font-family="Arial" font-size="11" fill="#1B2A3A" text-anchor="end" font-weight="700">${esc(label)}</text>`;
}

function vesselOverview(kind: 'container' | 'bulk' | 'lpg' | 'tanker' | 'general') {
  let deck = '';
  if (kind === 'container') for (let x = 70; x < 230; x += 16) deck += `<rect x="${x}" y="${92 - ((x / 16) % 3) * 6}" width="14" height="${30 + ((x / 16) % 3) * 6}" fill="${CONTAINER_COLORS[(x / 16) % 6 | 0]}"/>`;
  if (kind === 'bulk') for (let x = 76; x < 230; x += 30) deck += `<rect x="${x}" y="110" width="22" height="12" fill="#4B5563"/><line x1="${x + 26}" y1="70" x2="${x + 26}" y2="122" stroke="#F59E0B" stroke-width="3"/>`;
  if (kind === 'lpg') deck += `<rect x="80" y="96" width="60" height="26" rx="13" fill="#E5E7EB"/><rect x="150" y="96" width="70" height="26" rx="13" fill="#E5E7EB"/>`;
  if (kind === 'tanker' || kind === 'general') deck += `<rect x="80" y="112" width="150" height="10" fill="#9CA3AF"/><line x1="150" y1="80" x2="150" y2="122" stroke="#F59E0B" stroke-width="3"/>`;
  return `<rect x="0" y="0" width="${W}" height="140" fill="#BFD6E6"/><rect x="0" y="140" width="${W}" height="${H - 140}" fill="#2B6C8F"/><path d="M40 122 H280 L262 158 H58z" fill="#102E50"/><rect x="236" y="84" width="30" height="38" fill="#F3F4F6"/><rect x="242" y="72" width="16" height="12" fill="#E5E7EB"/>${deck}<path d="M58 158 H262" stroke="#7F1D1D" stroke-width="5"/>`;
}

function coalSampling(seal?: string) {
  return `<rect x="0" y="150" width="${W}" height="70" fill="#6B7280"/><path d="M20 180 Q 90 70 170 120 T 300 175 V 200 H 20z" fill="#111827"/><rect x="200" y="70" width="110" height="10" fill="#9CA3AF" transform="rotate(-12 200 70)"/><rect x="60" y="150" width="46" height="52" rx="4" fill="#E5E7EB" stroke="#9CA3AF"/><rect x="66" y="140" width="34" height="10" fill="#374151"/>${seal ? `<rect x="110" y="160" width="60" height="16" rx="2" fill="#F59E0B"/><text x="140" y="172" font-family="Arial" font-size="8" font-weight="700" text-anchor="middle">${esc(seal)}</text>` : ''}`;
}

function measurementDisplay(title: string, value: string, unit: string) {
  return `<rect x="70" y="40" width="180" height="140" rx="14" fill="#1F2937"/><rect x="88" y="66" width="144" height="58" rx="6" fill="#A7F3D0"/><text x="224" y="108" font-family="Courier New" font-weight="700" font-size="26" fill="#064E3B" text-anchor="end">${esc(value)}</text><text x="160" y="146" font-family="Arial" font-size="11" fill="#E5E7EB" text-anchor="middle">${esc(unit)}</text><text x="160" y="58" font-family="Arial" font-size="9" fill="#9CA3AF" text-anchor="middle">${esc(title)}</text>`;
}

function documentSheet(title: string) {
  let lines = '';
  for (let y = 86; y < 190; y += 12) lines += `<rect x="96" y="${y}" width="${100 + ((y * 7) % 40)}" height="4" fill="#CBD5E1"/>`;
  return `<rect x="80" y="30" width="160" height="176" fill="#fff" stroke="#CBD5E1"/><rect x="96" y="46" width="128" height="10" fill="#102E50"/><text x="96" y="74" font-family="Arial" font-size="9" font-weight="700" fill="#1B2A3A">${esc(title)}</text>${lines}<circle cx="214" cy="182" r="14" fill="none" stroke="#2563EB" stroke-width="2"/>`;
}

function cargo(kind: 'coils' | 'bags' | 'lashing' | 'boxes') {
  let b = '';
  if (kind === 'coils') for (let i = 0; i < 6; i++) b += `<circle cx="${70 + (i % 3) * 80}" cy="${100 + Math.floor(i / 3) * 70}" r="32" fill="#9CA3AF" stroke="#4B5563" stroke-width="4"/><circle cx="${70 + (i % 3) * 80}" cy="${100 + Math.floor(i / 3) * 70}" r="10" fill="#374151"/>`;
  if (kind === 'bags') for (let i = 0; i < 12; i++) b += `<rect x="${40 + (i % 4) * 62}" y="${70 + Math.floor(i / 4) * 40}" width="56" height="34" rx="8" fill="#E7D7B8" stroke="#A8916B"/>`;
  if (kind === 'boxes') for (let i = 0; i < 9; i++) b += `<rect x="${60 + (i % 3) * 70}" y="${60 + Math.floor(i / 3) * 46}" width="62" height="40" fill="#C08A4A" stroke="#7C5A2E"/>`;
  if (kind === 'lashing') b = `<rect x="70" y="80" width="180" height="90" fill="#475569"/><line x1="40" y1="200" x2="120" y2="90" stroke="#FACC15" stroke-width="5"/><line x1="280" y1="200" x2="200" y2="90" stroke="#FACC15" stroke-width="5"/><circle cx="40" cy="200" r="7" fill="#111"/><circle cx="280" cy="200" r="7" fill="#111"/>`;
  return `<rect x="0" y="200" width="${W}" height="20" fill="#6B7280"/>${b}`;
}

function safetyPpe() {
  return `<path d="M110 120 Q 110 60 160 60 Q 210 60 210 120 Z" fill="#FACC15" stroke="#CA8A04" stroke-width="3"/><rect x="96" y="118" width="128" height="12" rx="6" fill="#EAB308"/><rect x="120" y="140" width="80" height="60" fill="#F97316"/><rect x="120" y="160" width="80" height="8" fill="#E5E7EB"/><rect x="120" y="180" width="80" height="8" fill="#E5E7EB"/>`;
}

export interface IllustrationSpec {
  category: EvidenceCategory;
  variant?: number;
  containerNo?: string;
  iso?: string;
  seal?: string;
  damage?: 'dent' | 'hole' | 'corrosion' | 'bent';
  draftLevel?: number;
  draftLabel?: string;
  vesselKind?: 'container' | 'bulk' | 'lpg' | 'tanker' | 'general';
  measureTitle?: string;
  measureValue?: string;
  measureUnit?: string;
  docTitle?: string;
  cargoKind?: 'coils' | 'bags' | 'lashing' | 'boxes';
}

export function illustration(spec: IllustrationSpec, s: StampInfo): string {
  const v = spec.variant ?? 0;
  const color = CONTAINER_COLORS[v % CONTAINER_COLORS.length];
  let body = '';
  let bg = '#DCE6EF';
  switch (spec.category) {
    case 'damage':
      body = containerSide(color, spec.damage ?? 'dent', 0.3 + ((v * 0.17) % 0.5), 0.35 + ((v * 0.13) % 0.35));
      break;
    case 'container_no':
      body = containerDoor(color, spec.containerNo ?? 'ABCU 123456 1', spec.iso ?? '22G1', spec.seal);
      break;
    case 'seal':
      body = sealCloseUp(spec.seal ?? 'SL 000000');
      break;
    case 'draft_mark':
      body = draftMarks(spec.draftLevel ?? 0.5, spec.draftLabel ?? 'Draft mark');
      bg = '#BFD6E6';
      break;
    case 'overview':
      body = spec.vesselKind ? vesselOverview(spec.vesselKind) : containerSide(color);
      break;
    case 'sampling':
      body = coalSampling(spec.seal);
      bg = '#CBD5E1';
      break;
    case 'measurement':
    case 'equipment':
      body = measurementDisplay(spec.measureTitle ?? 'Reading', spec.measureValue ?? '1.0185', spec.measureUnit ?? 't/m³');
      break;
    case 'document':
      body = documentSheet(spec.docTitle ?? 'Document');
      break;
    case 'cargo':
      body = cargo(spec.cargoKind ?? 'boxes');
      break;
    case 'safety':
      body = safetyPpe();
      break;
    default:
      body = documentSheet('Field record');
  }
  return wrap(body, s, bg);
}

export function illustrationDataUrl(spec: IllustrationSpec, s: StampInfo) {
  return svgToDataUrl(illustration(spec, s));
}
