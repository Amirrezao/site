import { describe, expect, it } from 'vitest';
import type { Measure } from '@site/engine/types';
import { bytes, count, goal, show, yearsAgo } from '../src/parts/format';

const measure = (more: Partial<Measure>): Measure => ({ label: '', unit: 'px', before: 0, target: 44, better: 'higher', ...more });

describe('numbers', () => {
  it('are written the way people say them', () => {
    expect(bytes(4_819_106)).toBe('4.8 MB');
    expect(bytes(136_702)).toBe('137 KB');
    expect(show(1.34, 'ratio')).toBe('1.3:1');
    expect(show(5.26, 's')).toBe('5.3 s');
    expect(show(33.5, 'px')).toBe('34 px');
    expect(show(3, 'count')).toBe('3');
    expect(show(1.02, 'screens')).toBe('1 screen');
    expect(show(2.4, 'screens')).toBe('2.4 screens');
    expect(count(1, 'thing')).toBe('1 thing');
    expect(count(3, 'thing')).toBe('3 things');
  });

  it('only name a year that somebody knows', () => {
    expect(yearsAgo({ date: '2014-06-12' })).toBe('In 2014');
    expect(yearsAgo(undefined)).toBe('Years ago');
  });

  it('come with a goal', () => {
    expect(goal(measure({}))).toBe('Goal: 44 px or more');
    expect(goal(measure({ unit: 's', target: 2.5, better: 'lower' }))).toBe('Goal: 2.5 s or less');
    expect(goal(measure({ unit: 'count', target: 0, better: 'lower' }))).toBe('Goal: none left');
  });
});
