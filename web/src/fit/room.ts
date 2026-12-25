import type { HandReview, Pinned } from '@site/engine/hand';
import type { Tear } from '@site/engine/probe';
import type { Box, Finding } from '@site/engine/types';
import { calm } from '../config';
import { clamp, h, thread } from '../parts/dom';
import { count, pair, show } from '../parts/format';
import { scoreTape } from '../parts/tape';
import { copyText, dress, letters } from './dress';
import { pullIt, Threads, tryOn } from './extras';
import { openPocket, putAway } from './pocket';
import room from './room.css?inline';
import { openSheet, type Sheet } from './sheet';

/** The part of a phone page that lies on the cloth. */
const PAGE = { width: 390, height: 650 };
const STEPS = ['Opening the page twice, the way a phone shows it', 'Measuring the first copy', 'Trying the repairs on the second copy', 'Measuring again'];

interface Spot {
  el: HTMLElement;
  before: Box;
  after?: Box;
  fixed: boolean;
  id: string;
}

let open: { close(): void } | null = null;

/** Opens the page twice beside a list, measures one copy and repairs the other. The page itself stays as it is. */
export async function fit(url: string, home: string, name = new URL(url).host): Promise<void> {
  open?.close();
  putAway();
  const host = document.createElement('site-fitting-room');
  const root = host.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = dress(home, [room], ':host');
  const takeLetters = letters(home);

  const frame = (label: string): HTMLIFrameElement =>
    h('iframe', { title: label, sandbox: 'allow-same-origin allow-scripts allow-forms', width: PAGE.width, height: PAGE.height });
  const [was, is] = [frame('The page as it is'), frame('The page with the repairs')];
  is.classList.add('after');
  const marks = h('div', { class: 'pins marks' });
  const knob = h('div', { tabindex: 0, class: 'handle', role: 'slider', 'aria-label': 'Slide between before and after', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, h('span', { class: 'knob' }));
  const seam = h('div', { class: 'seam', hidden: true, 'aria-hidden': 'true' });
  const cloth = h('div', { class: 'sheet-of-cloth' },
    h('img', { src: `${home}table/cloth.webp`, alt: '', draggable: 'false' }), was, is, marks, seam, knob,
    h('span', { class: 'side before', hidden: true, 'aria-hidden': 'true' }, 'Before'),
    h('span', { class: 'side after', hidden: true, 'aria-hidden': 'true' }, 'After'));
  const status = h('ol', { class: 'progress' }, ...STEPS.map((text) => h('li', {}, text)));
  const panel = h('div', { class: 'panel' }, h('div', { role: 'status' }, status));
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Close');
  const dialog = h('dialog', { 'aria-labelledby': 'fit-name' },
    h('header', {}, h('span', { class: 'label' }, 'Site'), h('h1', { id: 'fit-name' }, name), close),
    h('div', { class: 'table' }, h('div', { class: 'place' }, cloth), panel));
  root.append(dialog);
  document.documentElement.append(host);

  let gone = false;
  const watch = new ResizeObserver(() => {
    const area = cloth.parentElement!;
    // The cloth reaches a little beyond the page on every side.
    const k = Math.min(1.4, area.clientWidth / (PAGE.width * 1.1), Math.max(320, area.clientHeight) / (PAGE.height * 1.14));
    cloth.style.setProperty('--k', String(k));
  });
  const shut = (): void => {
    if (gone) return;
    gone = true;
    watch.disconnect();
    host.remove();
    takeLetters();
    open = null;
  };
  open = { close: shut };
  close.addEventListener('click', shut);
  dialog.addEventListener('close', shut);
  dialog.showModal();
  watch.observe(cloth.parentElement!);

  const step = (now: number): void => [...status.children].forEach((li, i) => {
    li.classList.toggle('is-done', i < now);
    li.classList.toggle('is-now', i === now);
  });
  step(0);

  let sheets: [Sheet, Sheet];
  try {
    const [first, { reviewByHand }] = await Promise.all([openSheet(was, url, home), import('@site/engine/hand')]);
    sheets = [first, await openSheet(is, url, home)];
    if (gone) return;
    step(1);
    const table = new Bench(sheets, { marks, knob, seam, cloth });
    const result = await reviewByHand(sheets[0].probe, sheets[1].probe, url, (event) => {
      if (event.kind === 'measured') {
        table.stick(event.pins);
        step(2);
      } else if (event.kind === 'repaired') step(3);
    });
    if (gone) return;
    table.anchors = result.anchors;
    const threads = new Threads(sheets, result);
    const list = h('ol', { class: 'list' }, ...result.findings.map((f, i) => row(f, i + 1, (on) => {
      table.point(f.id);
      threads.show(on ? f.id : '');
    })));
    const repaired = result.findings.filter((f) => f.state !== 'advice').length;
    const css = h('button', { type: 'button', class: 'button' }, 'Copy the CSS');
    css.addEventListener('click', () => void copyText(result.css, panel).then(() => (css.textContent = 'Copied')));
    const found = result.findings.length;
    panel.replaceChildren(
      scoreTape(result.score.before, result.score.after),
      h('h2', { tabindex: -1 }, found ? `${count(found, 'thing')} measured, ${repaired} repaired` : 'This page fits. Nothing to repair.'),
      h('p', {}, found
        ? 'Drag the button across your page. Both sides are live, so you can scroll and tap.'
        : 'Everything that can be measured from here is as it should be.'),
      ...(threads.el ? [threads.el] : []),
      list,
      h('div', { class: 'row' }, repaired && result.css ? css : null),
      ...ways(result),
      tryOn(sheets[1], home, (worn) => {
        table.loose = worn;
        threads.lay();
      }),
      pulls(table, sheets),
      pullIt(sheets[0], table),
      pocketOffer(home, shut),
      h('p', { class: 'fine' }, 'All of this happened in your browser. Nothing was sent anywhere, and the page itself was not changed. Loading times and words on photos are only measured in a full review.'));
    table.show(result.findings);
    panel.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true });
  } catch (error) {
    if (gone) return;
    panel.replaceChildren(
      h('h2', { tabindex: -1 }, 'This page can’t be measured here'),
      h('p', {}, `${(error as Error).message} A full review of its link may still work.`));
  }
}

