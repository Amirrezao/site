import type { Errand, ErrandName, Report } from '@site/engine/types';
import { asset, calm } from '../config';
import { h, say } from './dom';
import { count, show } from './format';
import { wayTape } from './tape';

const ASK: Record<ErrandName, string> = { call: 'Call them', hours: 'See when they are open', address: 'Find the way there' };

/** What somebody has to do, in plain words. */
export function wayInWords({ name, found, screens, taps, byHand }: Errand): string {
  if (found === 'nowhere') return 'The page doesn’t say.';
  const down = screens ? `${show(screens, 'screens')} down` : '';
  if (found === 'elsewhere') return `${down ? `${down}, then ` : ''}${count(taps, 'tap')} to another page.`;
  if (taps) return `${down ? `${down}, then ` : ''}${count(taps, 'tap')}.`;
  if (name === 'call') return down ? `${down}, then the number has to be copied by hand.` : 'In view, but the number has to be copied by hand.';
  return down ? `${down}.` : 'In view from the start.';
}

function row(was: Errand, is: Errand, most: number): HTMLLIElement {
  const better = was.screens > is.screens || (was.byHand && !is.byHand);
  return h('li', { class: 'errand' },
    h('h3', {}, ASK[was.name]),
    was.found === 'here' ? h('p', { class: 'errand-found' }, was.text) : null,
    h('div', { class: 'way was' },
      was.screens ? wayTape(was.screens, most) : h('i', { class: `way-spot${was.found === 'nowhere' ? ' is-missing' : ''}`, 'aria-hidden': 'true' }),
      h('p', {}, h('b', {}, 'As found: '), wayInWords(was))),
    better
      ? h('div', { class: 'way is' }, h('i', { class: 'way-spot', 'aria-hidden': 'true' }), h('p', {}, h('b', {}, 'Repaired: '), wayInWords(is)))
      : was.found === 'nowhere'
        ? h('p', { class: 'errand-yours' }, 'Only the owner can add this.')
        : null);
}

/** The first screen of the repaired page, with the bar that was sewn on. Its links do here what they do on a phone. */
function phone(report: Report): HTMLElement | null {
  const { bar } = report;
  if (!bar) return null;
  const { after } = report.shots.phone;
  const hours = report.errands!.after.find((e) => e.name === 'hours');
  const place = report.errands!.before.find((e) => e.name === 'hours')?.box;
  const image = h('img', { src: asset(after.src), width: after.width, height: after.height, alt: '', loading: 'lazy', decoding: 'async' });
  const spot = h('i', { class: 'thumb-spot', hidden: true });
  const page = h('div', { class: 'thumb-page', role: 'group', tabindex: 0, 'aria-label': 'The repaired page on a phone' }, image, spot);
  const told = h('p', { class: 'thumb-told', 'aria-live': 'polite' }, 'Press one of the links on the bar.');
  const press = (href: string, text: string): void => {
    if (href.startsWith('tel:')) {
      told.textContent = `One tap. On a phone this calls ${report.errands!.before.find((e) => e.name === 'call')?.text ?? text}.`;
    } else if (href.startsWith('#') && place) {
      // The repaired page has other heights, and the two pictures share points to find the same place again.
      const y = levelOf(report, place.y);
      const k = page.clientWidth / after.width;
      page.scrollTo({ top: Math.max(0, y * k - page.clientHeight * 0.4), behavior: calm.matches ? 'auto' : 'smooth' });
      spot.style.cssText = `top:${(y - 6) * k}px;height:${(place.h + 12) * k}px`;
      spot.hidden = false;
      told.textContent = `One tap, and there they are: ${hours?.text ? report.errands!.before.find((e) => e.name === 'hours')!.text : 'the opening hours'}.`;
    } else told.textContent = 'One tap. On a phone this opens the map with the way already drawn.';
    say(told.textContent);
  };
  const links = bar.items.map((item) => {
    const button = h('button', { type: 'button' }, item.text);
    button.addEventListener('click', () => press(item.href, item.text));
    return button;
  });
  return h('div', { class: 'thumb' },
    h('div', { class: 'thumb-phone' }, page,
      h('div', { class: 'thumb-bar', style: `--ground:${bar.ground};--ink:${bar.ink};--round:${bar.round}` }, ...links)),
    told);
}

/** Where a height on the page as it was found is on the repaired one. */
export function levelOf(report: Report, y: number): number {
  const list = report.shots.phone.anchors;
  for (let i = 1; i < list.length; i++) {
    const [b0, a0] = list[i - 1]!;
    const [b1, a1] = list[i]!;
    if (y <= b1) return a0 + ((y - b0) / Math.max(1, b1 - b0)) * (a1 - a0);
  }
  return y;
}

export function errandsPart(report: Report): HTMLElement | null {
  const { errands } = report;
  if (!errands?.before.length) return null;
  const { before, after } = errands;
  const most = Math.max(1, ...before.map((e) => e.screens)) * 1.02;
  const far = Math.max(...before.map((e) => e.screens));
  const missing = before.filter((e) => e.found === 'nowhere').length;
  const lead = far > 0.5
    ? 'People come with one of these in mind. The tape shows how far they have to scroll for it on a phone.'
    : missing ? 'People come with one of these in mind. What is here is easy to find, but not everything is here.'
      : 'People come with one of these in mind, and none of them has to go looking for it.';
  return h('section', { class: 'errands', id: 'part-errands', 'aria-labelledby': 'errands-title' },
    h('div', { class: 'wrap' },
      h('div', { class: 'section-head' }, h('h2', { id: 'errands-title' }, 'Three errands'), h('p', {}, lead)),
      h('div', { class: 'errands-grid' },
        h('ul', { class: 'errand-list' }, ...before.map((was) => row(was, after.find((e) => e.name === was.name) ?? was, most))),
        phone(report))));
}
