import { describe, expect, it } from 'vitest';
import { createTranslator, localizeMonths } from './translate';
import id from './id.json';

describe('createTranslator', () => {
  it('translates exact text and keeps surrounding whitespace', () => {
    const t = createTranslator({ 'Sign out': 'Keluar' });
    expect(t.text('Sign out')).toBe('Keluar');
    expect(t.text('  Sign out ')).toBe('  Keluar ');
  });

  it('translates text wrapped in punctuation', () => {
    const t = createTranslator({ 'Sign out': 'Keluar', Synced: 'Tersinkron' });
    expect(t.text('(Sign out)')).toBe('(Keluar)');
    expect(t.text('Synced:')).toBe('Tersinkron:');
    expect(t.text(' · Synced')).toBe(' · Tersinkron');
    expect(t.text('“Synced”.')).toBe('“Tersinkron”.');
  });

  it('fills slots, may reorder them and translates known slot values', () => {
    const t = createTranslator({ '{0} jobs in total': 'Total {0} pekerjaan', 'Move {0} to {1}': 'Pindahkan ke {1}: {0}', 'Close {0}?': 'Tutup {0}?', ticket: 'tiket' });
    expect(t.text('12 jobs in total')).toBe('Total 12 pekerjaan');
    expect(t.text('Move MO-1 to Budi')).toBe('Pindahkan ke Budi: MO-1');
    expect(t.text('Close ticket?')).toBe('Tutup tiket?');
  });

  it('lets a plural suffix slot drop out of the translation', () => {
    const t = createTranslator({ '{0} job{1} overdue': '{0} pekerjaan terlambat', '{0} tier{1}': '{0} tingkatan', 'Job {0}': 'Pekerjaan {0}' });
    expect(t.text('3 jobs overdue')).toBe('3 pekerjaan terlambat');
    expect(t.text('1 job overdue')).toBe('1 pekerjaan terlambat');
    expect(t.text('3 tiers')).toBe('3 tingkatan');
    // A dropped slot only ever held a plural ending, and the count in front of it is a number.
    expect(t.text('Coal Sampling – tier 50,001–75,000 MT')).toBe('Coal Sampling – tier 50,001–75,000 MT');
    expect(t.text('Coal Sampling – tier')).toBe('Coal Sampling – tier');
    // Reference codes count as values in patterns that are almost all slot.
    expect(t.text('Job MO-2027-000128')).toBe('Pekerjaan MO-2027-000128');
    expect(t.text('Job well done')).toBe('Job well done');
  });

  it('only fills count patterns such as "{0} days" with a count', () => {
    const t = createTranslator({ '{0} days': '{0} hari' });
    expect(t.text('3 days')).toBe('3 hari');
    expect(t.text('last 90 days')).toBe('last 90 days');
  });

  it('prefers the pattern with more literal text', () => {
    const t = createTranslator({ '{0} left': 'sisa {0}', 'Dispatch SLA: {0} left': 'SLA penugasan: sisa {0}' });
    expect(t.text('Dispatch SLA: 1h 20m left')).toBe('SLA penugasan: sisa 1h 20m');
  });

  it('only accepts numbers in patterns that are almost all slot', () => {
    const t = createTranslator({ '{0} d': '{0} hari' });
    expect(t.text('3 d')).toBe('3 hari');
    expect(t.text('Grade d')).toBe('Grade d');
  });

  it('does not let short patterns swallow sentences people typed', () => {
    const t = createTranslator({ '{0} left': 'sisa {0}', '{0} downloaded': '{0} diunduh', 'Report of Inspection': 'Report of Inspection' });
    expect(t.text('2h 10m left')).toBe('sisa 2h 10m');
    expect(t.text('Dent on the left')).toBe('Dent on the left');
    expect(t.text('Mohon dicek sisi left')).toBe('Mohon dicek sisi left');
    // A slot value the dictionary knows is accepted even though it contains a function word.
    expect(t.text('Report of Inspection downloaded')).toBe('Report of Inspection diunduh');
  });

  it('only fills time patterns such as "{0} left" with a duration', () => {
    const t = createTranslator({ '{0} left': 'sisa {0}', 'overdue {0}': 'terlambat {0}', 'due in {0}': 'dalam {0}' });
    expect(t.text('50m left')).toBe('sisa 50m');
    expect(t.text('overdue 2h 5m')).toBe('terlambat 2h 5m');
    expect(t.text('due in 3 hari 2 jam')).toBe('dalam 3 hari 2 jam');
    // Damage remarks end in "left" too; without a duration they stay as typed.
    expect(t.text('Dent, front left')).toBe('Dent, front left');
    expect(t.text('Hatch cover overdue inspection')).toBe('Hatch cover overdue inspection');
  });

  it('translates the parts of joined text, outermost separator first', () => {
    const t = createTranslator({ Survey: 'Survei', Open: 'Terbuka', 'Container Survey': 'Survei Kontainer', 'Tanjung Priok – Container Terminal 3': 'Tanjung Priok – Terminal Kontainer 3' });
    expect(t.text('Survey · Open')).toBe('Survei · Terbuka');
    expect(t.text('Survey · MV Star')).toBe('Survei · MV Star');
    expect(t.text('Container Survey · MV X · Tanjung Priok – Container Terminal 3')).toBe('Survei Kontainer · MV X · Tanjung Priok – Terminal Kontainer 3');
    expect(t.text('Nothing · known – here')).toBe('Nothing · known – here');
  });

  it('keeps a known run of parts together and translates slot values part by part', () => {
    const t = createTranslator({
      'Coal Sampling': 'Sampling Batu Bara',
      'Draft Survey (Initial + Final)': 'Draft Survey (Awal + Akhir)',
      'Order Hub & Dispatch · Tanjung Priok': 'Order Hub & Penugasan · Tanjung Priok',
      'Wet signatures not yet received: {0}': 'Tanda tangan basah belum diterima: {0}',
      'Vessel master': 'Nakhoda',
      'Upload the scan of the signed copy': 'Unggah hasil pindai salinan bertanda tangan',
      'Taboneo Anchorage': 'Area Labuh Taboneo',
      'depth {0} cm': 'kedalaman {0} cm',
    });
    expect(t.text('Coal Sampling + Draft Survey (Initial + Final)')).toBe('Sampling Batu Bara + Draft Survey (Awal + Akhir)');
    expect(t.text('Dimas · Order Hub & Dispatch · Tanjung Priok')).toBe('Dimas · Order Hub & Penugasan · Tanjung Priok');
    expect(t.text('Wet signatures not yet received: Vessel master · Upload the scan of the signed copy')).toBe(
      'Tanda tangan basah belum diterima: Nakhoda · Unggah hasil pindai salinan bertanda tangan',
    );
    expect(t.text('→ Taboneo Anchorage')).toBe('→ Area Labuh Taboneo');
    expect(t.text('30 cm × 27 cm × depth 4 cm')).toBe('30 cm × 27 cm × kedalaman 4 cm');
  });

  it('prefers joined text whose parts all have entries over a pattern spanning the separator', () => {
    const t = createTranslator({
      'Competent for all requested services': 'Kompeten untuk semua layanan yang diminta',
      'Same branch': 'Cabang yang sama',
      '{0} · {1} branch': '{0} · cabang {1}',
    });
    expect(t.text('Competent for all requested services · Same branch')).toBe('Kompeten untuk semua layanan yang diminta · Cabang yang sama');
    // The pattern still serves branch names the dictionary does not know.
    expect(t.text('Budi Santoso · Banjarmasin branch')).toBe('Budi Santoso · cabang Banjarmasin');
  });

  it('translates a list in a slot only when every item has an entry', () => {
    const t = createTranslator({
      'Gross sample mass': 'Massa sampel bruto',
      'Sample seal numbers': 'Nomor segel sampel',
      'no complete tank gauging': 'pengukuran tangki belum lengkap',
      '{0} field(s) missing: {1}{2}': '{0} isian belum ada: {1}{2}',
      Open: 'Terbuka',
    });
    expect(t.text('2 field(s) missing: Gross sample mass, Sample seal numbers…')).toBe('2 isian belum ada: Massa sampel bruto, Nomor segel sampel…');
    expect(t.text('1 field(s) missing: Gross sample mass; no complete tank gauging')).toBe('1 isian belum ada: Massa sampel bruto; pengukuran tangki belum lengkap');
    // A comma inside prose is not a list: nothing is translated piecemeal.
    expect(t.text('Open, then close the hatch')).toBe('Open, then close the hatch');
  });

  it('passes through text without letters or without an entry', () => {
    const t = createTranslator({ Open: 'Terbuka' });
    expect(t.text('')).toBe('');
    expect(t.text('1,234.5')).toBe('1,234.5');
    expect(t.text('MO-2027-000128')).toBe('MO-2027-000128');
    expect(t.text('Opened')).toBe('Opened');
  });

  it('localizes English month abbreviations in dates', () => {
    expect(localizeMonths('12 Dec 2027, 08:00')).toBe('12 Des 2027, 08:00');
    expect(localizeMonths('May 2027')).toBe('Mei 2027');
    expect(localizeMonths('3 Aug – 4 Oct')).toBe('3 Agu – 4 Okt');
    expect(localizeMonths('Mayday on Dec')).toBe('Mayday on Dec');
    expect(createTranslator({}).text('Due 3 Oct 2027')).toBe('Due 3 Okt 2027');
  });
});