function row(f: Finding, number: number, onPoint: (on: boolean) => void): HTMLLIElement {
  const after = f.state !== 'advice' && f.measure?.after !== undefined ? f.measure.after : null;
  const button = h('button', { type: 'button' },
    h('span', { class: `dot ${f.state}` }, number), ' ', h('span', {}, f.title), ' ',
    f.measure
      ? h('span', { class: 'pair' }, ...(after === null ? [h('span', { class: 'was' }, show(f.measure.before, f.measure.unit))] : pair(f.measure.before, after, f.measure.unit)))
      : h('span', { class: 'state' }, f.state === 'advice' ? 'Needs you' : 'Repaired'));
  const more = h('p', { hidden: true }, f.why, ' ', h('b', {}, f.fix.note));
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => {
    more.hidden = !more.hidden;
    button.setAttribute('aria-expanded', String(!more.hidden));
    onPoint(!more.hidden);
  });
  return h('li', {}, button, more);
}

const ERRANDS = { call: 'Call them', hours: 'See when they are open', address: 'Find the way there' };

/** How far a customer has to go for the three things most people come for. */
function ways({ errands }: HandReview): HTMLElement[] {
  const far = (e: HandReview['errands']['before'][number]): string =>
    e.found === 'nowhere' ? 'not on the page' : e.found === 'elsewhere' ? 'on another page' : e.screens ? show(e.screens, 'screens') : e.byHand ? 'copied by hand' : count(e.taps, 'tap');
  const rows = errands.before.map((was, i) => ({ was, is: errands.after[i]! })).filter(({ was }) => was.found !== 'nowhere');
  if (!rows.length) return [];
  return [h('section', { class: 'more' }, h('h3', {}, 'Three errands'),
    h('ul', {}, ...rows.map(({ was, is }) => {
      const better = far(was) !== far(is);
      return h('li', {}, h('span', {}, ERRANDS[was.name]), h('span', { class: 'pair' },
        h('span', { class: better || was.screens > 0.5 ? 'was' : '' }, far(was)), ...(better ? [thread(), h('b', { class: 'is' }, far(is))] : [])));
    })))];
}

