import { order } from '@site/engine/order';
import type { Area, Finding, Mark, Report, View } from '@site/engine/types';
import { placeOf } from '@site/engine/url';
import samples from '../generated/samples.json';
import { asset, calm, site } from '../config';
import { againPart } from '../parts/again';
import { reportBar } from '../parts/bar';
import { Compare, type Pin } from '../parts/compare';
import { companyPart } from '../parts/company';
import { atWork, copyButton, h, s, say } from '../parts/dom';
import { earlierPart } from '../parts/earlier';
import { envelope, folderFor, weekly } from '../parts/envelope';
import { errandsPart } from '../parts/errands';
import { eyesControl } from '../parts/eyes';
import { bytes, count, day, goal, pair, show, yearsAgo } from '../parts/format';
import { hireLink } from '../parts/hire';
import { askForReview } from '../parts/live';
import { labelPart } from '../parts/label';
import { loupe } from '../parts/loupe';
import { nightPart } from '../parts/night';
import { outfitsPart } from '../parts/outfits';
import { paper } from '../parts/paper';
import { pullPart } from '../parts/pull';
import { qr, qrPath } from '../parts/qr';
import { readout } from '../parts/readout';
import { repairsFilm } from '../parts/repairs-film';
import { scoreTape } from '../parts/tape';
import { saveFile } from '../parts/sleeve';
import { visitorsPart } from '../parts/visitors';
import { weavePart } from '../parts/weave';
import '../styles/whole-report.css';

/** The list is sorted by weight. A heading tells people where they may stop. */
const TURN = { 3: 'Do these first', 2: 'Then these', 1: 'When there is time' } as const;
const SECOND = {
  agrees: 'In a blind comparison of both versions, this one won.',
  doubts: 'In a blind comparison of both versions there was no clear winner, so look at it yourself.',
} as const;
const STATE = { fixed: 'Repaired', better: 'Partly repaired', advice: 'Needs you' } as const;

const AREA: Record<Area, string> = {
  reading: 'Reading', speed: 'Speed', touch: 'Touch', clarity: 'Clarity', design: 'Design', access: 'Access', sharing: 'Being found',
};

const letter = (i: number): string => String.fromCharCode(65 + i);

const wide = matchMedia('(min-width: 620px)');
const markOn = (f: Finding, view: View): Mark | undefined => f.marks.find((m) => m.view === view && m.before.w > 0);

function code(finding: Finding): HTMLElement | null {
  const text = finding.fix.code;
  if (!text) return null;
  return h('details', { class: 'code' },
    h('summary', {}, finding.fix.kind === 'css' ? 'Show the CSS' : 'Show the HTML'),
    h('pre', { tabindex: 0 }, h('code', {}, text)),
    copyButton('Copy it', () => text));
}

const isMeasured = (f: Finding): f is Finding & { measure: { after: number } } => f.state !== 'advice' && f.measure?.after !== undefined;

function values(f: Finding): HTMLElement | null {
  const m = f.measure;
  if (!m) return null;
  return h('p', { class: 'values' },
    h('span', {}, m.label),
    h('span', { class: 'pair' }, ...(isMeasured(f) ? pair(m.before, f.measure.after, m.unit) : [h('span', { class: 'was' }, show(m.before, m.unit))])),
    h('span', { class: 'values-goal' }, goal(m)));
}

function item(f: Finding, number: number, report: Report, onOpen: () => void): HTMLLIElement {
  const body = h('div', { class: 'finding-body', id: `f-${f.id}` },
    h('p', {}, f.why),
    values(f),
    loupe(report, f),
    h('p', { class: 'todo' }, h('b', {}, f.state === 'advice' ? 'Your turn: ' : 'The repair: '), f.fix.note),
    f.id === 'contrast' ? h('p', { class: 'by-the-way' }, 'By the way, new browsers can choose for you: with ', h('code', {}, 'color: contrast-color(…)'), ' and the colour behind the words in the brackets, they take black or white, whichever can be read.') : null,
    code(f));
  const button = h('button', { type: 'button', class: 'finding-head', 'aria-expanded': 'false', 'aria-controls': `f-${f.id}` },
    h('span', { class: `dot ${f.state}` }, number), ' ',
    h('span', { class: 'finding-title' }, f.title), ' ',
    isMeasured(f)
      ? h('span', { class: 'pair' }, h('span', { class: 'hidden' }, `${STATE[f.state]}: `), ...pair(f.measure.before, f.measure.after, f.measure.unit))
      : h('span', { class: 'state' }, STATE[f.state]));
  button.addEventListener('click', onOpen);
  return h('li', { class: 'finding', 'data-id': f.id }, h('h4', {}, button), body);
}

