import type { CompanyRole, Report } from '@site/engine/types';
import { h, say } from './dom';
import { bytes, count, numberWord, show } from './format';

const ROLE: Record<CompanyRole, string> = {
  ads: 'adverts', counting: 'statistics', social: 'a social network', video: 'videos', chat: 'a chat window', letters: 'typefaces', map: 'a map',
  consent: 'the question about cookies', tags: 'a box that brings more scripts', code: 'ready-made code', other: 'something else',
};

const list = (words: string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** Lint: everybody who clings to the page. Whoever wants to know what it costs can roll it off. */
export function companyPart(report: Report): HTMLElement | null {
  const { company } = report;
  if (!company?.list.length) return null;
  const guests = company.list;
  const theirs = guests.reduce((sum, g) => sum + g.bytes, 0);
  const all = company.own.bytes + theirs;
  const shown = guests.slice(0, 9);
  const { alone } = company;

  const weight = h('b', {}, bytes(all));
  const left = h('span', {}, count(guests.length, 'other company', 'other companies'));
  // Each piece lies somewhere between the start and the end of the roll, and the heavy ones are larger.
  const most = Math.max(...shown.map((g) => g.bytes));
  const pieces = shown.map((g, i) => {
    const x = 20 + ((i + 0.5) / shown.length) * 74;
    return { x, bytes: g.bytes, el: h('span', { class: 'fluff', style: `--x:${x}%;--y:${[30, 66, 48, 24, 72][i % 5]}%;--turn:${(i * 67) % 360}deg;--size:${(0.62 + 0.55 * Math.sqrt(g.bytes / most)).toFixed(2)};--lint:url(${new URL(`./table/lint${i % 6}.webp`, document.baseURI).href})` }, h('b', {}, g.name)) };
  });
  const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: 0, 'aria-label': 'Roll the lint off' });
  const wool = h('div', { class: 'wool' }, ...pieces.map((p) => p.el), h('span', { class: 'roller', 'aria-hidden': 'true' }), range);
  let gone = 0;
  const roll = (): void => {
    const at = 4 + Number(range.value) * 0.94;
    wool.style.setProperty('--at', `${at}%`);
    wool.style.setProperty('--roll', String(Number(range.value)));
    for (const p of pieces) p.el.classList.toggle('is-off', p.x < at);
    const off = pieces.filter((p) => p.x < at);
    const last = off.length === pieces.length;
    weight.textContent = bytes(last ? company.own.bytes : all - off.reduce((sum, p) => sum + p.bytes, 0));
    const more = last ? 0 : guests.length - off.length;
    left.textContent = more ? count(more, 'other company', 'other companies') : 'nobody else';
    if (off.length !== gone) say(`${left.textContent}, ${weight.textContent}`);
    gone = off.length;
  };
  range.addEventListener('input', roll);
  roll();

  const hold = guests.filter((g) => g.holds).map((g) => g.name);
  return h('section', { class: 'company', id: 'part-company', 'aria-labelledby': 'company-title' },
    h('div', { class: 'wrap' },
      h('div', { class: 'section-head' },
        h('h2', { id: 'company-title' }, 'Who clings to it'),
        h('p', {}, `${guests.length === 1 ? 'One other company was' : `${numberWord(guests.length)} other companies were`} asked for something before anybody had pressed a thing${company.asks ? ', and before the question about cookies was answered' : ''}. ${guests.length === 1 ? 'It' : 'Each of them'} gets to see the visitor’s internet address.`)),
      wool,
      h('p', { class: 'wool-sum' }, 'With ', left, ' the page weighs ', weight, '. ', h('span', { class: 'wool-hint' }, 'Pull the roller across.')),
      h('div', { class: 'scroll' }, h('table', { class: 'chart guests' },
        h('caption', { class: 'hidden' }, 'Other companies on this page'),
        h('thead', {}, h('tr', {}, ...['Company', 'Brings', 'Weight', 'Files'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, ...guests.map((g) => h('tr', {},
          h('th', { scope: 'row' }, g.name, g.holds || g.cookies ? h('span', { class: 'chart-more' }, [g.holds ? 'The page shows nothing until it has answered' : '', g.cookies ? `Leaves ${count(g.cookies, 'cookie')}` : ''].filter(Boolean).join('. ')) : null),
          h('td', {}, list(g.roles.map((r) => ROLE[r]))),
          h('td', {}, bytes(g.bytes)),
          h('td', {}, g.requests)))))),
      h('p', { class: 'company-end' },
        alone && alone.together - alone.main > 0.1
          ? `With ${guests.length === 1 ? 'it' : guests.length === 2 ? 'both of them' : 'all of them'} kept outside, the first screen was ready after ${show(alone.main, 's')} instead of ${show(alone.together, 's')}. `
          : '',
        hold.length ? `If ${list(hold)} ${hold.length === 1 ? 'is' : 'are'} slow, the page is slow. ` : '',
        'Some of them may be worth it. Only the owner can know that, so this has no part in the score.')));
}
