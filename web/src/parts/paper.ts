import { asset } from '../config';
import { h } from './dom';

/** Both versions next to each other. Only paper shows them, because nobody can move a slider there. */
export function paper(before: string, after: string, pins: Node[] = [], ...more: (Node | null)[]): HTMLElement {
  const figure = (words: string, src: string, ...on: Node[]): HTMLElement =>
    h('figure', {}, h('figcaption', {}, words), h('div', { class: 'on-paper-page' }, h('img', { src: asset(src), alt: '' }), ...on));
  return h('div', { class: 'on-paper', 'aria-hidden': 'true' }, figure('As it was found', before, ...pins), figure('Repaired', after), ...more);
}