/** The slider, the pins and the list belong together: opening one points at the other. */
function workbench(report: Report): HTMLElement {
  const findings = report.findings.filter((f) => f.by === 'check');
  let opinions = report.findings.filter((f) => f.by === 'eye');
  let view: View = 'phone';
  let open = '';
  const compare = new Compare({ scrolls: true, split: 50, label: 'The page', eager: true, onPin: (id) => carry(id) });

  const pins = (): Pin[] =>
    [...findings.map((f, i) => ({ f, sign: String(i + 1) })), ...opinions.map((f, i) => ({ f, sign: letter(i) }))].flatMap(({ f, sign }) => {
      const mark = markOn(f, view);
      if (!mark || mark.before.y > report.shots[view].before.height) return [];
      return [{ id: f.id, sign, label: f.title, view, before: mark.before, after: mark.after, mended: f.state === 'fixed', chalk: f.by === 'eye' }];
    });

  const items = findings.map((f, i) => item(f, i + 1, report, () => choose(open === f.id ? '' : f.id, false)));
  const notes = opinions.map((f, i) => note(f, letter(i), () => choose(open === f.id ? '' : f.id, false), () => rub(f.id)));
  const chalk = notes.length
    ? h('section', { class: 'chalk-notes', 'aria-labelledby': 'chalk-title' },
      h('h3', { id: 'chalk-title' }, 'In chalk: matters of taste'),
      h('p', {}, `No ruler can settle these. They have no part in the score, and if you don’t agree, rub them out.${report.model ? ` They were written by ${report.model}.` : ''}`),
      h('ul', {}, ...notes),
      turnedDown(report))
    : null;
  if (report.model && chalk) {
    // Says the same to machines: these words were made by a model.
    chalk.setAttribute('itemscope', '');
    chalk.setAttribute('itemtype', 'https://schema.org/CreativeWork');
    chalk.append(h('link', { itemprop: 'digitalSourceType', href: 'https://schema.org/TrainedAlgorithmicMediaDigitalSource' }));
  }
  const list = h('div', { class: 'findings' }, ...([3, 2, 1] as const).flatMap((weight) => {
    const group = items.filter((_, i) => findings[i]!.weight === weight);
    if (!group.length) return [];
    return [h('h3', { class: 'turn' }, TURN[weight]), h('ol', { start: items.indexOf(group[0]!) + 1 }, ...group)];
  }), chalk);

  /** Chalk comes off. The pin on the page goes with it. */
  function rub(id: string): void {
    const li = notes.find((n) => n.dataset.id === id)!;
    const heading = chalk!.querySelector('h3')!;
    opinions = opinions.filter((f) => f.id !== id);
    li.classList.add('is-rubbed');
    if (open === id) choose('', false);
    setTimeout(() => {
      li.remove();
      if (!opinions.length) chalk!.remove();
    }, calm.matches ? 0 : 340);
    compare.setPins(pins().map((p) => ({ ...p, sign: notes.find((n) => n.dataset.id === p.id)?.dataset.sign ?? p.sign })));
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    say('Rubbed out');
  }

  /** The pin somebody pressed moves over to its place in the list, where browsers can do that for one part of a page. */
  function carry(id: string): void {
    const grid = list.parentElement as (HTMLElement & { startViewTransition?(change: () => void): { finished: Promise<void> } }) | null;
    const from = compare.el.querySelector<HTMLElement>(`.pin[data-id="${CSS.escape(id)}"]`);
    const to = [...items, ...notes].find((li) => li.dataset.id === id)?.querySelector<HTMLElement>('.dot, .chalk-dot');
    if (!grid?.startViewTransition || !from || !to || calm.matches || !wide.matches) return choose(id, true);
    from.style.viewTransitionName = 'carried-pin';
    void grid.startViewTransition(() => {
      from.style.viewTransitionName = '';
      to.style.viewTransitionName = 'carried-pin';
      choose(id, true, true);
    }).finished.finally(() => (to.style.viewTransitionName = ''));
  }

  function choose(id: string, fromPin: boolean, atOnce = calm.matches): void {
    open = id;
    for (const li of notes) {
      const on = li.dataset.id === id;
      li.classList.toggle('is-open', on);
      if (on && fromPin) li.scrollIntoView({ block: 'center', behavior: atOnce ? 'auto' : 'smooth' });
    }
    for (const li of items) {
      const on = li.dataset.id === id;
      li.classList.toggle('is-open', on);
      li.querySelector('.finding-head')?.setAttribute('aria-expanded', String(on));
      if (on && fromPin) {
        li.scrollIntoView({ block: wide.matches ? 'center' : 'start', behavior: atOnce ? 'auto' : 'smooth' });
        li.querySelector<HTMLElement>('.finding-head')?.focus({ preventScroll: true });
      }
    }
    compare.point(pins().find((p) => p.id === id), calm.matches);
  }

  const tab = (value: View, label: string): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'view', value, checked: value === view });
    input.addEventListener('change', () => {
      view = value;
      load();
    });
    return h('label', {}, input, h('span', {}, label));
  };
  const eyes = eyesControl(report, compare, () => view);
  const load = (): void => {
    compare.el.dataset.view = view;
    compare.load(report.shots[view]);
    compare.setPins(pins());
    compare.hold(view === 'phone' ? report.bar ?? null : null);
    eyes.refresh();
    if (open) compare.point(pins().find((p) => p.id === open), true);
  };
  load();

  const repaired = findings.filter((f) => f.state !== 'advice').length;
  return h('section', { class: 'bench wrap', id: 'part-repairs', 'aria-labelledby': 'bench-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'bench-title' }, `${count(findings.length, 'thing')} measured, ${repaired} repaired`),
      h('p', {}, 'The most important one comes first. Drag the button on the picture to see each repair, and press a pin to read about it.')),
    h('div', { class: 'bench-grid' },
      h('div', { class: 'bench-page' },
        h('fieldset', { class: 'switch' }, h('legend', { class: 'hidden' }, 'Screen'), tab('phone', 'Phone'), tab('desktop', 'Laptop')),
        compare.el,
        eyes.el),
      list));
}

