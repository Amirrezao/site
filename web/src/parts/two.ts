/**
 * A table for two: two people look at the same report, see where the other one points, and move the
 * slider together. With a server it works between any two devices. Without one it works between two
 * windows of the same browser, which is enough to show it.
 */
import { readWord, STAMPS, type TableNews, type Word } from '@site/engine/two';
import { calm, server, site } from '../config';
import { copyButton, h, s, say } from './dom';
import { play } from './sound';
import { qr, qrPath } from './qr';
import '../styles/two.css';

interface Line {
  send(word: Word): void;
  close(): void;
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newCode = (): string => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => LETTERS[b % LETTERS.length]).join('');

const isNews = (raw: { t?: unknown }): raw is TableNews => ['seat', 'came', 'left', 'over'].includes(String(raw.t));

/** The line over the server. It comes back by itself when the connection drops. */
function socket(code: string, hear: (word: Word) => void, news: (n: TableNews | { t: 'full' }) => void): Line {
  let line: WebSocket | null = null;
  let over = false;
  let failures = 0;
  let pulse: ReturnType<typeof setInterval> | undefined;
  const open = (): void => {
    line = new WebSocket(`${server.replace(/^http/, 'ws')}/tables/${code}`);
    line.onopen = () => {
      failures = 0;
      clearInterval(pulse);
      pulse = setInterval(() => line?.readyState === 1 && line.send('ping'), 25_000);
    };
    line.onmessage = ({ data }: MessageEvent<string>) => {
      if (data === 'pong') return;
      const raw = JSON.parse(data) as { t?: unknown };
      if (isNews(raw)) {
        if (raw.t === 'over') over = true;
        return news(raw);
      }
      const word = readWord(data);
      if (word) hear(word);
    };
    line.onclose = () => {
      clearInterval(pulse);
      if (over) return;
      // Browsers don't say why a table can't be joined. After a few tries it is most likely taken.
      if (++failures > 4) {
        over = true;
        return news({ t: 'full' });
      }
      setTimeout(open, 700 * failures);
    };
  };
  open();
  return {
    send: (word) => { if (line?.readyState === 1) line.send(JSON.stringify(word)); },
    close: () => {
      over = true;
      clearInterval(pulse);
      line?.close(1000);
    },
  };
}

/** The line between two windows of one browser. The first two that find each other keep the table for themselves. */
function channel(code: string, hear: (word: Word) => void, news: (n: TableNews | { t: 'full' }) => void): Line {
  const line = new BroadcastChannel(`site-table-${code}`);
  const me = newCode();
  let other = '';
  const post = (text: object): void => line.postMessage({ from: me, to: other, ...text });
  line.onmessage = ({ data }: MessageEvent<{ from: string; to: string; hi?: boolean; here?: boolean; bye?: boolean; word?: string }>) => {
    if (data.to && data.to !== me) return;
    if ((data.hi || data.here) && !other) {
      other = data.from;
      if (data.hi) post({ here: true });
      return news({ t: 'came' });
    }
    if (data.from !== other) return;
    if (data.bye) {
      other = '';
      return news({ t: 'left' });
    }
    const word = data.word ? readWord(data.word) : null;
    if (word) hear(word);
  };
  const leave = (): void => post({ bye: true });
  addEventListener('pagehide', leave);
  queueMicrotask(() => {
    news({ t: 'seat', ms: 30 * 60_000, both: false });
    post({ hi: true });
  });
  return {
    send: (word) => post({ word: JSON.stringify(word) }),
    close: () => {
      leave();
      removeEventListener('pagehide', leave);
      line.close();
    },
  };
}

/** The things on a report that both people can find again, from the smallest to the largest. */
const PLACES = 'li[data-id], .sheet, section[id], .again, .report-head';

function nameOf(root: HTMLElement, el: Element): string {
  if (el.matches('.sheet')) return `sheet:${[...root.querySelectorAll('.sheet')].indexOf(el)}`;
  if (el instanceof HTMLElement && el.dataset.id) return `pin:${el.dataset.id}`;
  return el.id ? `part:${el.id}` : el.matches('.again') ? 'other:again' : 'other:report-head';
}

