import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Report } from '@site/engine/types';
import { threePoints } from '../src/parts/callcard';

const sample = (id: string): Report => JSON.parse(readFileSync(new URL(`../public/samples/${id}/report.json`, import.meta.url), 'utf8')) as Report;

describe('the card for a phone call', () => {
  it.each(['lupo', 'fern', 'northside'])('has three points about %s that anybody understands', (id) => {
    const points = threePoints(sample(id));
    expect(points).toHaveLength(3);
    expect(new Set(points.map((p) => p.say)).size).toBe(3);
    for (const { say, ask } of points) {
      expect(ask.endsWith('?')).toBe(true);
      expect(say).not.toMatch(/undefined|NaN|\bpx\b|\bratio\b|WCAG|CSS|HTML/);
    }
  });

  it('never makes the same point twice', () => {
    const lupo = sample('lupo');
    const rules = ['slow-main', 'heavy-pictures', 'contrast', 'contrast-photo', 'text-tiny'];
    const points = threePoints({ ...lupo, findings: lupo.findings.filter((f) => rules.includes(f.rule)) });
    expect(points).toHaveLength(2);
  });
});