/** Two sliders that pull at both copies at once. */
function pulls(table: Bench, sheets: [Sheet, Sheet]): HTMLElement {
  const told = h('p', { role: 'status' }, 'Longer words are what another language brings. Larger letters are what many people set on their phone.');
  let wanted: { words: number; size: number } | null = null;
  let busy = false;
  const pull = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    // Only the newest position counts. Whatever came in between is skipped.
    while (wanted) {
      const now = wanted;
      wanted = null;
      const [a, b] = await Promise.all(sheets.map(({ probe }) => probe.pullPage(now)));
      table.tear(now.words > 0 || now.size > 100, a!, b!);
      told.textContent = `${a!.length ? `${count(a!.length, 'place')} torn before` : 'Nothing torn before'}, ${b!.length ? `${b!.length} after the repairs` : 'none after the repairs'}.`;
      await new Promise(requestAnimationFrame);
    }
    busy = false;
  };
  const slider = (label: string, min: number, max: number, sign: string): { el: HTMLElement; input: HTMLInputElement } => {
    const out = h('output', {}, `${sign}${min}%`);
    const input = h('input', { type: 'range', class: 'tape-range', 'aria-label': label, min, max, step: 10, value: min });
    input.addEventListener('input', () => {
      out.textContent = `${sign}${input.value}%`;
      wanted = { words: Number(words.input.value), size: Number(size.input.value) };
      void pull();
    });
    return { el: h('label', {}, h('span', {}, label, out), input), input };
  };
  const words = slider('Longer words', 0, 100, '+');
  const size = slider('Larger letters', 100, 200, '');
  return h('section', { class: 'more' }, h('h3', {}, 'Pull at your page'), words.el, size.el, told);
}

/** The small window that measures whatever somebody points at. */
function pocketOffer(home: string, shut: () => void): HTMLElement {
  const take = h('button', { type: 'button', class: 'button quiet' }, 'Take a pocket tape');
  take.addEventListener('click', () => {
    void openPocket(home);
    shut();
  });
  return h('section', { class: 'more' }, h('h3', {}, 'Measure by hand'),
    h('p', {}, 'A small window with a tape in it. Close this room, point at anything on your page, and read its size, its contrast and what is missing.'),
    h('div', { class: 'row' }, take));
}

/** Two live pages, one seam between them, and pins that stay where they were put. */
class Bench {
  anchors: [number, number][] = [];
  /** The second copy wears other letters, so the heights that were measured no longer hold. */
  loose = false;
  /** Set while one copy has to have the browser for itself. */
  resting = false;
  private split = 100;
  private spots: Spot[] = [];
  private tears: { el: HTMLElement; box: Box; side: number }[] = [];
  private pulled = false;
  private lead = 0;

  constructor(private readonly sheets: [Sheet, Sheet], private readonly parts: { marks: HTMLElement; knob: HTMLElement; seam: HTMLElement; cloth: HTMLElement }) {
    for (const [i, { win }] of sheets.entries()) {
      for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const) win.addEventListener(name, () => (this.lead = i), { capture: true, passive: true });
      win.addEventListener('scroll', () => this.follow(i), { passive: true });
    }
    const { knob } = parts;
    knob.addEventListener('pointerdown', (event) => {
      knob.setPointerCapture(event.pointerId);
      parts.cloth.classList.add('is-dragged');
    });
    knob.addEventListener('pointermove', (event) => {
      if (!knob.hasPointerCapture(event.pointerId)) return;
      const box = parts.cloth.getBoundingClientRect();
      this.set(((event.clientX - box.left) / box.width) * 100);
    });
    knob.addEventListener('lostpointercapture', () => parts.cloth.classList.remove('is-dragged'));
    // Whoever holds the button for a moment before moving would drag a picture of the cloth instead.
    parts.cloth.addEventListener('dragstart', (event) => event.preventDefault());
    knob.addEventListener('keydown', (event) => {
      const to = { ArrowLeft: this.split - 4, ArrowRight: this.split + 4, Home: 0, End: 100 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      this.set(to);
    });
    this.set(100);
  }

  private set(percent: number): void {
    this.split = clamp(percent, 0, 100);
    this.parts.cloth.style.setProperty('--at', `${this.split}%`);
    this.parts.knob.setAttribute('aria-valuenow', String(Math.round(this.split)));
    this.parts.knob.setAttribute('aria-valuetext', `${Math.round(this.split)}% before, ${Math.round(100 - this.split)}% after`);
    this.place();
  }

  /** Keeps the same words level on both pages, even when one of them is longer. */
  private follow(from: number): void {
    if (this.resting) return;
    if (from === this.lead) {
      const other = this.sheets[1 - from]!.win;
      const y = this.sheets[from]!.win.scrollY;
      const middle = y + PAGE.height * 0.4;
      other.scrollTo(0, y < 4 ? 0 : y + this.match(middle, from) - middle);
    }
    this.place();
  }

