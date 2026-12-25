/**
 * The repairs, one by one. This is the real page, taken down as it changed, and not a video: it can
 * be stopped at any repair, and turned back as well.
 */
import type { Finding, Report } from '@site/engine/types';
import { asset, calm } from '../config';
import { atWork, h, say } from './dom';
import { count, pair } from './format';
import { unpack } from './reel';
import { play as sound } from './sound';
import '../styles/repairs-film.css';

const SCREEN = { width: 390, height: 844 };
const PACE = 1700;

interface Scene {
  finding: Finding | undefined;
  /** Where the page stands at the end of this scene, in milliseconds of the film. */
  at: number;
}

export function repairsFilm(report: Report): HTMLElement | null {
  const { film } = report;
  if (!film?.ids.length) return null;
  const scenes: Scene[] = [
    { finding: undefined, at: 990 },
    ...film.ids.map((id, i) => ({ finding: report.findings.find((f) => f.id === id), at: (i + 1) * 1000 + 990 })),
  ];

  // The numbers are the same as in the list, and opinions keep their letters.
  const signs = new Map([...report.findings.filter((f) => f.by === 'check').map((f, i) => [f.id, String(i + 1)] as const), ...report.findings.filter((f) => f.by === 'eye').map((f, i) => [f.id, String.fromCharCode(65 + i)] as const)]);

  const place = h('div', { class: 'reel-page', inert: true });
  const ring = h('span', { class: 'reel-ring', hidden: true });
  const cover = h('img', { class: 'reel-cover', src: asset(report.shots.phone.before.src), alt: '', loading: 'lazy', decoding: 'async' });
  const screen = h('div', { class: 'reel-screen' }, place, ring, cover);
  const start = h('button', { type: 'button', class: 'button' }, 'Play the repairs');
  const title = h('p', { class: 'reel-title' }, 'As it was found');
  const value = h('p', { class: 'reel-value' }, `${count(film.ids.length, 'repair')}, one after the other`);
  const range = h('input', { type: 'range', class: 'tape-range', min: 0, max: film.ids.length, step: 1, value: 0, 'aria-label': 'Repairs on the page', disabled: true });
  const told = h('p', { class: 'reel-told', role: 'status' });

  let turn: ((to: number) => void) | null = null;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const rest = (): void => {
    running = false;
    clearTimeout(timer);
    start.textContent = Number(range.value) >= film.ids.length ? 'Play it again' : 'Go on';
  };
  const go = (): void => {
    running = true;
    start.textContent = 'Pause';
    const next = (): void => {
      if (!running) return;
      const now = Number(range.value);
      if (now >= film.ids.length || !place.isConnected) return rest();
      show(now + 1);
      timer = setTimeout(next, PACE);
    };
    if (Number(range.value) >= film.ids.length) show(0);
    timer = setTimeout(next, 500);
  };

  function show(n: number): void {
    range.value = String(n);
    const { finding } = scenes[n]!;
    title.replaceChildren(...(n === 0 ? ['As it was found'] : [h('span', { class: `dot ${finding?.by === 'eye' ? 'chalk' : 'fixed'}` }, signs.get(finding?.id ?? '') ?? n), ' ', finding?.title ?? 'One more repair']));
    const m = finding?.measure;
    value.replaceChildren(
      ...(m?.after !== undefined ? [h('span', { class: 'pair' }, ...pair(m.before, m.after, m.unit))] : [n === 0 ? `${count(film!.ids.length, 'repair')}, one after the other` : finding?.fix.note ?? '']),
      ...(n ? [h('span', { class: 'reel-count' }, `${n} of ${film!.ids.length}`)] : []));
    range.setAttribute('aria-valuetext', n === 0 ? 'As it was found' : `${n} of ${film!.ids.length}: ${finding?.title ?? 'one more repair'}`);
    turn?.(n);
  }

  async function open(): Promise<void> {
    atWork(start, true);
    told.textContent = 'Fetching the page.';
    const [{ Replayer }, events] = await Promise.all([import('@rrweb/replay'), unpack(asset(film!.src))]);
    const player = new Replayer(events as ConstructorParameters<typeof Replayer>[0], {
      root: place, mouseTail: false, showWarning: false, showDebug: false, triggerFocus: false, pauseAnimation: true,
      insertStyleRules: ['html { scrollbar-width: none !important; scroll-behavior: auto !important }', '*, *::before, *::after { transition: none !important; animation: none !important }'],
    });
    const frame = player.iframe;
    frame.title = 'The page while it is repaired';
    let last = 0;
    /** A page that was never made for phones takes the screen to be 980 pixels wide, until that is repaired. */
    const wide = (): number => film!.wide?.[Math.max(0, last)] ?? SCREEN.width;
    const fit = (): void => {
      frame.setAttribute('width', String(wide()));
      frame.setAttribute('height', String(Math.round((SCREEN.height * wide()) / SCREEN.width)));
      place.style.scale = String(screen.clientWidth / wide());
    };
    new ResizeObserver(fit).observe(screen);
    let rolling = 0;
    turn = (n) => {
      const y = frame.contentWindow?.scrollY ?? 0;
      const back = n < last;
      last = n;
      player.pause(scenes[n]!.at);
      fit();
      const win = frame.contentWindow!;
      // Going back builds the page again from the start, so it has to be put where it was.
      if (back) win.scrollTo(0, y);
      const box = n ? film!.boxes[n - 1] : null;
      ring.hidden = true;
      cancelAnimationFrame(rolling);
      if (n === 0) return win.scrollTo(0, 0);
      if (!box) return;
      const k = screen.clientWidth / wide();
      const high = screen.clientHeight / k;
      const tall = Math.min(box.h, high * 0.7);
      const goal = Math.max(0, Math.min(box.y + tall / 2 - high * 0.42, win.document.documentElement.scrollHeight - high));
      const from = win.scrollY;
      const began = performance.now();
      const roll = (now: number): void => {
        const t = calm.matches ? 1 : Math.min(1, (now - began) / 520);
        win.scrollTo(0, from + (goal - from) * (1 - (1 - t) ** 3));
        if (t < 1) rolling = requestAnimationFrame(roll);
        else {
          ring.hidden = false;
          ring.style.cssText = `left:${Math.max(3, (box.x - 6) * k)}px;top:${(box.y - win.scrollY - 6) * k}px;width:${Math.min(screen.clientWidth - 6, (box.w + 12) * k)}px;height:${(tall + 12) * k}px`;
          sound('sew');
        }
      };
      rolling = requestAnimationFrame(roll);
    };
    turn(0);
    await new Promise((done) => setTimeout(done, 260));
    cover.classList.add('is-gone');
    range.disabled = false;
    atWork(start, false);
    told.textContent = 'This is the page itself and not a video. Move the pin to any repair, or back again.';
  }

  start.addEventListener('click', () => {
    if (running) return rest();
    if (turn) return go();
    void open().then(go).catch((error: Error) => {
      told.textContent = `The film can’t be shown here. ${error.message}`;
      say(told.textContent);
      start.remove();
    });
  });
  range.addEventListener('input', () => {
    if (running) rest();
    show(Number(range.value));
    start.textContent = Number(range.value) >= film.ids.length ? 'Play it again' : 'Go on';
  });

  return h('section', { class: 'reel wrap', id: 'part-film', 'aria-labelledby': 'reel-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'reel-title' }, 'One repair at a time'),
      h('p', {}, 'While the agent worked, it wrote down every change to the page. Here they go on again, the most important one first.')),
    h('div', { class: 'reel-in' }, screen,
      h('div', { class: 'reel-side' }, h('div', { class: 'reel-now' }, title, value), range, h('div', { class: 'row' }, start), told)));
}
