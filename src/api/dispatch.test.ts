import { describe, expect, it } from 'vitest';
import { generateSeed } from '@/data/seed';
import { dispatchOptions, type SurveyorOption } from './jobs';

/** The order the Dispatch screen states: eligible → no warnings → fewest active jobs → nearest. */
const sortKey = (o: SurveyorOption) => [o.eligible ? 0 : 1, o.warnings.length ? 1 : 0, o.workload, o.distanceKm ?? Infinity];

function compareKeys(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

describe('dispatch candidates', () => {
  const db = generateSeed('presubmitted');
  const open = Object.values(db.jobs).filter((j) => ['new', 'confirmed', 'assigned'].includes(j.status));

  it('are listed in the stated order, with no weighted score', () => {
    expect(open.length).toBeGreaterThan(0);
    for (const job of open) {
      const opts = dispatchOptions(db, job.id);
      for (let i = 1; i < opts.length; i++) {
        expect(compareKeys(sortKey(opts[i - 1]), sortKey(opts[i])), `${job.id}: ${opts[i - 1].user.name} before ${opts[i].user.name}`).toBeLessThanOrEqual(0);
      }
      expect(opts.every((o) => !('score' in o))).toBe(true);
    }
  });

  it('put Budi Santoso first for the featured container survey', () => {
    const first = dispatchOptions(db, 'MO-2027-000128')[0];
    expect(first.user.id).toBe('u-sv-budi');
    expect(first.eligible).toBe(true);
    expect(first.warnings).toEqual([]);
  });

  it('report the real distance for far-away surveyors', () => {
    const far = dispatchOptions(db, 'MO-2027-000122').find((o) => o.user.id === 'u-sv-andi');
    expect(far?.distanceKm).toBeGreaterThan(900);
    expect(far?.warnings.some((w) => w.includes(`${Math.round(far.distanceKm!)} km`))).toBe(true);
  });
});
