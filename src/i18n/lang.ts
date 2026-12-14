/** Display language (English / Bahasa Indonesia), stored per browser and shared by every app and tab. */
import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'id';
export const LANGS: { key: Lang; label: string; name: string }[] = [
  { key: 'en', label: 'EN', name: 'English' },
  { key: 'id', label: 'ID', name: 'Bahasa Indonesia' },
];
export const LANG_KEY = 'mo.lang';

export function storedLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'id' ? 'id' : 'en';
  } catch {
    return 'en';
  }
}

let current: Lang = 'en';
let pinned: Lang | null = null;
const listeners = new Set<() => void>();

/** The language that dates, durations and unit words are formatted in right now. */
export const getLang = (): Lang => pinned ?? current;

/** Runs a synchronous function with formatting pinned to one language. Records written to the database and
 * generated documents use English, so they read the same whichever language the person who created them used. */
export function withLang<T>(lang: Lang, fn: () => T): T {
  const prev = pinned;
  pinned = lang;
  try {
    return fn();
  } finally {
    pinned = prev;
  }
}

export function subscribeLang(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The selected display language; components re-render when it changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, () => current, () => current);
}

/** Switches the language for formatters and subscribers. Called by the i18n runtime once the dictionary is loaded. */
export function applyLang(lang: Lang) {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((f) => f());
}

export function persistLang(lang: Lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* storage unavailable: the choice lasts for this tab only */
  }
}