/** A slider is no use on paper, so both versions stand side by side there, with the numbers of the list on them. */
function onPaper(report: Report): HTMLElement {
  const [before, after] = [report.shots.phone.before, report.shots.phone.after];
  const findings = report.findings.filter((f) => f.by === 'check');
  const seen = (before.width * 335) / 390;
  const pins = findings.flatMap((f, i) => {
    const at = markOn(f, 'phone')?.before;
    return at && at.y + 8 < seen
      ? [h('i', { style: `left:${Math.min(96, Math.max(4, ((at.x + Math.min(at.w, 40) / 2) / before.width) * 100))}%;top:${Math.max(2.6, ((at.y + 6) / seen) * 100)}%` }, i + 1)]
      : [];
  });
  const address = `${site.address.replace(/\/$/, '')}/#${report.sample ? 'sample' : 'r'}-${report.id}`;
  const code = qr(address);
  return paper(before.src, after.src, pins,
    code ? h('div', { class: 'paper-code' }, s('svg', { viewBox: `0 0 ${code.length} ${code.length}` }, s('path', { d: qrPath(code) })),
      h('p', {}, h('b', {}, 'The same report on a screen, with a slider between both versions.'), h('br'), address.replace(/^https?:\/\//, ''))) : null);
}

/** An opinion about the page. It was tried out where that was possible, but nobody can measure it. */
function note(f: Finding, sign: string, onOpen: () => void, onRub: () => void): HTMLLIElement {
  const title = h('button', { type: 'button' }, f.title);
  title.addEventListener('click', onOpen);
  const rub = h('button', { type: 'button', class: 'chalk-rub', 'aria-label': `Rub it out: ${f.title}` }, 'Rub it out');
  rub.addEventListener('click', onRub);
  return h('li', { class: 'chalk-note', 'data-id': f.id, 'data-sign': sign },
    h('h4', {}, h('span', { class: 'chalk-dot', 'aria-hidden': 'true' }, sign), title),
    h('p', {}, f.why),
    f.quote ? h('p', {}, h('b', {}, 'On the page: '), `“${f.quote}”`) : null,
    h('p', {}, h('b', {}, 'An idea: '), f.fix.note),
    h('p', { class: 'chalk-state' }, f.state === 'advice'
      ? 'This one needs words or a decision, so it was not tried.'
      : `Tried on the page. Everything else stayed in place.${f.second ? ` ${SECOND[f.second]}` : ''}`),
    code(f), rub);
}

/** Notes that the page itself proved wrong. Showing them tells more about the agent than hiding them would. */
function turnedDown(report: Report): HTMLElement | null {
  const wrong = report.turnedDown ?? [];
  if (!wrong.length) return null;
  return h('details', { class: 'turned-down' },
    h('summary', {}, `${wrong.length === 1 ? 'One more note was' : `${wrong.length} more notes were`} turned down`),
    h('p', {}, report.sample
      ? 'Every note is checked against the page before anybody reads it. In this example one was written wrong on purpose, to show what happens then.'
      : 'Every note is checked against the page before anybody reads it. This is what did not hold up.'),
    h('ul', {}, ...wrong.map((w) => h('li', {}, h('s', {}, w.title), h('span', {}, w.reason)))));
}

/** One small tape for every part of the visit. */
function areas(report: Report): HTMLElement {
  return h('ul', { class: 'areas', 'aria-label': 'Score by part, before and after' }, ...(Object.keys(AREA) as Area[])
    .filter((a) => report.score.areas[a])
    .map((a) => {
      const { before, after } = report.score.areas[a];
      return h('li', { class: 'area' },
        h('span', { class: 'area-name' }, AREA[a], h('span', { class: 'pair' }, before === after ? h('b', {}, after) : h('span', { class: 'was' }, before), before === after ? null : h('span', { class: 'hidden' }, ' to '), before === after ? null : h('b', { class: 'is' }, ` ${after}`))),
        h('span', { class: 'area-line', 'aria-hidden': 'true' }, h('u', { style: `left:${before}%;width:${Math.max(0, after - before)}%` }), h('i', { style: `left:${before}%` })));
    }));
}

function speed(report: Report): HTMLElement {
  const { before, after, pictures, old } = report.speed;
  const longest = Math.max(before.main, after.main, old?.before ?? 0, old?.after ?? 0, 2.5);
  const bar = (seconds: number, label: string, kind: string): HTMLElement =>
    h('div', { class: `bar ${kind}` }, h('span', { class: 'bar-label' }, label),
      h('span', { class: 'bar-line' }, h('span', { class: 'bar-fill', style: `width:${(seconds / longest) * 100}%` })),
      h('b', {}, show(seconds, 's')));
  const slower = old ? old.after - after.main : 0;
  return h('section', { class: 'speed', id: 'part-waiting', 'aria-labelledby': 'speed-title' },
    h('div', { class: 'wrap' },
      h('div', { class: 'section-head' },
        h('h2', { id: 'speed-title' }, 'How long people wait'),
        h('p', {}, `The time until the first screen is ready, on a phone with a 4G connection. ${bytes(before.bytes) === bytes(after.bytes) ? `The whole page weighs ${bytes(after.bytes)}.` : `The whole page went from ${bytes(before.bytes)} to ${bytes(after.bytes)}.`}`)),
      h('div', { class: `bars${old ? ' has-old' : ''}` },
        old ? h('h3', {}, 'On a phone from this year') : null,
        bar(before.main, 'Before', 'was'), bar(after.main, 'After', 'is'),
        old ? h('h3', {}, `On an old phone, ${old.times} times slower`) : null,
        old ? bar(old.before, 'Before', 'was') : null, old ? bar(old.after, 'After', 'is') : null,
        old ? h('p', {}, slower > 0.25
          ? 'With the photos out of the way, the scripts are what keeps an old phone busy. They are the next thing to look at.'
          : before.main < 1.8
            ? 'Even an old phone gets there quickly. This page asks very little of it.'
            : 'An old phone hardly needs longer. What people wait for here are the photos, not the scripts.') : null),
      pictures.length
        ? h('div', { class: 'scroll' }, h('table', { class: 'chart' },
          h('caption', { class: 'hidden' }, 'Pictures saved at the size they are shown'),
          h('thead', {}, h('tr', {}, ...['Picture', 'Before', 'After'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, ...pictures.map((p) => h('tr', {},
            h('th', { scope: 'row' }, p.name, h('span', { class: 'chart-more' }, `${p.natural[0]} × ${p.natural[1]} pixels, shown at ${p.shown[0]} × ${p.shown[1]}`)),
            h('td', { class: 'was' }, bytes(p.before)),
            h('td', { class: 'is' }, bytes(p.after)))))))
        : null,
      visitorsPart(report)));
}

/** Everything that can leave this page: something to show, something to say and something to work with. */
function takeaway(report: Report, name: string): HTMLElement {
  const film = h('button', { type: 'button', class: 'button' }, 'Make the film');
  film.addEventListener('click', () => {
    atWork(film, true);
    film.textContent = 'Sewing it together';
    void import('../parts/film')
      .then(async ({ makeFilm, showFilm }) => showFilm(await makeFilm(report, name, (share) => (film.textContent = `Sewing it together: ${Math.round(share * 100)}%`))))
      .catch(() => say('This browser can’t make films. Try another one.'))
      .finally(() => {
        atWork(film, false);
        film.textContent = 'Make the film';
      });
  });
  const print = h('button', { type: 'button', class: 'button quiet' }, 'Print or save as PDF');
  print.addEventListener('click', () => window.print());
  const pack = h('button', { type: 'button', class: 'button quiet' }, 'Save the envelope');
  pack.addEventListener('click', () => {
    void import('../parts/zip')
      .then(async ({ zip }) => {
        const folder = folderFor(report);
        saveFile(`${folder}.zip`, await zip(envelope(report).map((paper) => ({ ...paper, name: `${folder}/${paper.name}` }))));
      })
      .then(() => say('The envelope was saved.'))
      .catch(() => say('This browser can’t pack the envelope. Try another one.'));
  });
  const card = h('button', { type: 'button', class: 'button quiet' }, 'Open the card');
  card.addEventListener('click', () => void import('../parts/callcard').then(({ callCard }) => callCard(report, name)));
  const pattern = h('button', { type: 'button', class: 'button quiet' }, 'Open the pattern');
  pattern.addEventListener('click', () => void import('../parts/pattern').then(({ patternRoom }) => patternRoom(report, name)));
  const picture = h('button', { type: 'button', class: 'button' }, 'Make the picture');
  picture.addEventListener('click', () => void import('../parts/sharecard').then(({ shareRoom }) => shareRoom(report, name)));
  const box = (title: string, text: string, ...more: (HTMLElement | null)[]): HTMLElement =>
    h('div', { class: 'take' }, h('h3', {}, title), h('p', {}, text), h('div', { class: 'row' }, ...more));
  return h('section', { class: 'takeaway wrap', id: 'part-take', 'aria-labelledby': 'take-title' },
    h('div', { class: 'section-head' }, h('h2', { id: 'take-title' }, 'Take it with you')),
    h('div', { class: 'takes' },
      box('A picture to show around', 'One honest line about your page, both versions of it and the two scores. You choose the line.', picture),
      box('A film of ten seconds', 'Your page before and after, in a shape that fits a phone. It is made right here on your device.', film),
      report.pattern?.phone.length ? box('The pattern', 'Your page cut into its pieces, with the size of each one. It looks good on a wall, too.', pattern) : null,
      box('A card for a phone call', 'Three points in plain words, each with a question. Good to have next to the phone.', card),
      box('A copy on paper', 'Both versions and the whole list, for a meeting or for the person who looks after your website.', print),
      report.css ? box('The repairs', `The exact CSS that was tried on the page, ${report.css.split('\n').length} lines. Paste it at the end of your stylesheet.`, copyButton('Copy the CSS', () => report.css)) : null,
      box('An order for a coding tool', 'Paste it into the tool that writes your code. It says what to change, by how much, and how to check it.', copyButton('Copy the order', () => order(report))),
      box('An envelope for the developer', 'The CSS, the list as an issue, a test that checks the numbers, and a skill for coding tools. One zip file.', pack),
      box('A check every Monday', 'A few lines for the repository of your website. GitHub opens the page once a week and tells you when it no longer fits.', copyButton('Copy the lines', () => weekly(report)))),
    report.css
      ? h('details', { class: 'code big' }, h('summary', {}, 'Show the CSS'), h('pre', { tabindex: 0 }, h('code', {}, report.css)))
      : null);
}

/** A report on a real website can be passed on, and the page can come back for a second fitting. */
function next(report: Report): HTMLElement {
  const trouble = h('p', { class: 'ask-trouble', role: 'alert' });
  const again = h('button', { type: 'button', class: 'button' }, 'Start the second fitting');
  again.addEventListener('click', () => {
    atWork(again, true);
    trouble.textContent = '';
    void askForReview(report.url, true)
      .then((ticket) => {
        if (ticket.id === report.id) trouble.textContent = 'This page was reviewed a moment ago. Try again in ten minutes.';
        else location.hash = `live-${ticket.id}`;
      })
      .catch((error: Error) => (trouble.textContent = error.message))
      .finally(() => atWork(again, false));
  });
  return h('section', { class: 'next wrap', 'aria-labelledby': 'next-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'next-title' }, 'Changed something?'),
      h('p', {}, 'Once your page is updated, come back for a second fitting. The agent looks for every pin of this report and tells you which ones are out. The report stays here for 45 days, so you can also send the link to somebody.')),
    h('div', { class: 'row' }, again, copyButton('Copy a link to this report', () => location.href)), trouble);
}

/** The parts of a report as they are called on the bar. */
const PARTS: Record<string, string> = {
  weave: 'Woven again', repairs: 'Repairs', film: 'One by one', errands: 'Errands', stretch: 'Stretch', night: 'At night', outfits: 'Outfits', looks: 'Without looks',
  waiting: 'Waiting', company: 'Company', link: 'The link', take: 'Take it along',
};

const nameOf = (report: Report): string =>
  samples.find((s) => report.sample && (s.id === report.id || s.id === report.fitting?.then.id))?.name ?? (report.sample ? report.host : placeOf(report.url));

export function reportView(report: Report): HTMLElement {
  const others = samples.filter((s) => s.id !== report.id);
  const name = nameOf(report);
  const note = report.sample
    ? 'This business is made up, to show how a report looks. The measurements are real. The design notes were prepared for this example and don’t come from the model.'
    : report.model
      ? `The numbers were measured in Chrome. The design notes were written by ${report.model}, and it can be wrong. It has no say in the score.`
      : 'This report has measurements only. The model that writes the design notes was not available.';
  const chip = report.chip ? ' Something on this page is drawn by the graphics chip. The browser for reviews has none, so that part is missing in the pictures.' : '';
  const later = samples.find((s) => report.sample && s.id === report.id && 'later' in s) as { later?: string } | undefined;
  const two = h('button', { type: 'button', class: 'bar-two' }, 'Look at it together');
  two.addEventListener('click', () => two.dispatchEvent(new CustomEvent('table-for-two', { bubbles: true })));
  const hire = h('button', { type: 'button', class: 'bar-hire' }, 'Hire the tailor');
  hire.addEventListener('click', () => {
    document.getElementById('contact')?.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
    document.getElementById('hire')?.focus({ preventScroll: true });
  });
  const sections = [
    weavePart(report),
    workbench(report),
    repairsFilm(report),
    errandsPart(report),
    pullPart(report),
    nightPart(report),
    outfitsPart(report),
    readout(report),
    speed(report),
    companyPart(report),
    labelPart(report),
    earlierPart(report),
  ];
  const take = takeaway(report, name);
  const bar = reportBar([...sections, take], { ...PARTS, earlier: yearsAgo(report.earlier) }, [two, hire]);
  return h('article', { class: 'report' },
    h('header', { class: 'report-head' },
      h('div', { class: 'wrap' },
        h('p', { class: 'report-meta' }, h('a', { href: '#top' }, 'Back to the start')),
        // A long address may go to the next line where a folder begins.
        h('h1', { tabindex: -1, style: `--letters:${name.length}` }, ...name.split(/(?=\/)/).flatMap((part, i) => (i ? [h('wbr', {}), part] : [part]))),
        h('p', { class: 'report-summary' }, report.summary),
        scoreTape(report.score.before, report.score.after),
        areas(report),
        h('p', { class: 'report-meta' }, `Reviewed on ${day(report.createdAt)} in ${Math.round(report.tookMs / 1000)} seconds. ${note}${chip}`),
        onPaper(report))),
    bar,
    againPart(report, `#${report.sample ? 'sample' : 'r'}-${report.fitting?.then.id ?? ''}`),
    ...sections,
    report.good.length
      ? h('section', { class: 'good wrap', 'aria-labelledby': 'good-title' },
        h('div', { class: 'section-head' }, h('h2', { id: 'good-title' }, 'Leave these as they are')),
        h('ul', { class: 'good-list' }, ...report.good.map((g) => h('li', {}, g))))
      : null,
    take,
    report.sample
      ? h('nav', { class: 'more wrap', 'aria-label': 'Other samples' },
        ...(later?.later ? [h('a', { class: 'button', href: `#sample-${later.later}` }, 'See the second fitting')] : []),
        ...others.map((s) => h('a', { class: 'button quiet', href: `#sample-${s.id}` }, `See ${s.name}`)))
      : next(report));
}

/** What the end of the page offers while this report is open. */
export const hireFor = (report: Report): HTMLElement[] => hireLink(report, nameOf(report));

export const titleFor = (report: Report): string => `${report.sample ? 'Sample report' : nameOf(report)} – ${site.name}`;
