import type { Measure, Unit } from './types';

const trim = (value: number, digits: number): string => String(Number(value.toFixed(digits)));

export function bytes(value: number): string {
  return value >= 950_000 ? `${trim(value / 1_000_000, 1)} MB` : `${Math.round(value / 1000)} KB`;
}

/** Writes a measured value the way a person would say it. */
export function show(value: number, unit: Unit): string {
  switch (unit) {
    case 'ratio':
      return `${trim(value, 1)}:1`;
    case 'times':
      return `${trim(value, 2)}×`;
    case 'px':
      return `${Math.round(value)} px`;
    case 's':
      return `${value.toFixed(1)} s`;
    case 'bytes':
      return bytes(value);
    case 'shift':
      return trim(value, 2);
    case 'percent':
      return `${Math.round(value)}%`;
    case 'screens':
      return `${trim(value, 1)} ${trim(value, 1) === '1' ? 'screen' : 'screens'}`;
    default:
      return String(Math.round(value));
  }
}

export function goal(m: Measure): string {
  if (m.unit === 'bytes') return '';
  if (m.unit === 'screens') return 'Goal: on the first screen';
  if (m.unit === 'count' || m.target === 0) return 'Goal: none left';
  if (m.unit === 'number') return `Goal: ${m.target} or fewer`;
  return `Goal: ${show(m.target, m.unit)} or ${m.better === 'higher' ? 'more' : 'less'}`;
}
