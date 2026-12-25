import type { Report, StretchResult, TearKind } from '@site/engine/types';
import { Compare } from './compare';
import { copyButton, h } from './dom';
import { rangeTape } from './tape';

const TORN: Record<TearKind, string> = {
  cut: 'The words no longer fit into their box, and the box cuts them off.',
  spill: 'The words no longer fit into their box, and hang out of it.',
  out: 'The words run out of the screen, and the whole page starts to slide.',
  over: 'The words have run into each other.',
};

const META = '<meta name="text-scale" content="scale">';

/** The spot where it tore, before and after, under exactly the same pull. */
function tear(report: Report): HTMLElement | null {
  const torn = report.stretch?.torn;
  if (!torn) return null;
  const { before, after, boxes, pull, kind } = torn;
  const compare = new Compare({ split: 50, label: 'The spot that tore' });
  compare.load({ before, after, anchors: [[0, 0], [before.height, after.height]] });
  compare.markTears(boxes);
  return h('figure', { class: 'tear-view' }, compare.el,
    h('figcaption', {}, h('b', {}, pull.words ? `Every word ${pull.words}% longer. ` : `All letters at ${pull.size}%. `), TORN[kind], ' On the right, the same pull after the repairs.'));
}

const held = (value: number, from: number): string => (value <= from ? 'nothing' : `${value}%`);

function scale(title: string, text: string, before: number, after: number, from: number, to: number): HTMLElement {
  return h('div', { class: 'scale' }, h('h3', {}, title),
    h('p', {}, text),
    rangeTape(before, after, { from, to, unit: '%', words: title }),
    h('p', { class: 'scale-values' }, before === after
      ? h('b', { class: 'is' }, `${after}% from the start`)
      : [h('span', { class: 'was' }, `${before}%`), ' as found, ', h('b', { class: 'is' }, `${after}%`), ' repaired'].reduce<HTMLElement>((el, part) => (el.append(part), el), h('span', {}))));
}

function facts(before: StretchResult, after: StretchResult): HTMLElement {
  const line = (ask: string, answer: string, ...more: (Node | string)[]): HTMLElement => h('div', {}, h('dt', {}, ask), h('dd', {}, answer, ...more));
  const ready = after.follow >= 80 && after.size.holds >= 200;
  return h('dl', { class: 'pull-facts' },
    line('Turned round for languages that read from right to left',
      before.turned === 0 ? 'Nothing tears.' : after.turned === 0 ? `${before.turned === 1 ? 'One place tore' : `${before.turned} places tore`}. With the repairs, nothing does.` : `${after.turned === 1 ? 'One place tears' : `${after.turned} places tear`}.`),
    line('Words that grow when somebody chooses larger text in the browser',
      before.follow >= 80 ? `${before.follow}% of them.` : before.follow === 0 ? 'None of them. All sizes are nailed down in pixels.' : `Only ${before.follow}% of them. The rest is nailed down in pixels.`),
    before.opted
      ? line('Told phones that the text may grow', 'Yes.')
      : ready
        ? line('Told phones that the text may grow', 'Not yet, and this page could take it. ', h('code', {}, META), copyButton('Copy the line', () => META))
        : line('Told phones that the text may grow', 'No, and it should wait until sizes are set in rem and larger letters hold.'));
}

/** How far the page stretches before something tears. */
export function pullPart(report: Report): HTMLElement | null {
  const { stretch } = report;
  if (!stretch) return null;
  const { before, after } = stretch;
  const view = tear(report);
  const worst = before.words.holds < 30 || before.size.holds < 200;
  return h('section', { class: 'pulls wrap', id: 'part-stretch', 'aria-labelledby': 'stretch-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'stretch-title' }, 'How far it stretches'),
      h('p', {}, worst
        ? 'Names get long, other languages need more room, and many people set larger letters. So the page was pulled, step by step, until something tore.'
        : 'Names get long, other languages need more room, and many people set larger letters. This page was pulled step by step, and it gave way every time.')),
    h('div', { class: `pull-grid${view ? '' : ' is-whole'}` }, view,
      h('div', { class: 'pull-side' },
        scale('Longer words', `In another language, most texts get about a third longer. As found, this page could take ${held(before.words.holds, 0)}.`, before.words.holds, after.words.holds, 0, 100),
        scale('Larger letters', 'Twice the size is what the rules for accessible pages ask for.', before.size.holds, after.size.holds, 100, 200),
        facts(before, after))));
}