  private match(y: number, from: number): number {
    if (this.pulled || this.loose) {
      const [here, there] = [from, 1 - from].map((i) => this.sheets[i]!.win.document.documentElement.scrollHeight);
      return (y / here!) * there!;
    }
    for (let i = 1; i < this.anchors.length; i++) {
      const [a0, b0] = [this.anchors[i - 1]![from]!, this.anchors[i - 1]![1 - from]!];
      const [a1, b1] = [this.anchors[i]![from]!, this.anchors[i]![1 - from]!];
      if (y <= a1) return b0 + ((y - a0) / Math.max(1, a1 - a0)) * (b1 - b0);
    }
    return y;
  }

  /** The pins go in as soon as the first copy is measured. */
  stick(pins: Pinned[]): void {
    this.spots = pins.filter((p) => p.boxes[0]).map((p, i) => ({
      id: p.id, before: p.boxes[0]!, fixed: false,
      el: h('span', { class: 'pin', style: `--turn:${i}` }, h('span', {}, '')),
    }));
    this.parts.marks.replaceChildren(...this.spots.map((s) => s.el));
    this.place();
  }

  /** Numbers the pins like the list, then draws the seam across the page. */
  show(findings: Finding[]): void {
    this.spots = findings.flatMap((f, i) => {
      const mark = f.marks.find((m) => m.view === 'phone');
      if (!mark) return [];
      const old = this.spots.find((s) => s.id === f.id);
      const el = old?.el ?? h('span', { class: 'pin' }, h('span', {}, ''));
      el.firstElementChild!.textContent = String(i + 1);
      return [{ id: f.id, el, before: mark.before, ...(mark.after ? { after: mark.after } : {}), fixed: f.state === 'fixed' }];
    });
    this.parts.marks.replaceChildren(...this.spots.map((s) => s.el));
    for (const el of this.parts.cloth.querySelectorAll<HTMLElement>('[hidden]')) el.hidden = false;
    if (calm.matches) return this.set(50);
    const start = performance.now();
    const draw = (now: number): void => {
      const t = clamp((now - start) / 1100, 0, 1);
      this.set(100 - 50 * (1 - (1 - t) ** 3));
      if (t < 1) requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  /** Shows where words were cut off while somebody pulls. The pins step aside for that time. */
  tear(pulled: boolean, before: Tear[], after: Tear[]): void {
    this.pulled = pulled;
    for (const { el } of this.tears) el.remove();
    this.tears = [before, after].flatMap((list, side) => list.map(({ box }) => ({ el: h('span', { class: 'tear' }), box, side })));
    this.parts.marks.append(...this.tears.map((t) => t.el));
    this.parts.marks.classList.toggle('is-pulled', pulled);
    this.follow(this.lead);
  }

  private place(): void {
    const [old, fresh] = [this.sheets[0].win.scrollY, this.sheets[1].win.scrollY];
    const line = (this.split / 100) * PAGE.width;
    for (const { el, box, side } of this.tears) {
      const y = box.y - (side ? fresh : old);
      const [left, right] = side ? [Math.max(line, box.x - 4), box.x + box.w + 4] : [box.x - 4, Math.min(line, box.x + box.w + 4)];
      el.hidden = right - left < 6 || y + box.h < 0 || y > PAGE.height;
      el.style.cssText = `left:calc(${Math.max(0, left)}px * var(--k));top:calc(${y - 4}px * var(--k));width:calc(${Math.min(PAGE.width, right) - Math.max(0, left)}px * var(--k));height:calc(${box.h + 8}px * var(--k))`;
    }
    const taken: [number, number][] = [];
    for (const { el, before, after, fixed } of this.spots) {
      let x = clamp(before.x + Math.min(before.w, 40) / 2, 16, PAGE.width - 16);
      const right = x > line;
      let y = Math.max(16 - (right ? fresh : old), right ? (after ?? before).y - fresh : before.y - old) + 4;
      for (let turn = 0; turn < 12 && taken.some(([a, b]) => Math.hypot(a - x, b - y) < 25); turn++) {
        x += 26;
        if (x > PAGE.width - 16) [x, y] = [16 + (turn % 3) * 8, y + 26];
      }
      taken.push([x, y]);
      el.hidden = y < -14 || y > PAGE.height + 14;
      el.style.translate = `calc(${x}px * var(--k)) calc(${y}px * var(--k))`;
      el.classList.toggle('mended', right && fixed);
    }
  }

  point(id: string): void {
    const spot = this.spots.find((s) => s.id === id);
    for (const s of this.spots) s.el.toggleAttribute('data-on', s === spot);
    if (!spot) return;
    this.lead = 0;
    this.sheets[0].win.scrollTo({ top: Math.max(0, spot.before.y - PAGE.height * 0.35), behavior: calm.matches ? 'auto' : 'smooth' });
  }
}
