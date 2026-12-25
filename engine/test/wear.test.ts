import { describe, expect, it } from 'vitest';
import type { Change, Health } from '../src/probe/contract';
import { wear, type Ask } from '../src/wear';

const calm: Health = { sideways: 0, clipped: 1, collisions: 0, text: 100, rows: 8 };
const repair = (rule: string): Change => ({ kind: 'css', rule, selector: `.${rule}`, decls: { color: '#111' }, paths: [] });
const all = ['a', 'b', 'c', 'd'].map(repair);

/** A page that answers like a real one: some repairs hurt it, and its pictures take turns by themselves. */
function pageWith(harmful: string[], turns: Partial<Health>[] = [{}]): { ask: Ask; looks: () => number } {
  let on: Change[] = [];
  let looks = 0;
  const ask = (async (name: string, changes: Change[]) => {
    if (name === 'apply') {
      on = changes;
      return '';
    }
    const health = { ...calm, ...turns[Math.floor(looks++ / 4) % turns.length] };
    return on.some((c) => harmful.includes(c.rule)) ? { ...health, collisions: health.collisions + 3 } : health;
  }) as Ask;
  return { ask, looks: () => looks };
}

describe('putting the repairs on', () => {
  it('looks once when nothing breaks', async () => {
    const page = pageWith([]);
    const { kept, dropped } = await wear(page.ask, all, {}, calm);
    expect(kept).toEqual(all);
    expect(dropped.size).toBe(0);
    expect(page.looks()).toBe(1);
  });

  it('takes back the one that breaks something, and keeps the others', async () => {
    const { kept, dropped } = await wear(pageWith(['c']).ask, all, {}, calm);
    expect(kept.map((c) => c.rule)).toEqual(['a', 'b', 'd']);
    expect([...dropped]).toEqual(['c']);
  });

  it('blames no repair for a page that moves by itself', async () => {
    const page = pageWith([], [{ text: 60, clipped: 4 }, { collisions: 2 }, {}, { rows: 5 }]);
    const { kept, dropped, base } = await wear(page.ask, all, {}, calm);
    expect(kept).toEqual(all);
    expect(dropped.size).toBe(0);
    expect(base).toMatchObject({ text: 60, clipped: 4 });
  });

  it('still finds the harmful one on a page that moves', async () => {
    const { kept } = await wear(pageWith(['b'], [{ text: 60 }, { clipped: 3 }]).ask, all, {}, calm);
    expect(kept.map((c) => c.rule)).toEqual(['a', 'c', 'd']);
  });
});
