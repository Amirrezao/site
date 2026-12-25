import type { Report, VisitorMetric, VisitorsView } from '@site/engine/types';
import { server } from '../config';
import { h } from './dom';
import { day } from './format';

const percent = (share: number): string => `${Math.round(share * 100)}%`;

function metric(name: string, value: string, { good, fair, poor }: VisitorMetric): HTMLElement {
  return h('li', {},
    h('h4', {}, name, h('b', {}, value)),
    h('div', { class: 'spread', role: 'img', 'aria-label': `${percent(good)} of the visits were good, ${percent(fair)} fair, ${percent(poor)} poor` },
      ...([['good', good], ['fair', fair], ['poor', poor]] as const).filter(([, share]) => share > 0.004).map(([kind, share]) => h('i', { class: kind, style: `flex-grow:${share}` }))),
    h('p', {}, `Good for ${percent(good)} of the visits`));
}

function filled(found: VisitorsView): HTMLElement[] {
  const { main, answer, shift, lab } = found;
  const out: HTMLElement[] = [];
  if (found.state === 'found') {
    out.push(h('ul', { class: 'spreads' },
      ...(main ? [metric('First screen', `${main.value.toFixed(1)} s`, main)] : []),
      ...(answer ? [metric('Answer to a tap', `${Math.round(answer.value)} ms`, answer)] : []),
      ...(shift ? [metric('Jumpiness', String(Math.round(shift.value * 100) / 100), shift)] : [])));
    out.push(h('p', { class: 'visitors-note' }, `Three out of four visits were at least this good. These are phones with Chrome${found.scope === 'website' ? ', on all pages of this website together, because this page alone has too few visits' : ''}${found.to ? `, in the four weeks up to ${day(found.to)}` : ''}.`));
  } else out.push(h('p', { class: 'visitors-none' }, 'Too few people with Chrome visit this page, so there are no numbers from real visits. The test above is what there is.'));
  if (lab && (lab.speed !== null || lab.main !== null)) {
    out.push(h('p', { class: 'visitors-note' }, h('b', {}, 'A second opinion. '),
      `Google’s own test${lab.speed === null ? '' : ` gives the page as it was found ${lab.speed} out of 100 for speed`}${lab.access === null ? '' : ` and ${lab.access} for access`}${lab.main === null ? '' : `, with the first screen after ${lab.main.toFixed(1)} seconds on a slow phone`}.`));
  }
  return out;
}

/** What real people get. It comes from Google, after the report, so the report never has to wait for it. */
export function visitorsPart(report: Report): HTMLElement | null {
  const box = h('div', { class: 'visitors' }, h('h3', {}, 'What real visitors get'));
  if (report.sample) {
    box.classList.add('is-empty');
    box.append(h('p', {}, 'Nobody has ever visited this shop, because it is made up. On a real report, this is the place for the numbers Chrome collects from real visits, and for a second opinion from Google’s own test.'));
    return box;
  }
  if (!server) return null;
  const waiting = h('p', { class: 'visitors-wait' }, 'Asking Google. This can take half a minute.');
  box.append(waiting);
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    void fetch(`${server}/reviews/${encodeURIComponent(report.id)}/visitors`)
      .then(async (answer) => (answer.ok ? ((await answer.json()) as VisitorsView) : null))
      .catch(() => null)
      .then((found) => {
        if (!found || found.state === 'off') box.remove();
        else waiting.replaceWith(...filled(found));
      });
  }, { rootMargin: '300px' });
  seen.observe(box);
  return box;
}
