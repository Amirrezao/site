import type { EarlierView, Report } from '@site/engine/types';
import { asset, server } from '../config';
import { atWork, h } from './dom';
import { bytes, day, show } from './format';
import { askEarlier } from './live';

const times = (n: number): string => (n >= 10 ? String(Math.round(n / 5) * 5) : String(Math.round(n)));

/** The one thing that changed most, said in a sentence. */
function story(then: EarlierView, weight: number, phoneNow: number): string {
  const phoneThen = then.errands.find((e) => e.name === 'call');
  const heavy = weight / Math.max(1, then.bytes);
  const parts: string[] = [];
  if (heavy >= 3) parts.push(`Today’s page is ${times(heavy)} times as heavy.`);
  else if (heavy <= 0.5) parts.push(`Today’s page weighs only a part of it.`);
  if (phoneThen?.found === 'here' && phoneThen.screens === 0 && phoneNow > 0.5) parts.push('Back then the phone number was the first thing people saw.');
  if (then.smallest < 9) parts.push('But on a phone nobody could have read it.');
  return parts.join(' ');
}

/** Looks for an old copy when somebody wants to see one. It keeps the browser busy for a while, so nobody gets it unasked. */
function offer(report: Report): HTMLElement | null {
  if (report.sample || !server || !report.glance) return null;
  const told = h('p', { role: 'status' });
  const button = h('button', { type: 'button', class: 'button quiet' }, 'Look into the archive');
  const section = h('section', { class: 'earlier wrap', id: 'part-earlier', 'aria-labelledby': 'earlier-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'earlier-title' }, 'Ten years ago'),
      h('p', {}, 'The Internet Archive keeps old copies of most websites. The agent can measure one of yours, so you see what has become better and what got lost. It counts as one of your reviews for today.')),
    h('div', { class: 'row' }, button), told);
  button.addEventListener('click', () => {
    atWork(button, true);
    told.textContent = 'Looking for an old copy.';
    void askEarlier(report.id, (seconds) => (told.textContent = `The browser is on its way to the archive. ${seconds > 20 ? 'Old copies load slowly, so this can take a minute or two.' : ''}`))
      .then((view) => {
        const part = view && earlierPart({ ...report, earlier: view });
        if (!part) told.textContent = 'The archive has no copy of this page that is old enough. This one doesn’t count.';
        else {
          section.replaceWith(part);
          const title = part.querySelector('h2')!;
          title.tabIndex = -1;
          title.focus({ preventScroll: true });
        }
      })
      .catch((error: Error) => {
        told.textContent = error.message;
        atWork(button, false);
      });
  });
  return section;
}

/** The same address in another year, as an archive kept it. */
export function earlierPart(report: Report): HTMLElement | null {
  const { earlier: then, glance } = report;
  if (!then || !glance) return offer(report);
  const year = then.date.slice(0, 4);
  const to = (list: { name: string; screens: number; found: string }[] | undefined): string => {
    const call = list?.find((e) => e.name === 'call');
    return call?.found === 'here' ? (call.screens ? show(call.screens, 'screens') : 'on the first screen') : 'not on the page';
  };
  const callNow = report.errands?.before.find((e) => e.name === 'call')?.screens ?? 0;
  const rows: [string, string, string][] = [
    ['Weight of the page', bytes(then.bytes), bytes(report.speed.before.bytes)],
    ['Smallest text, as people see it', `${then.smallest} px`, `${glance.smallest} px`],
    ['Weakest contrast', show(then.contrast, 'ratio'), show(glance.contrast, 'ratio')],
    ['Phone number', to(then.errands), to(report.errands?.before)],
    ['Pictures', String(then.pictures), String(glance.pictures)],
    ['Words', String(then.words), String(glance.words)],
  ];
  const { before } = report.shots.phone;
  const picture = (words: string, src: string, width: number, height: number): HTMLElement =>
    h('figure', {}, h('div', { class: 'earlier-page' }, h('img', { src: asset(src), width, height, alt: '', loading: 'lazy', decoding: 'async' })), h('figcaption', {}, words));
  return h('section', { class: 'earlier wrap', id: 'part-earlier', 'aria-labelledby': 'earlier-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'earlier-title' }, `The same address in ${year}`),
      h('p', {}, story(then, report.speed.before.bytes, callNow))),
    h('div', { class: 'earlier-grid' },
      picture(`${year}, on a phone`, then.shot.src, then.shot.width, then.shot.height),
      picture('Today, as it was found', before.src, before.width, before.height),
      h('div', { class: 'earlier-numbers' },
        h('div', { class: 'scroll' }, h('table', { class: 'chart' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Measured'), h('th', { scope: 'col' }, year), h('th', { scope: 'col' }, 'Today'))),
          h('tbody', {}, ...rows.map(([name, a, b]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, a), h('td', {}, b)))))),
        h('p', { class: 'earlier-source' }, report.sample
          ? 'The old page is made up as well. On a real report it comes from an archive of the web.'
          : 'The copy was made on ', report.sample ? null : day(then.date), report.sample ? null : ' and is kept by the ', report.sample || !then.source ? null : h('a', { href: then.source, rel: 'noopener' }, 'Internet Archive'), report.sample ? null : '. It is measured and never repaired, and loading times are left out, because an archive has a pace of its own.'))));
}
