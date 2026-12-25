import type { Report, Unit } from '@site/engine/types';
import samples from './generated/samples.json';
import { calm, server, site } from './config';
import { listenForOffer, sharedLink, waysAlong } from './parts/along';
import { ask } from './parts/ask';
import { $, atWork, h, say } from './parts/dom';
import { Fitting } from './parts/fitting';
import { pair } from './parts/format';
import { follow, getReport, ownerKey, reason } from './parts/live';
import { ruler, scoreTape } from './parts/tape';
import { offerTools } from './parts/tools';
import { openTable } from './table/play';
import { openTicket } from './table/ticket';

/** The report is only fetched when somebody opens one. */
const reportPage = (): Promise<typeof import('./views/report')> => import('./views/report');

const home = $('#home');
const view = $('#view');
const startTitle = document.title;
let leave: (() => void) | null = null;

const reports = new Map<string, Promise<Report>>();
function sampleReport(id: string): Promise<Report> {
  let report = reports.get(id);
  if (!report) {
    report = fetch(`./samples/${id}/report.json`).then((r) => r.json() as Promise<Report>);
    reports.set(id, report);
  }
  return report;
}

// ---- the start page ----

function hero(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-ruler]')) ruler(el);
  $('#ask').append(ask((id) => {
    play(id);
    $('#watch').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
  }));
  const table = openTable(openTicket);
  offerTools(table, sampleReport);
}

const fitting = new Fitting();
let playing = '';

function play(id: string): void {
  const sample = samples.find((s) => s.id === id);
  if (!sample) return;
  playing = id;
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="shop"]')) input.checked = input.value === id;
  fitting.begin('Opening the page', '');
  void sampleReport(id).then((report) => {
    if (playing !== id) return;
    fitting.onEnd = () => fitting.finish(
      scoreTape(report.score.before, report.score.after),
      h('p', { class: 'row' }, h('a', { class: 'button', href: `#sample-${id}` }, 'Open the full report'),
        h('button', { type: 'button', class: 'button quiet', onclick: () => play(id) }, 'Play it again')));
    fitting.replay(report);
  });
}

function watch(): void {
  const choices = h('fieldset', { class: 'switch' }, h('legend', { class: 'hidden' }, 'Shop'),
    ...samples.map((s) => {
      const input = h('input', { type: 'radio', name: 'shop', value: s.id, checked: s === samples[0] });
      input.addEventListener('change', () => play(s.id));
      const trade = s.trade.replace(/^An? /, '');
      return h('label', {}, input, h('span', {}, trade[0]!.toUpperCase() + trade.slice(1)));
    }));
  $('#fitting').append(choices, fitting.el);
  fitting.begin('Ready when you are', 'Scroll a little further, and it starts by itself.');
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    if (!playing) play(samples[0]!.id);
  }, { threshold: 0.35 });
  seen.observe(fitting.el);
}

const strip = (id: string, when: 'before' | 'after'): HTMLElement =>
  h('img', { src: `./samples/${id}/small-${when}.webp`, width: 390, height: 850, alt: '', loading: 'lazy', decoding: 'async' });

function gallery(): void {
  $('#sample-list').append(...samples.map((s) => h('li', {}, h('a', { class: 'sample', href: `#sample-${s.id}` },
    h('span', { class: 'sample-strips', 'aria-hidden': 'true' }, strip(s.id, 'before'), strip(s.id, 'after')),
    h('span', { class: 'sample-name' }, s.name),
    h('span', { class: 'pair' }, ...pair(s.score.before, s.score.after, 'count'), h('span', { class: 'sample-of' }, 'out of 100')),
    h('span', { class: 'sample-text' }, `${s.trade} with ${s.found} problems. ${s.repaired} of them repaired on the page.`)))));
}

/** Parts further down are fetched when somebody comes near them. */
function nearby(selector: string, mount: (el: HTMLElement) => Promise<void>): void {
  const el = $(selector);
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    void mount(el);
  }, { rootMargin: '900px 0px' });
  seen.observe(el);
}

