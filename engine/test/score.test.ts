import { describe, expect, it } from 'vitest';
import { scoreOf } from '../src/assemble';
import type { Finding } from '../src/types';

const finding = (weight: 1 | 2 | 3, state: Finding['state'] = 'fixed', by: Finding['by'] = 'check'): Finding =>
  ({ id: 'x', rule: 'x', area: 'reading', weight, title: '', why: '', count: 1, marks: [], fix: { kind: 'css', note: '' }, state, by }) as Finding;

describe('the score', () => {
  it('is 100 when nothing was found', () => expect(scoreOf([])).toMatchObject({ before: 100, after: 100 }));

  it('goes back up only for what was repaired', () => {
    expect(scoreOf([finding(3), finding(3)]).after).toBe(100);
    expect(scoreOf([finding(3), finding(3, 'advice')]).after).toBe(scoreOf([finding(3)]).before);
    const part = scoreOf([finding(3, 'better')]);
    expect(part.after).toBeGreaterThan(part.before);
    expect(part.after).toBeLessThan(100);
  });

  it('is never moved by the opinion of the model', () => {
    const measured = [finding(3), finding(2, 'advice')];
    const withOpinion = scoreOf([...measured, finding(3, 'advice', 'eye'), finding(3, 'fixed', 'eye')]);
    expect(withOpinion).toEqual(scoreOf(measured));
  });

  it('stays above zero, however long the list is', () => {
    const { before } = scoreOf(Array.from({ length: 25 }, () => finding(3, 'advice')));
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(15);
  });
});