describe('Indonesian dictionary', () => {
  const entries = Object.entries(id as Record<string, string>);

  it('has a non-empty translation for every entry', () => {
    expect(entries.length).toBeGreaterThan(2000);
    for (const [en, tr] of entries) expect(tr.trim(), en).not.toBe('');
  });

  it('keeps every slot, except a plural suffix', () => {
    for (const [en, tr] of entries) {
      const enSlots: string[] = en.match(/\{\d+\}/g) ?? [];
      const trSlots: string[] = tr.match(/\{\d+\}/g) ?? [];
      for (const k of trSlots) expect(enSlots, `${en} → ${tr}`).toContain(k);
      for (const k of enSlots) if (!trSlots.includes(k)) expect(en, `${en} → ${tr}`).toMatch(new RegExp(`[A-Za-z]\\{${k.slice(1, -1)}\\}`));
    }
  });

  it('translates real interface text', () => {
    const t = createTranslator(id as Record<string, string>);
    expect(t.text('Sign out')).toBe('Keluar');
    expect(t.text('High priority')).toBe('Prioritas tinggi');
    expect(t.text('Notifications (3 unread)')).toBe('Notifikasi (3 belum dibaca)');
    expect(t.text('Response SLA (4 h) breached – escalated to branch head.')).toBe('SLA respons (4 jam) terlampaui – dieskalasi ke kepala cabang.');
  });
});