/** The bookmark: a small script that loads the fitting room into whatever page is open. */
function bookmark(): void {
  const address = new URL('fit.js', document.baseURI).href;
  const code = `(()=>{if(window.__siteFit)return void window.__siteFit();const no=()=>alert('This website doesn’t let other scripts in. Paste its link on ${site.name} instead.');try{const s=document.createElement('script');s.type='module';s.src='${address}';s.onerror=no;document.documentElement.append(s)}catch{no()}})()`;
  const drag = h('a', { class: 'button bookmark', href: `javascript:${encodeURIComponent(code)}`, draggable: true, title: 'Drag me to your bookmarks bar' }, 'Measure this page');
  const tryIt = h('button', { type: 'button', class: 'button quiet' }, 'Try it on a shop full of mistakes');
  const demo = (): void => {
    atWork(tryIt, true);
    void import('./fit/room')
      .then(({ fit }) => fit(new URL('northside/', document.baseURI).href, new URL('./', document.baseURI).href, 'Northside Cycles, a made-up shop'))
      .finally(() => atWork(tryIt, false));
  };
  // A press on this page shows how it works. The bookmark is for all the other pages.
  drag.addEventListener('click', (event) => {
    event.preventDefault();
    demo();
  });
  tryIt.addEventListener('click', demo);
  const wide = !matchMedia('(pointer: coarse)').matches;
  $('#own-buttons').append(...(wide ? [drag] : []), tryIt);
  $('#own-how').textContent = wide
    ? 'Drag the dark button to the bar with your bookmarks. If you can’t see that bar, press Ctrl+Shift+B, or Cmd+Shift+B on a Mac.'
    : 'Bookmarks like this one need a computer with a mouse. Here you can see what it does.';
}

/** The app on the phone was given a link by another app. It only goes into the field, because a review is worth a press. */
function takeSharedLink(): void {
  const link = sharedLink(location.search);
  if (!location.search) return;
  history.replaceState(null, '', location.pathname + location.hash);
  const field = document.querySelector<HTMLInputElement>('#link');
  if (!link || !field) return;
  field.value = link;
  field.scrollIntoView({ block: 'center' });
  field.focus({ preventScroll: true });
  say('Your link is in the field.');
}

function contact(): void {
  const list = $('#contact-links');
  const { linkedin, email } = site.author;
  if (email) list.prepend(h('li', {}, h('a', { href: `mailto:${email}` }, email)));
  if (linkedin) list.prepend(h('li', {}, h('a', { href: linkedin }, 'LinkedIn')));
}

// ---- moving between the start page and a report ----

function open(content: HTMLElement, title: string): void {
  const swap = (): void => {
    view.replaceChildren(content);
    view.hidden = false;
    home.hidden = true;
    scrollTo(0, 0);
    content.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  };
  document.title = title;
  // In a tab that nobody looks at there is nothing to fade.
  if (document.startViewTransition && !calm.matches && !document.hidden) document.startViewTransition(swap).ready.catch(() => undefined);
  else swap();
}

/** Shows a report. The end of the page offers to do the work, and takes the report along. */
async function openReport(report: Report): Promise<void> {
  const { reportView, titleFor, hireFor } = await reportPage();
  open(reportView(report), titleFor(report));
  $('#contact-links').prepend(...hireFor(report).map((el) => h('li', { class: 'for-report' }, el)));
}

/** Two people at one report. The first one gets a link for the other. */
async function tableForTwo(code: string, address: string, first: boolean): Promise<void> {
  const { sit } = await import('./parts/two');
  leave?.();
  leave = sit(view, code, address, first);
}

view.addEventListener('table-for-two', () => {
  const place = /^#(sample|r)-[\w-]+$/.exec(location.hash)?.[0].slice(1);
  if (!place) return;
  void import('./parts/two').then(({ newCode }) => {
    const code = newCode();
    history.replaceState(null, '', `#two-${code}-${place}`);
    return tableForTwo(code, location.href, true);
  });
});

function goHome(target: string): void {
  const wasAway = home.hidden;
  document.title = startTitle;
  home.hidden = false;
  view.hidden = true;
  view.replaceChildren();
  if (!wasAway) return;
  const place = target ? document.getElementById(target) : null;
  if (place) place.scrollIntoView();
  else scrollTo(0, 0);
}

