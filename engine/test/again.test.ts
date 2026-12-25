import { describe, expect, it } from 'vitest';
import { compareReports, wordsToFind } from '../src/index';
import type { Finding, Report } from '../src/types';

const finding = (rule: string, more: Partial<Finding> = {}): Finding => ({
  id: rule, rule, area: 'reading', weight: 2, state: 'fixed', by: 'check', title: rule, why: '', count: 1, marks: [], fix: { kind: 'css', note: '' }, ...more,
} as Finding);

const report = (id: string, findings: Finding[], score: number, bytes: number, main: number): Report => ({
  id, createdAt: '2026-12-01T10:00:00.000Z', findings, score: { before: score, after: 95 }, speed: { before: { bytes, main }, after: { bytes, main }, pictures: [] },
} as unknown as Report);

const contrast = (value: number): Finding['measure'] => ({ label: 'Contrast', unit: 'ratio', before: value, after: 5, target: 4.5, better: 'higher' });

describe('the second fitting', () => {
  const then = report('first', [
    finding('contrast', { count: 9, about: ['Our menu', 'Book'], measure: contrast(1.9) }),
    finding('tap-small', { about: ['Order now'] }),
    finding('text-tiny', { about: ['Winter offer ends soon'] }),
    finding('html-has-lang'),
    finding('eye', { id: 'eye-0', by: 'eye', about: ['Learn more'] }),
  ], 30, 4_000_000, 5);
  const now = report('second', [finding('contrast', { count: 2, measure: contrast(2.6) }), finding('hours-far')], 62, 400_000, 1.1);
  const fitting = compareReports(then, now, { 'Our menu': true, Book: false, 'Order now': true, 'Winter offer ends soon': false });
  const state = Object.fromEntries(fitting.pins.map((p) => [p.rule, p.state]));

  it('looks for the words of everything that was measured, and leaves opinions alone', () => {
    expect(wordsToFind(then)).toEqual(['Our menu', 'Book', 'Order now', 'Winter offer ends soon']);
  });

  it('knows which pins are out and which are still in', () => {
    expect(state).toEqual({ contrast: 'in', 'tap-small': 'out', 'text-tiny': 'lost', 'html-has-lang': 'out', 'hours-far': 'new' });
  });

  it('never calls something repaired when its words have left the page', () => {
    expect(state['text-tiny']).toBe('lost');
  });

  it('keeps both numbers', () => {
    const pin = fitting.pins.find((p) => p.rule === 'contrast')!;
    expect(pin.places).toEqual({ then: 9, now: 2 });
    expect(pin.measure).toMatchObject({ then: 1.9, now: 2.6, better: 'higher' });
    expect(fitting.score).toEqual({ then: 30, now: 62 });
    expect(fitting.bytes).toEqual({ then: 4_000_000, now: 400_000 });
  });
});
