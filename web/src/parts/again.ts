import type { FittingPin, FittingView, PinState, Report, Unit } from '@site/engine/types';
import { h, thread } from './dom';
import { bytes, count, show } from './format';

const STATES: Record<PinState, { one: string; more: string; text: string }> = {
  out: { one: 'pin is out', more: 'pins are out', text: 'Repaired on the real page.' },
  in: { one: 'is still in', more: 'are still in', text: 'Found again, in the same place.' },
  new: { one: 'is new', more: 'are new', text: 'Was not there the first time.' },
  lost: { one: 'can’t be found any more', more: 'can’t be found any more', text: 'The words it was about have left the page, so nobody can say if it was repaired.' },
};

/** There is no label in this list, so the unit has to say what was counted. */
const say = (value: number, unit: Unit): string => (unit === 'chars' ? `${show(value, unit)} characters` : show(value, unit));

function values({ state, measure, places }: FittingPin): HTMLElement {
  if (measure && measure.unit !== 'count') {
    const { then, now, unit } = measure;
    if (then !== undefined && now !== undefined && then !== now) {
      // Blue thread is for repairs only. What has become worse is written down in red.
      return (now > then) === (measure.better === 'higher')
        ? h('span', { class: 'pair' }, h('span', { class: 'was' }, say(then, unit)), thread(), h('b', { class: 'is' }, say(now, unit)))
        : h('span', { class: 'pair' }, h('span', {}, `${say(then, unit)} then, `), h('b', { class: 'was' }, `${say(now, unit)} now`));
    }
    if (state !== 'out' && now !== undefined && places.then <= places.now) return h('span', { class: 'pair' }, h('span', { class: 'was' }, say(now, unit)));
  }
  if (state === 'in' && places.now < places.then) return h('span', {}, `${count(places.then, 'place')} then, ${places.now} now`);
  return h('span', {}, '');
}

/** The second fitting: what became of every pin from the first report. */
export function againPart(report: Report, first: string): HTMLElement | null {
  const { fitting } = report;
  if (!fitting) return null;
  const order: PinState[] = ['out', 'in', 'new', 'lost'];
  const groups = order.map((state) => ({ state, pins: fitting.pins.filter((p) => p.state === state) })).filter((g) => g.pins.length);
  return h('section', { class: 'again wrap', 'aria-labelledby': 'again-title' },
    h('div', { class: 'again-in' },
      h('div', { class: 'again-head' },
        h('h2', { id: 'again-title' }, 'The second fitting'),
        h('p', {}, story(fitting, report)),
        h('p', {}, h('a', { href: first }, 'Open the first report'))),
      h('ul', { class: 'cushion' }, ...groups.map(({ state, pins }) => h('li', { class: `cushion-${state}` },
        h('span', { class: 'cushion-pins', 'aria-hidden': 'true' }, ...pins.slice(0, 24).map(() => h('i', {}))),
        h('p', {}, h('b', {}, pins.length), ` ${pins.length === 1 ? STATES[state].one : STATES[state].more}`)))),
      h('details', { class: 'again-list' }, h('summary', {}, 'Every pin, one by one'),
        ...groups.map(({ state, pins }) => h('div', {}, h('h3', {}, { out: 'Out', in: 'Still in', new: 'New', lost: 'Not found any more' }[state]), h('p', {}, STATES[state].text),
          h('ul', {}, ...pins.map((p) => h('li', {}, h('span', {}, p.title), values(p)))))))));
}

function story({ score, bytes: weight, main }: FittingView, report: Report): string {
  const parts = [`The same page, measured again after ${report.sample ? 'the owner had worked on it' : 'some time'}.`];
  if (score.now !== score.then) parts.push(`As found, it scored ${score.then} then and ${score.now} now.`);
  if (Math.abs(weight.then - weight.now) > 80_000) parts.push(`It weighs ${bytes(weight.now)} instead of ${bytes(weight.then)}.`);
  if (Math.abs(main.then - main.now) > 0.3) parts.push(`The first screen takes ${main.now.toFixed(1)} seconds instead of ${main.then.toFixed(1)}.`);
  return parts.join(' ');
}