function message(title: string, text: string, ...more: Node[]): HTMLElement {
  return h('section', { class: 'message wrap' }, h('h1', { tabindex: -1 }, title), h('p', {}, text), ...more,
    h('p', { class: 'row' }, h('a', { class: 'button', href: '#top' }, 'Back to the start')));
}

function liveReview(id: string): void {
  const room = new Fitting(true);
  room.begin('Waiting', 'Your page is on its way to the front of the queue.');
  const page = h('section', { class: 'live wrap' }, h('h1', { tabindex: -1 }, 'Your review'), room.el);
  open(page, `Reviewing – ${site.name}`);
  let result: Promise<Report | null> | null = null;
  let started = false;
  room.onEnd = () => {
    void result?.then((report) => {
      if (!report) return;
      room.finish(scoreTape(report.score.before, report.score.after), h('p', { class: 'row' }, h('a', { class: 'button', href: `#r-${id}` }, 'Open your report')));
      room.el.querySelector<HTMLElement>('.fit-foot a')?.focus();
    });
  };
  leave = follow(id, (event) => {
    if (event.type === 'failed') {
      open(message('This review didn’t work out', `${reason(event.reason)} It doesn’t count towards your two for today.`), startTitle);
      return;
    }
    if (event.type === 'done') {
      // Somebody came back to a review that is already over: go straight to the report.
      if (!started) return location.replace(`#r-${id}`);
      result = getReport(id);
    }
    started ||= event.type === 'step';
    room.push(event);
  });
}

function owner(): void {
  const input = h('input', { id: 'key', type: 'password', autocomplete: 'off', value: ownerKey.get() });
  const form = h('form', { class: 'ask' }, h('label', { class: 'ask-label', for: 'key' }, 'Owner key'),
    h('div', { class: 'ask-row' }, input, h('button', { type: 'submit', class: 'button' }, 'Save')));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    ownerKey.set(input.value.trim());
    say('Saved');
    location.hash = 'top';
  });
  open(message('For the owner', 'With the key from the server settings, this browser gets five reviews a day of its own.', form), startTitle);
}

async function route(): Promise<void> {
  const hash = decodeURIComponent(location.hash.slice(1));
  // A jump inside a report. Nothing has to be opened for that.
  if (hash.startsWith('part-')) return;
  leave?.();
  leave = null;
  for (const el of document.querySelectorAll('.for-report')) el.remove();
  const [, code, place] = /^two-([a-z2-9]{10})-((?:sample|r)-[\w-]+)$/.exec(hash) ?? [];
  const [, kind, id = ''] = /^(sample|r|live)-([\w-]+)$/.exec(place ?? hash) ?? [];
  if (kind === 'sample' && samples.some((s) => s.id === id || ('later' in s && s.later === id))) {
    await openReport(await sampleReport(id));
    return code ? tableForTwo(code, location.href, false) : undefined;
  }
  if (kind === 'live' && server) return liveReview(id);
  if (kind === 'r' && server) {
    const report = await getReport(id).catch(() => null);
    if (report) {
      await openReport(report);
      return code ? tableForTwo(code, location.href, false) : undefined;
    }
    return open(message('This report is gone', 'Reports are deleted after 45 days. You can review the page again at any time.'), startTitle);
  }
  if (hash === 'owner' && server) return owner();
  goHome(hash);
}

listenForOffer();
hero();
takeSharedLink();
watch();
gallery();
nearby('#weave-room', async (room) => {
  const { id, name } = samples[0]!;
  const [{ weavePart }, report] = await Promise.all([import('./parts/weave'), sampleReport(id)]);
  room.replaceWith(weavePart(report, 'weave', `This is the page of ${name}, a made-up shop, the way it was found. It comes apart thread by thread. Then the same threads are dyed and woven again, with every repair in place.`));
});
nearby('#spot-room', async (room) => (await import('./parts/spot')).mountSpot(room));
nearby('#pull-room', async (room) => (await import('./parts/pull-cloth')).mountPull(room));
bookmark();
$('#along').append(...waysAlong());
contact();
addEventListener('hashchange', () => void route());
if (location.hash) void route();