function find(root: HTMLElement, place: string): HTMLElement | null {
  const [kind = '', name = ''] = place.split(/:(.*)/s);
  if (kind === 'sheet') return root.querySelectorAll<HTMLElement>('.sheet')[Number(name)] ?? null;
  if (kind === 'pin') return root.querySelector(`li[data-id="${CSS.escape(name)}"]`);
  return root.querySelector(kind === 'part' ? `#${CSS.escape(name)}` : `.${CSS.escape(name)}`);
}

/** The sliders, drawers and buttons that move for both. Buttons that make or copy something stay everybody's own. */
const MOVES = { input: 'input', details: 'details', button: '[aria-expanded]', frame: '.frame' } as const;

const thimble = (): SVGElement => s('svg', { viewBox: '0 0 34 42', width: 34, height: 42, 'aria-hidden': 'true' },
  s('defs', {}, s('linearGradient', { id: 'thimble-metal' }, s('stop', { offset: 0, 'stop-color': '#7d889f' }), s('stop', { offset: 0.35, 'stop-color': '#f4f6fa' }), s('stop', { offset: 0.7, 'stop-color': '#aab4c6' }), s('stop', { offset: 1, 'stop-color': '#667189' }))),
  s('path', { d: 'M7 9C8 2 26 2 27 9l4 25c.4 5-28.4 5-28 0z', fill: 'url(#thimble-metal)', stroke: '#1b2340', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
  s('path', { d: 'M4.4 31c5 3 20 3 25.2 0', fill: 'none', stroke: '#1b2340', 'stroke-width': 1.4 }),
  s('path', { d: 'M12 11h.01M17 10h.01M22 11h.01M10.5 16h.01M15 15.5h.01M19.5 15.5h.01M24 16h.01M10 21h.01M14.6 21h.01M19.4 21h.01M24.5 21h.01M9.5 26h.01M14.5 26.5h.01M20 26.5h.01M25 26h.01', stroke: '#4a5573', 'stroke-width': 2.1, 'stroke-linecap': 'round' }));

interface Mark {
  el: HTMLElement;
  place: string;
  x: number;
  y: number;
}

/** Sits down at a table. The result stands up again. */
export function sit(view: HTMLElement, code: string, address: string, first: boolean): () => void {
  const root = view.querySelector<HTMLElement>('.report')!;
  const cursor = h('div', { class: 'two-cursor', hidden: true }, thimble(), h('span', {}, first ? 'Your guest' : 'Your host'));
  const layer = h('div', { class: 'two-layer', 'aria-hidden': 'true' }, cursor);
  const told = h('p', { class: 'two-told', role: 'status' }, 'Getting a table.');
  const tools = h('div', { class: 'two-tools' });
  const card = h('details', { class: 'two-card', open: true }, h('summary', {}, 'Table for two', h('span', {}, '')), told, tools);
  const short = card.querySelector('summary span')!;
  view.append(layer, card);

  let both = false;
  let until = 0;
  let armed = -1;
  let quiet = false;
  const marks: Mark[] = [];
  const goal = { place: '', x: 0, y: 0 };
  const now = { x: 0, y: 0 };

  const leave = h('button', { type: 'button', class: 'two-leave' }, 'Leave the table');
  const go = h('button', { type: 'button', class: 'button quiet' }, 'Go to them');
  go.addEventListener('click', () => find(root, goal.place)?.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }));
  const stamps = STAMPS.map((text, i) => {
    const button = h('button', { type: 'button', class: 'stamp', 'data-stamp': i, 'aria-pressed': 'false' }, text);
    button.addEventListener('click', () => arm(armed === i ? -1 : i));
    return button;
  });
  const arm = (i: number): void => {
    armed = i;
    for (const [n, b] of stamps.entries()) b.setAttribute('aria-pressed', String(n === i));
    root.classList.toggle('is-stamping', i >= 0);
    hint.textContent = i >= 0 ? 'Now click on the report to put it there.' : 'Take a stamp and put it on the report.';
  };
  const hint = h('p', { class: 'two-hint' });

  const minutes = (): string => {
    const left = Math.max(1, Math.round((until - Date.now()) / 60_000));
    return `${left} ${left === 1 ? 'minute' : 'minutes'} left.`;
  };
  function lay(): void {
    short.textContent = both ? 'both here' : 'waiting';
    // On a phone the card would lie on the very thing the two want to look at.
    card.open = !both || !matchMedia('(max-width: 619px)').matches;
    if (both) {
      told.textContent = `You are both here. ${minutes()}`;
      arm(armed);
      tools.replaceChildren(h('div', { class: 'two-stamps' }, ...stamps), hint, h('div', { class: 'row' }, go, leave));
    } else {
      cursor.hidden = true;
      const grid = qr(address);
      told.textContent = first ? 'Send this link to somebody. It is for one person, and the table is cleared after half an hour.' : 'Nobody else is here right now. Leave this page open, or send the link again.';
      tools.replaceChildren(
        ...(grid && server ? [s('svg', { class: 'two-code', viewBox: `0 0 ${grid.length} ${grid.length}`, role: 'img', 'aria-label': 'A code that opens the same table on a phone' }, s('path', { d: qrPath(grid) }))] : []),
        ...(server ? [] : [h('p', { class: 'two-hint' }, `${site.name} has no server here, so this works between two windows on the same computer.`)]),
        h('div', { class: 'row' }, copyButton('Copy the link', () => address), leave));
    }
  }

  const line = (server ? socket : channel)(code, hear, (news) => {
    if (news.t === 'seat') {
      until = Date.now() + news.ms;
      both = news.both;
    } else if (news.t === 'came') {
      both = true;
      say('Somebody sat down at your table.');
      play('done');
    } else if (news.t === 'left') {
      both = false;
      say('The other person left.');
    } else {
      told.textContent = news.t === 'full' ? 'This table is taken, or it was cleared away. Set a new one from any report.' : 'Half an hour is over, and the table was cleared. You can set a new one.';
      cursor.hidden = true;
      return tools.replaceChildren(h('div', { class: 'row' }, leave));
    }
    lay();
  });

  function hear(word: Word): void {
    if (word.t === 'at') {
      const jump = goal.place !== word.p || cursor.hidden;
      Object.assign(goal, { place: word.p, x: word.x, y: word.y });
      if (jump) Object.assign(now, { x: word.x, y: word.y });
      cursor.hidden = false;
    } else if (word.t === 'off') cursor.hidden = true;
    else if (word.t === 'stamp') stamp(word.p, word.x, word.y, word.s);
    else move(word);
  }

  /** Does here what the other one did there. */
  function move({ k, n, v }: Word & { t: 'set' }): void {
    const el = root.querySelectorAll<HTMLElement>(MOVES[k])[n];
    if (!el) return;
    quiet = true;
    if (el instanceof HTMLInputElement) {
      if (el.type === 'radio' || el.type === 'checkbox') {
        el.checked = v === 'on';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } else if (el instanceof HTMLDetailsElement) el.open = v === 'on';
    else if (k === 'frame') el.scrollTop = Number(v) * (el.scrollHeight - el.clientHeight);
    else if (el.getAttribute('aria-expanded') !== String(v === 'on')) el.click();
    // Scrolling and opening report back a moment later, and that echo is not news.
    setTimeout(() => (quiet = false), k === 'frame' || k === 'button' ? 180 : 30);
  }

  function stamp(place: string, x: number, y: number, kind: number): void {
    const el = h('span', { class: 'stamp on-page', 'data-stamp': kind, style: `--tilt:${((x * 97 + y * 31) % 14) - 7}deg` }, STAMPS[kind]);
    layer.append(el);
    marks.push({ el, place, x, y });
    if (marks.length > 40) marks.shift()!.el.remove();
    play('pin');
  }

  const where = (event: PointerEvent | MouseEvent): { p: string; x: number; y: number } | null => {
    const el = (event.target as Element).closest?.(PLACES);
    if (!el || !root.contains(el)) return null;
    const box = el.getBoundingClientRect();
    return { p: nameOf(root, el), x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  };

  let sent = 0;
  const point = (event: PointerEvent): void => {
    if (!both || performance.now() - sent < 50) return;
    const at = where(event);
    if (!at) return;
    sent = performance.now();
    line.send({ t: 'at', ...at });
  };
  const put = (event: MouseEvent): void => {
    if (armed < 0) return;
    const at = where(event);
    if (!at) return;
    event.preventDefault();
    event.stopPropagation();
    stamp(at.p, at.x, at.y, armed);
    line.send({ t: 'stamp', ...at, s: armed });
    arm(-1);
  };
  const tell = (k: keyof typeof MOVES, el: Element, v: string): void => {
    if (!both || quiet) return;
    const n = [...root.querySelectorAll(MOVES[k])].indexOf(el);
    if (n >= 0) line.send({ t: 'set', k, n, v });
  };
  const inputs = (event: Event): void => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement)) return;
    const pick = el.type === 'radio' || el.type === 'checkbox';
    if (pick === (event.type === 'change')) tell('input', el, pick ? (el.checked ? 'on' : 'off') : el.value);
  };
  const slides = (event: Event): void => {
    const el = (event.target as Element).querySelector('input[type="range"]');
    if (el) tell('input', el, (el as HTMLInputElement).value);
  };
  const opens = (event: Event): void => {
    if (event.target instanceof HTMLDetailsElement) tell('details', event.target, event.target.open ? 'on' : 'off');
  };
  const presses = (event: Event): void => {
    const el = (event.target as Element).closest?.('[aria-expanded]');
    if (el) queueMicrotask(() => tell('button', el, el.getAttribute('aria-expanded') === 'true' ? 'on' : 'off'));
  };
  let rolled = 0;
  const rolls = (event: Event): void => {
    const el = event.target;
    if (!(el instanceof HTMLElement) || !el.matches('.frame') || performance.now() - rolled < 60) return;
    rolled = performance.now();
    tell('frame', el, (el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)).toFixed(4));
  };
  const away = (): void => { if (both) line.send({ t: 'off' }); };

  const life = new AbortController();
  const { signal } = life;
  root.addEventListener('pointermove', point, { signal, passive: true });
  root.addEventListener('pointerdown', point, { signal, passive: true });
  root.addEventListener('pointerleave', away, { signal });
  root.addEventListener('click', put, { signal, capture: true });
  root.addEventListener('click', presses, { signal });
  root.addEventListener('slide', slides, { signal });
  for (const name of ['input', 'change']) root.addEventListener(name, inputs, { signal });
  root.addEventListener('toggle', opens, { signal, capture: true });
  root.addEventListener('scroll', rolls, { signal, capture: true, passive: true });
  addEventListener('keydown', (event) => { if (event.key === 'Escape' && armed >= 0) arm(-1); }, { signal });

  /** Keeps the thimble and the stamps where they belong while either of the two scrolls. */
  let frame = 0;
  const draw = (): void => {
    frame = requestAnimationFrame(draw);
    const ease = calm.matches ? 1 : 0.32;
    now.x += (goal.x - now.x) * ease;
    now.y += (goal.y - now.y) * ease;
    for (const { el, place, x, y } of [...(cursor.hidden ? [] : [{ el: cursor, place: goal.place, x: now.x, y: now.y }]), ...marks]) {
      const target = find(root, place);
      const box = target?.getBoundingClientRect();
      const px = box ? box.left + x * box.width : -99;
      const py = box ? box.top + y * box.height : -99;
      const window = target?.closest('.frame')?.getBoundingClientRect();
      const seen = !!box && box.width > 0 && (!window || (py > window.top - 6 && py < window.bottom + 6));
      el.classList.toggle('is-away', !seen);
      el.style.translate = `${px}px ${py}px`;
    }
  };
  draw();
  const clock = setInterval(() => { if (both) told.textContent = `You are both here. ${minutes()}`; }, 30_000);

  const stand = (): void => {
    life.abort();
    cancelAnimationFrame(frame);
    clearInterval(clock);
    line.close();
    layer.remove();
    card.remove();
    root.classList.remove('is-stamping');
  };
  leave.addEventListener('click', () => {
    stand();
    history.replaceState(null, '', location.hash.replace(/^#two-[^-]+-/, '#'));
  });
  lay();
  return stand;
}
