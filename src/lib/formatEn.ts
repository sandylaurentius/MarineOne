/** English-pinned formatters for generated documents (PDFs stay in English whatever the display language). */
import { withLang } from '@/i18n/lang';
import * as f from './format';

const en =
  <A extends unknown[], R>(fn: (...args: A) => R) =>
  (...args: A): R =>
    withLang('en', () => fn(...args));

export const fmtDate = en(f.fmtDate);
export const fmtDateTime = en(f.fmtDateTime);
export const fmtIDR = en(f.fmtIDR);
export const fmtNum = en(f.fmtNum);
