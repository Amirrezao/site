import { describe, expect, it } from 'vitest';
import { hold, slid } from '../src/weave/travel';

describe('threads on their way to the hand', () => {
  const rows = 40;
  const way = 200;
  /** Pulls rows out from the bottom, and says how many are between the fingers after every step. */
  const pull = (plan: (time: number) => number, seconds: number): number[] => {
    const left: number[] = new Array(rows).fill(1e9);
    const held: number[] = [];
    let out = 0;
    for (let time = 0; time < seconds; time += 1 / 120) {
      const want = Math.min(rows, Math.round(plan(time) * rows));
      for (; out < want; out++) left[rows - 1 - out] = time;
      hold(left, rows - out, rows, time, () => way);
      held.push(left.filter((l) => time >= l && slid(time - l) >= way && slid(time - l) < way + 60).length);
    }
    return held;
  };

  it('keeps some of them there while the hand rests', () => {
    expect(pull((t) => Math.min(0.5, t), 3).at(-1)).toBe(6);
  });

  it('lets none of them go before the next ones have arrived', () => {
    // Half of the page, a rest, and then the other half very fast.
    const held = pull((t) => (t < 1.5 ? Math.min(0.5, t) : 0.5 + (t - 1.5) * 2), 1.9);
    expect(Math.min(...held.slice(60))).toBeGreaterThanOrEqual(5);
  });
});
