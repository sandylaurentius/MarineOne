/**
 * Dictionary-based translation of rendered English UI text.
 *
 * Keys are the English text exactly as the code renders it. A key may contain numbered slots ({0}, {1}) for the
 * values a template inserts; the matching value is translated too when the dictionary knows it. Lookup order:
 * the exact text, the text without surrounding punctuation, joined text whose every part has an exact entry
 * (lists joined by ", " or "; " included), slot patterns, then the parts of a text joined by " · ", " | ", " • ",
 * " + ", " – ", ": " or " × " (outermost
 * first; the longest run of parts the dictionary knows is taken whole, so "Draft Survey (Initial + Final)"
 * survives a " + " split). Text with no entry is returned unchanged.
 *
 * Patterns with little literal text of their own (such as "{0} left") would otherwise match whole sentences that
 * people typed; their slots refuse running prose unless the dictionary knows the value.
 */

export interface Translator {
  /** The translation, or the input unchanged when the dictionary has no entry for it. */
  text(s: string): string;
  readonly size: number;
}

interface Pattern {
  re: RegExp;
  to: string;
  slots: number[];
  needle: string;
  /** Patterns with almost no literal text only accept numbers in their slots. */
  numeric: boolean;
  /** Patterns with little literal text refuse slot values that read as prose. */
  guarded: boolean;
  /** Plural endings ("alert{1}" with no {1} in the translation): only "", "s" or "es" fit. */
  suffixes: number[];
  /** The count in front of a pluralised word ("{0} tier{1}") must be a number. */
  count: number | null;
  /** "{0} left" and the like: the slot must be a duration ("2h 5m"), so "Dent, front left" stays as typed. */
  timed: number | null;
  weight: number;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A number, or a reference code such as MO-2027-000128 or INV/MO/2027/12/00042. */
const NUMBER = /^[-+]?\d[\d.,:/]*\s?%?$|^[A-Z][A-Z0-9]*(?:[-/][A-Z0-9]+)+$/;
const WRAP = /^([\s·•–—\-([“"'→←]*)(.*?)([\s.,:;…?!*)\]”"'→]*)$/s;
/** Separators from the outermost to the innermost: " · " joins whole facts, " – " often sits inside a name. */
const SEPARATORS = [/(\s·\s)/, /(\s\|\s)/, /(\s•\s)/, /(\s\+\s)/, /(\s[–—]\s)/, /(:\s)/, /(\s×\s)/];
/** Also lists ("A, B; C"), but only where every item has an entry: prose is full of commas. */
const PART_SEPARATORS = [...SEPARATORS, /(;\s)/, /(,\s)/];
/** "{0} days" and the like: the slot is a count, so "last 90 days" is not "{0} days" with "last 90". */
const COUNT = /^\{(\d+)\} (?:days|hours|minutes|jobs|invoices|messages|items|boxes|photos|vessels|parties|tiers|alerts|records|certificates|samples|containers)$/;
/** Patterns whose only slot is a remaining or elapsed time; damage locations and notes end in "left" too. */
const TIMED = /^(?:\{(\d+)\} left|overdue \{(\d+)\}|due in \{(\d+)\})$/;
const DURATION = /^[-<~]?\s?\d/;
/** Function words of running text (English and Indonesian); UI values in slots hardly ever contain them. */
const PROSE =
  /(?:^|\s)(?:the|a|an|is|are|was|were|to|of|on|not|we|our|you|your|please|but|with|for|from|this|that|has|have|had|will|can|should|The|We|Our|Please|This|yang|di|ke|dari|untuk|dengan|ini|itu|tidak|sudah|belum|mohon|kami|saya|akan|pada|Mohon|Kami|Saya)(?=$|[\s,.;:!?)])/;
const MONTH_ID: Record<string, string> = { May: 'Mei', Aug: 'Agu', Oct: 'Okt', Dec: 'Des' };
const MEMO_LIMIT = 20000;

/** English month abbreviations inside dates (for text that was stored in English) → Indonesian. */
export function localizeMonths(s: string): string {
  if (!/(May|Aug|Oct|Dec)/.test(s)) return s;
  return s
    .replace(/\b(\d{1,2}) (May|Aug|Oct|Dec)\b/g, (_, d: string, m: string) => `${d} ${MONTH_ID[m]}`)
    .replace(/\b(May|Aug|Oct|Dec) (\d{4}|\d{2})\b/g, (_, m: string, y: string) => `${MONTH_ID[m]} ${y}`);
}

export function createTranslator(dict: Record<string, string>): Translator {
  const exact = new Map<string, string>();
  const patterns: Pattern[] = [];
  for (const [en, id] of Object.entries(dict)) {
    if (!/\{\d+\}/.test(en)) {
      exact.set(en, id);
      continue;
    }
    let src = '';
    let needle = '';
    const slots: number[] = [];
    for (const part of en.split(/(\{\d+\})/)) {
      const slot = /^\{(\d+)\}$/.exec(part);
      if (slot) {
        src += '(.*?)';
        slots.push(Number(slot[1]));
      } else if (part) {
        src += esc(part);
        if (part.trim().length > needle.length) needle = part.trim();
      }
    }
    const literal = en.replace(/\{\d+\}/g, '');
    const letters = literal.replace(/[^A-Za-z]/g, '').length;
    const suffixes = slots.filter((k) => !id.includes(`{${k}}`) && new RegExp(`[A-Za-z]\\{${k}\\}`).test(en));
    const lead = /^\{(\d+)\}/.exec(en);
    const counted = COUNT.exec(en);
    const count = counted ? Number(counted[1]) : suffixes.length && lead ? Number(lead[1]) : null;
    const t = TIMED.exec(en);
    const timed = t ? Number(t[1] ?? t[2] ?? t[3]) : null;
    patterns.push({ re: new RegExp(`^${src}$`, 's'), to: id, slots, needle, numeric: letters < 4, guarded: letters < 12, suffixes, count, timed, weight: literal.length });
  }
  patterns.sort((a, b) => b.weight - a.weight);

  const memo = new Map<string, string>();

  const viaPattern = (core: string, depth: number): string | null => {
    for (const p of patterns) {
      if (p.needle && !core.includes(p.needle)) continue;
      const m = p.re.exec(core);
      if (!m) continue;
      const values = m.slice(1);
      if (p.numeric && values.some((v) => v && !NUMBER.test(v.trim()))) continue;
      if (p.suffixes.some((k) => !/^(?:s|es)?$/.test(values[p.slots.indexOf(k)] ?? ''))) continue;
      if (p.count !== null && !NUMBER.test((values[p.slots.indexOf(p.count)] ?? '').trim())) continue;
      if (p.timed !== null && !DURATION.test((values[p.slots.indexOf(p.timed)] ?? '').trim())) continue;
      if (p.guarded && values.some((v) => v && PROSE.test(v) && lookup(v, depth + 1) === null)) continue;
      const bySlot = new Map<number, string>();
      p.slots.forEach((slot, i) => bySlot.set(slot, values[i] ?? ''));
      return p.to.replace(/\{(\d+)\}/g, (_, k: string) => {
        const v = bySlot.get(Number(k)) ?? '';
        return depth < 2 ? translate(v, 0, depth + 1) : v;
      });
    }
    return null;
  };

  /** Exact entry, allowing surrounding whitespace and punctuation; never a pattern. */
  function known(text: string): string | null {
    const lead = /^\s*/.exec(text)![0];
    const trail = /\s*$/.exec(text.slice(lead.length))![0];
    const core = text.slice(lead.length, text.length - trail.length);
    if (!core || !/[A-Za-z]/.test(core)) return null;
    const hit = exact.get(core);
    if (hit !== undefined) return lead + hit + trail;
    const w = WRAP.exec(core);
    if (w && (w[1] || w[3]) && /[A-Za-z]/.test(w[2])) {
      const inner = exact.get(w[2]);
      if (inner !== undefined) return lead + w[1] + inner + w[3] + trail;
    }
    return null;
  }

  /**
   * Joined text whose every part has an exact entry (parts may split again at inner separators). This beats a
   * slot pattern spanning the separator: "{0} · {1} branch" must not turn "… · Same branch" into "… · cabang Same".
   */
  function knownParts(core: string, level: number): string | null {
    for (let i = level; i < PART_SEPARATORS.length; i++) {
      const parts = core.split(PART_SEPARATORS[i]);
      if (parts.length < 3) continue;
      const out: string[] = [];
      for (let a = 0; a < parts.length; a++) {
        const t = a % 2 ? parts[a] : known(parts[a]) ?? knownParts(parts[a], i + 1);
        if (t === null) return null;
        out.push(t);
      }
      return out.join('');
    }
    return null;
  }

  /** Exact entry, entry without surrounding punctuation, known parts, or a slot pattern. */
  function lookup(text: string, depth: number): string | null {
    const hit = known(text);
    if (hit !== null) return hit;
    const lead = /^\s*/.exec(text)![0];
    const trail = /\s*$/.exec(text.slice(lead.length))![0];
    const core = text.slice(lead.length, text.length - trail.length);
    if (!core || !/[A-Za-z]/.test(core)) return null;
    const split = knownParts(core, 0);
    if (split !== null) return lead + split + trail;
    const w = WRAP.exec(core);
    const viaP = viaPattern(core, depth);
    if (viaP !== null) return lead + viaP + trail;
    if (w && (w[1] || w[3]) && /[A-Za-z]/.test(w[2])) {
      const inner = viaPattern(w[2], depth);
      if (inner !== null) return lead + w[1] + inner + w[3] + trail;
    }
    return null;
  }

  /** Whole text, else its parts at the outermost separator present (parts at even indexes, separators between). */
  function translate(s: string, level: number, depth: number): string {
    const whole = lookup(s, depth);
    if (whole !== null) return whole;
    for (let i = level; i < SEPARATORS.length; i++) {
      const parts = s.split(SEPARATORS[i]);
      if (parts.length < 2) continue;
      const out: string[] = [];
      let changed = false;
      for (let a = 0; a < parts.length; a += 2) {
        // The longest run of parts starting here that the dictionary knows as a whole, else this part alone.
        let b = parts.length - 1;
        let t: string | null = null;
        for (; b > a; b -= 2) {
          t = lookup(parts.slice(a, b + 1).join(''), depth);
          if (t !== null) break;
        }
        if (t === null) t = translate(parts[a], i + 1, depth);
        if (t !== parts.slice(a, b + 1).join('')) changed = true;
        out.push(t);
        if (b + 1 < parts.length) out.push(parts[b + 1]);
        a = b;
      }
      return changed ? out.join('') : s;
    }
    return s;
  }

  return {
    size: exact.size + patterns.length,
    text(s: string) {
      if (!s || !/[A-Za-z]/.test(s)) return s;
      const cached = memo.get(s);
      if (cached !== undefined) return cached;
      const out = localizeMonths(translate(s, 0, 0));
      if (memo.size > MEMO_LIMIT) memo.clear();
      memo.set(s, out);
      return out;
    },
  };
}
