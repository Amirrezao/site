import type { Pair, Report } from '@site/engine/types';
import '../styles/weave.css';
import { asset, calm } from '../config';
import type { Loom } from '../weave/loom';
import { atWork, h, s, say } from './dom';
import { play as sound } from './sound';

/** How long it takes to weave the page again, in seconds. */
const WEAVING = 2.5;
/** The middle of the bead, measured from where its thread leaves the page. */
const BEAD = { x: 77, y: 133 };

const nap = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function picture(src: string, width: number, height: number): Promise<ImageBitmap> {
  const file = await fetch(asset(src)).then((r) => r.blob());
  const whole = await createImageBitmap(file);
  const share = whole.width / width;
  return createImageBitmap(whole, 0, 0, whole.width, Math.min(whole.height, Math.round(height * share)));
}

/** A thread hangs out of the page. Whoever pulls it takes the whole page apart, and then the loom weaves it again. */
export function weavePart(report: Report, id = 'part-weave', about = 'The page comes apart the way it was found, thread by thread. Then the same threads are dyed and woven again, with every repair in place.'): HTMLElement {
  const narrow = matchMedia('(max-width: 719px)').matches;
  const pair: Pair = narrow ? report.shots.phone : report.shots.desktop;
  const { width } = pair.before;
  const height = Math.min(narrow ? 640 : 800, pair.before.height, pair.after.height);
  const image = (when: 'before' | 'after'): HTMLImageElement =>
    h('img', { class: when, src: asset(pair[when].src), width: pair[when].width, height: pair[when].height, alt: '', loading: 'lazy', decoding: 'async' });
  const cloth = h('div', { class: 'weave-cloth', style: `aspect-ratio:${width} / ${height}`, role: 'img', 'aria-label': 'The page as it was found' }, image('before'), image('after'));
  const loose = h('button', { type: 'button', class: 'loose', 'aria-label': 'Pull the loose thread' },
    s('svg', { viewBox: '0 0 120 150', width: 120, height: 150, 'aria-hidden': 'true' },
      s('path', { class: 'loose-shade', d: 'M4 6c30 4 44 18 36 40s-24 26-10 44 40 10 46 40' }), s('path', { d: 'M4 6c30 4 44 18 36 40s-24 26-10 44 40 10 46 40' })),
    h('i', { class: 'loose-bead' }));
  const number = h('b', {}, report.score.before);
  const told = h('span', {}, 'as found');
  const score = h('p', { class: 'weave-score' }, number, told);
  const again = h('button', { type: 'button', class: 'button quiet' }, 'Pull it for me');
  const el = h('section', { class: 'weave', id, 'aria-labelledby': `${id}-title`, 'data-state': 'whole' },
    h('canvas', { class: 'weave-canvas', 'aria-hidden': 'true' }),
    h('div', { class: 'wrap' },
      h('div', { class: 'section-head' },
        h('h2', { id: `${id}-title` }, 'Pull the loose thread'),
        h('p', {}, about)),
      h('div', { class: 'weave-stage', style: `--shape:${(width / height).toFixed(3)}` }, h('div', { class: 'weave-page' }, cloth, loose), h('div', { class: 'weave-side' }, score, again))));

  let ready: Promise<Loom | null> | null = null;
  let [out, busy, made] = [0, false, 0];

  /** The loom is only set up when somebody gets near it, because it needs the graphics chip. A page of another width needs another loom. */
  const prepare = (): Promise<Loom | null> => {
    if (ready && !busy && made !== cloth.clientWidth) {
      void ready.then((machine) => machine?.destroy());
      ready = null;
    }
    made = ready ? made : cloth.clientWidth;
    return (ready ??= (async () => {
      const [{ loom }, before, after] = await Promise.all([import('../weave/loom'), picture(pair.before.src, width, height), picture(pair.after.src, width, height)]);
      const [room, box] = [el.getBoundingClientRect(), cloth.getBoundingClientRect()];
      return loom({
        canvas: el.querySelector('canvas')!, width: Math.round(room.width), height: Math.round(room.height), before, after, seconds: WEAVING,
        cloth: { x: box.left - room.left, y: box.top - room.top, w: box.width, h: box.height },
      });
    })().catch(() => null));
  };

  const state = (now: 'whole' | 'apart' | 'woven'): void => void (el.dataset.state = now);
  const count = (): void => {
    const [from, to] = [report.score.before, report.score.after];
    const start = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - start) / (WEAVING * 1000)));
      number.textContent = String(Math.round(from + (to - from) * t));
      if (t < 1 && el.dataset.state === 'apart') requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const inside = (x: number, y: number): { x: number; y: number } => {
    const room = el.getBoundingClientRect();
    return { x: x - room.left, y: y - room.top };
  };
  /** Where the bead hangs when nobody holds it, inside the part. */
  const rest = (): { x: number; y: number } => {
    const room = cloth.getBoundingClientRect();
    return inside(room.right - 10 + BEAD.x, room.bottom - 26 + BEAD.y);
  };
  const holdAt = (x: number, y: number): void => {
    const home = rest();
    loose.style.translate = `${x - home.x}px ${y - home.y}px`;
  };

  /** Whatever is still on the loom comes off by itself, and then the new page goes on. The bead shows where the hand is. */
  const finish = async (machine: Loom, hand: { x: number; y: number }): Promise<void> => {
    if (busy) return;
    busy = true;
    atWork(again, true);
    const [from, start] = [out, performance.now()];
    const length = 1500 * (1 - from) + 1;
    const high = cloth.getBoundingClientRect().height * (1 - from) * 0.6;
    const reach = Math.max(0, Math.min(190, el.getBoundingClientRect().width - hand.x - 60)) * (1 - from);
    await new Promise<void>((done) => {
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / length);
        out = from + (1 - from) * t;
        // The hand goes along with the row that is coming out, and is never quite still, as hands are.
        const x = hand.x + reach * (1 - (1 - Math.min(1, t * 2.4)) ** 3) + Math.sin(now / 230) * 9;
        const y = hand.y - high * t * t * (3 - 2 * t) + Math.sin(now / 150) * 7;
        holdAt(x, y);
        machine.unravel(out, { x, y });
        if (t < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
    machine.unravel(1, null);
    // The hand stays until the last end has slipped through it.
    await nap(380);
    el.classList.remove('pulling');
    await nap(machine.settle * 1000 - 380);
    sound('sew');
    count();
    told.textContent = 'and counting';
    await machine.weave();
    state('woven');
    number.textContent = String(report.score.after);
    told.textContent = 'woven again';
    cloth.setAttribute('aria-label', 'The page with its repairs');
    say(`Woven again. The score went from ${report.score.before} to ${report.score.after}.`);
    again.textContent = 'Once more';
    atWork(again, false);
    busy = false;
    out = 0;
  };

  const wholeAgain = (machine: Loom | null): void => {
    machine?.reset();
    state('whole');
    loose.style.translate = '';
    out = 0;
    number.textContent = String(report.score.before);
    told.textContent = 'as found';
    cloth.setAttribute('aria-label', 'The page as it was found');
  };
  const byItself = async (): Promise<void> => {
    if (busy) return;
    if (calm.matches) {
      // Nothing flies about for people who asked for that. The two pages just change places.
      const woven = el.dataset.state === 'woven';
      wholeAgain(null);
      if (!woven) {
        state('woven');
        number.textContent = String(report.score.after);
        told.textContent = 'woven again';
      }
      again.textContent = woven ? 'Weave it again' : 'Show it as it was found';
      return;
    }
    atWork(again, true);
    const machine = await prepare();
    atWork(again, false);
    if (!machine) return;
    if (el.dataset.state === 'woven') {
      wholeAgain(machine);
      await nap(420);
    }
    state('apart');
    el.classList.add('pulling');
    await finish(machine, rest());
  };
  again.addEventListener('click', () => void byItself());

  // The pull: as far as the hand goes, so much of the page comes along.
  let [finger, fromX, fromY, moved] = [-1, 0, 0, false];
  loose.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || busy || calm.matches) return;
    [finger, fromX, fromY, moved] = [event.pointerId, event.clientX, event.clientY, false];
    loose.setPointerCapture(finger);
    void prepare();
  });
  loose.addEventListener('pointermove', (event) => {
    if (event.pointerId !== finger || busy) return;
    const [dx, dy] = [event.clientX - fromX, event.clientY - fromY];
    const far = Math.hypot(dx, dy);
    if (far > 5) moved = true;
    loose.style.translate = `${dx}px ${dy}px`;
    void prepare().then((machine) => {
      if (!machine || finger < 0 || busy || !moved) return;
      state('apart');
      el.classList.add('pulling');
      out = Math.max(out, Math.min(1, far / (narrow ? 260 : 460)));
      machine.unravel(out, inside(event.clientX, event.clientY));
      if (out >= 1) letGo(event.clientX, event.clientY);
    });
  });
  const letGo = (x: number, y: number): void => {
    finger = -1;
    if (moved && out > 0) void prepare().then((machine) => machine && finish(machine, inside(x, y)));
    else loose.style.translate = '';
  };
  for (const name of ['pointerup', 'pointercancel'] as const) loose.addEventListener(name, (event) => event.pointerId === finger && letGo(event.clientX, event.clientY));
  loose.addEventListener('click', () => {
    if (!moved) void byItself();
    moved = false;
  });
  if (calm.matches) again.textContent = 'Weave it again';

  const near = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    near.disconnect();
    if (!calm.matches) void prepare();
  }, { rootMargin: '300px' });
  near.observe(el);
  // When people move on, the loom gives the graphics chip back. A jump inside the same page changes nothing.
  const leave = (): void => void setTimeout(() => {
    if (el.isConnected && el.checkVisibility()) return;
    void ready?.then((machine) => machine?.destroy());
    ready = null;
    if (!el.isConnected) removeEventListener('hashchange', leave);
  }, 1500);
  addEventListener('hashchange', leave);
  return el;
}
