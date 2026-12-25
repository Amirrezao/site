import { describe, expect, it } from 'vitest';
import { contrast, over, pushApart, type Rgba } from '../src/probe/color';

const white: Rgba = [255, 255, 255, 1];
const black: Rgba = [0, 0, 0, 1];

describe('colours', () => {
  it('are compared the way WCAG does it', () => {
    expect(contrast(black, white)).toBeCloseTo(21, 1);
    expect(contrast(white, white)).toBeCloseTo(1, 5);
    expect(contrast([118, 118, 118, 1], white)).toBeCloseTo(4.54, 2);
    expect(contrast(over([0, 0, 0, 0.5], white), white)).toBeCloseTo(3.98, 1);
  });

  it.each([
    ['pale gold on white', [214, 190, 140, 1], white],
    ['grey on dark', [90, 96, 102, 1], [23, 25, 27, 1]],
    ['pink on cream', [236, 180, 190, 1], [255, 250, 245, 1]],
  ] as [string, Rgba, Rgba][])('are moved until the words can be read: %s', (_, color, ground) => {
    const next = pushApart(color, ground, 4.5)!;
    expect(contrast(next, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(next, ground)).toBeLessThan(6);
  });
});
