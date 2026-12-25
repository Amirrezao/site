import type { Unit } from '@site/engine/types';
import { show } from '@site/engine/units';
import { h, thread } from './dom';

export { bytes, goal, show } from '@site/engine/units';

export const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
/** A number at the start of a sentence. */
export const numberWord = (n: number): string => WORDS[n] ?? String(n);

/** What the page of another year is called on the bar. Until somebody has asked the archive, nobody knows the year. */
export const yearsAgo = (earlier: { date: string } | undefined): string => (earlier ? `In ${earlier.date.slice(0, 4)}` : 'Years ago');

/** 1 thing, 3 things. */
export const count = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;

/** The old value, a piece of thread, the new value. */
export const pair = (before: number, after: number, unit: Unit): Node[] => [
  h('span', { class: 'was' }, show(before, unit)),
  thread(),
  h('span', { class: 'hidden' }, ' to '),
  h('b', { class: 'is' }, show(after, unit)),
];
