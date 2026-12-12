import { useEffect, useState } from 'react';
import { useStore } from '@/store/db';
import type { ServerDB } from '@/data/types';
import { nowMs } from '@/lib/clock';

/** Subscribe to the shared database (re-renders on every commit). */
export function useDb(): ServerDB {
  const db = useStore((s) => s.db);
  if (!db) throw new Error('Database not ready');
  return db;
}

/** Demo-clock "now" that ticks (for SLA countdowns, relative times). */
export function useNow(intervalMs = 15_000): number {
  const [t, setT] = useState(() => nowMs());
  useEffect(() => {
    const id = window.setInterval(() => setT(nowMs()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return t;
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(q).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(q);
    const fn = () => setM(mq.matches);
    fn();
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [q]);
  return m;
}

export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (nv: T) => {
    setV(nv);
    try {
      localStorage.setItem(key, JSON.stringify(nv));
    } catch {
      /* ignore */
    }
  };
  return [v, set];
}
