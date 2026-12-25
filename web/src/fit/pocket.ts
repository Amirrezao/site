/**
 * The pocket tape: a small window that stays on top of everything and measures whatever the pointer
 * is on. In browsers that have no such windows, it is a card in the corner of the page.
 */
import { measureAt, type Point, type PointFact } from '@site/engine/point';
import { h } from '../parts/dom';
import { show } from '../parts/format';
import { copyText, dress, letters } from './dress';
import pocketStyles from './pocket.css?inline';

interface SmallWindows {
  requestWindow(size: { width: number; height: number }): Promise<Window & typeof globalThis>;
}

const KINDS: Record<Point['kind'], string> = { words: 'Words', button: 'Button', field: 'Field', picture: 'Picture', box: 'Box' };
const valueOf = ({ value, unit }: PointFact): string => (typeof value === 'number' ? show(value, unit ?? 'number') : value);
const titleOf = (point: Point): string => (point.text ? `“${point.text}”` : KINDS[point.kind]);

let running: { stop(): void } | null = null;

/** Puts the tape into a window of its own. It has to be called right after somebody pressed a button. */
export async function openPocket(home: string): Promise<void> {
  running?.stop();
  const small = (window as unknown as { documentPictureInPicture?: SmallWindows }).documentPictureInPicture;
  const win = await small?.requestWindow({ width: 348, height: 500 }).catch(() => null) ?? null;

  // The tape that lies on the page itself.
  const layer = document.createElement('site-pocket-tape');
  const root = layer.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = dress(home, [pocketStyles], ':host');
  const [across, down] = [h('i', { class: 'across' }, h('b', {})), h('i', { class: 'down' }, h('b', {}))];
  const frame = h('div', { class: 'frame', hidden: true }, across, down);
  const kept = h('div', {});
  root.append(kept, frame);
  document.documentElement.append(layer);
  const taken = [letters(home)];
  if ('popover' in layer) {
    layer.popover = 'manual';
    layer.showPopover();
  }

  const now = h('div', { class: 'now' });
  const notes = h('ol', { class: 'notes' });
  const copy = h('button', { type: 'button', class: 'button', hidden: true }, 'Copy my notes');
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Put it away');
  const card = h('section', { class: 'pocket', 'aria-label': 'Pocket tape' },
    h('header', {}, h('span', { class: 'label' }, 'Site'), h('h1', {}, 'Pocket tape')),
    now, notes, h('div', { class: 'row' }, copy, close));
  const blank = (): void => now.replaceChildren(h('p', {}, 'Point at anything on the page to measure it. Click to keep a note of it.'));
  blank();

  if (win) {
    win.document.title = 'Pocket tape';
    win.document.documentElement.lang = 'en';
    win.document.adoptedStyleSheets = dress(home, [pocketStyles], ':root', win.CSSStyleSheet);
    letters(home, win.document, win.FontFace);
    win.document.body.append(card);
  } else {
    card.classList.add('in-page');
    root.append(card);
    // The card can lie on the very thing somebody wants to measure.
    const side = h('button', { type: 'button', class: 'other-side' }, 'Other side');
    side.addEventListener('click', () => card.classList.toggle('is-left'));
    card.querySelector('header')!.append(side);
  }

  let under: Point | null = null;
  const list: Point[] = [];

  const facts = (point: Point): HTMLElement => h('dl', {}, ...point.facts.flatMap((f) => [
    h('dt', {}, f.label), h('dd', { class: f.fine ? 'fine' : 'off' }, h('b', {}, valueOf(f)), h('span', {}, f.goal)),
  ]));

  const lay = (): void => {
    if (!under) return;
    const r = under.el.getBoundingClientRect();
    frame.hidden = r.width < 1;
    frame.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    // Where there is no room above or beside it, the tape lies inside.
    frame.classList.toggle('no-top', r.top < 26);
    frame.classList.toggle('no-left', r.left < 26);
    across.firstElementChild!.textContent = String(Math.round(r.width));
    down.firstElementChild!.textContent = String(Math.round(r.height));
    for (const [i, point] of list.entries()) {
      const at = point.el.getBoundingClientRect();
      (kept.children[i] as HTMLElement).style.translate = `${at.left}px ${at.top}px`;
    }
  };

  const mine = (event: Event): boolean => event.composedPath().includes(layer);
  const look = (event: PointerEvent): void => {
    const el = event.composedPath()[0];
    if (mine(event) || !(el instanceof Element) || el === under?.el) return;
    under = measureAt(el);
    now.replaceChildren(h('h2', {}, titleOf(under)), under.facts.length ? facts(under) : h('p', {}, 'There are no words in this box. The tape on the page shows its size.'));
    lay();
  };
  const keep = (event: MouseEvent): void => {
    if (mine(event)) return;
    // While the tape is out, a click takes a note and nothing else.
    event.preventDefault();
    event.stopPropagation();
    if (!under || list.some((p) => p.el === under!.el)) return;
    const point = under;
    list.push(point);
    kept.append(h('span', { class: 'kept' }, h('span', { class: `dot ${point.facts.every((f) => f.fine) ? 'fixed' : 'found'}` }, list.length)));
    const off = point.facts.filter((f) => !f.fine);
    notes.append(h('li', {}, h('b', {}, titleOf(point)), ' ', off.length ? off.map((f) => `${f.label.toLowerCase()} ${valueOf(f)}`).join(', ') : 'fits'));
    copy.hidden = false;
    lay();
  };

  copy.addEventListener('click', () => {
    const text = [location.href, '', ...list.map((p, i) => `${i + 1}. ${titleOf(p)}: ${p.facts.map((f) => `${f.label.toLowerCase()} ${valueOf(f)}${f.fine ? '' : ` (${f.goal})`}`).join(', ')}`)].join('\n');
    void copyText(text, card).then(() => (copy.textContent = 'Copied'));
    setTimeout(() => (copy.textContent = 'Copy my notes'), 2000);
  });

  let asked = 0;
  const again = (): void => {
    cancelAnimationFrame(asked);
    asked = requestAnimationFrame(lay);
  };
  const stop = (): void => {
    if (running?.stop !== stop) return;
    running = null;
    document.removeEventListener('pointermove', look, true);
    document.removeEventListener('click', keep, true);
    document.removeEventListener('scroll', again, true);
    removeEventListener('resize', again);
    layer.remove();
    for (const take of taken) take();
    win?.close();
  };
  document.addEventListener('pointermove', look, true);
  document.addEventListener('click', keep, true);
  document.addEventListener('scroll', again, true);
  addEventListener('resize', again);
  close.addEventListener('click', stop);
  win?.addEventListener('pagehide', stop);
  running = { stop };
}

export const putAway = (): void => running?.stop();
