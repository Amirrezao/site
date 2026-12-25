import type { BarView, Box, Pair, View } from '@site/engine/types';
import { asset } from '../config';
import { clamp, h } from './dom';

export interface Pin {
  id: string;
  /** What is written on the head: a number for something measured, a letter for an opinion. */
  sign: string;
  chalk?: boolean;
  label: string;
  view: View;
  before: Box;
  after?: Box;
  mended: boolean;
}

interface Options {
  /** Shows the page inside a frame of this height that scrolls. Without it the page is cropped by CSS. */
  scrolls?: boolean;
  /** Where the split starts, in percent. */
  split?: number;
  label: string;
  eager?: boolean;
  onPin?: (id: string) => void;
}

/**
 * Two versions of one page on top of each other. The split moves sideways, and both versions
 * stay in step: scrolling keeps the same words level, even when the repaired page is longer.
 */
export class Compare {
  readonly el: HTMLElement;
  readonly range: HTMLInputElement;
  private readonly frame: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly before: HTMLImageElement;
  private readonly after: HTMLImageElement;
  private readonly layer: HTMLElement;
  private readonly was: HTMLElement;
  private readonly is: HTMLElement;
  private readonly halves: { before: HTMLElement; after: HTMLElement };
  private bar: HTMLElement | null = null;
  private pair: Pair | null = null;
  private pins: { pin: Pin; el: HTMLElement; x: number }[] = [];
  private waiting = 0;

  constructor(private readonly options: Options) {
    const loading = options.eager ? 'eager' : 'lazy';
    this.before = h('img', { alt: '', decoding: 'async', loading });
    this.after = h('img', { alt: '', class: 'after', decoding: 'async', loading });
    this.layer = h('div', { class: 'pins' });
    this.was = h('div', { class: 'outline', hidden: true });
    this.is = h('div', { class: 'outline', hidden: true });
    this.halves = {
      before: h('div', { class: 'half before', 'aria-hidden': 'true' }, this.was),
      after: h('div', { class: 'half after', 'aria-hidden': 'true' }, this.is),
    };
    this.sheet = h('div', { class: 'sheet' }, this.before, this.after, this.halves.before, this.halves.after, this.layer);
    this.frame = h('div', { class: 'frame', ...(options.scrolls ? { tabindex: 0, role: 'group', 'aria-label': `${options.label}. Scroll to see the whole page` } : {}) }, this.sheet);
    this.range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: options.split ?? 50, 'aria-label': `${options.label}: slide between before and after` });
    this.el = h('div', { class: `compare${options.scrolls ? ' scrolls' : ''}` },
      this.frame,
      h('div', { class: 'split', 'aria-hidden': 'true' }, h('span', { class: 'knob' })),
      h('span', { class: 'side before', 'aria-hidden': 'true' }, 'Before'),
      h('span', { class: 'side after', 'aria-hidden': 'true' }, 'After'),
      this.range);
    this.range.addEventListener('input', () => this.set(Number(this.range.value)));
    this.frame.addEventListener('scroll', () => this.keepLevel(), { passive: true });
    this.drag();
    new ResizeObserver(() => this.place()).observe(this.frame);
    this.set(options.split ?? 50);
  }

  /** The split follows the pointer anywhere on the picture, but a vertical swipe still scrolls. */
  private drag(): void {
    let id = -1;
    const move = (event: PointerEvent): void => {
      const box = this.el.getBoundingClientRect();
      this.set(((event.clientX - box.left) / box.width) * 100);
      this.el.dispatchEvent(new CustomEvent('slide', { bubbles: true }));
    };
    this.el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as Element).closest('.pin')) return;
      id = event.pointerId;
      if (event.pointerType === 'mouse') {
        event.preventDefault();
        this.el.setPointerCapture(id);
        move(event);
      }
    });
    this.el.addEventListener('pointermove', (event) => {
      if (event.pointerId === id) move(event);
    });
    for (const name of ['pointerup', 'pointercancel'] as const) this.el.addEventListener(name, () => (id = -1));
  }

  load(pair: Pair): void {
    this.pair = pair;
    for (const [img, shot] of [[this.before, pair.before], [this.after, pair.after]] as const) {
      img.width = shot.width;
      img.height = shot.height;
      img.src = asset(shot.src);
    }
    this.sheet.style.aspectRatio = `${pair.before.width} / ${pair.before.height}`;
    this.was.hidden = this.is.hidden = true;
    this.frame.scrollTop = 0;
    this.place();
  }

  setPins(pins: Pin[]): void {
    this.pins = pins.map((pin) => {
      const head = h('span', {}, pin.sign);
      const { onPin } = this.options;
      const look = `pin${pin.chalk ? ' chalked' : ''}`;
      if (!onPin) return { pin, el: h('span', { class: look, 'data-id': pin.id, 'aria-hidden': 'true' }, head), x: 0 };
      // The list next to the page has a button for each of these, so the Tab key can pass them by.
      const el = h('button', { type: 'button', class: look, 'data-id': pin.id, tabindex: -1, 'aria-label': `${pin.sign}. ${pin.label}` }, head);
      el.addEventListener('click', () => onPin(pin.id));
      return { pin, el, x: 0 };
    });
    this.layer.replaceChildren(...this.pins.map((p) => p.el));
    this.place();
  }

  /** Dashed lines around the places that tore, in pixels of the first picture. */
  markTears(boxes: Box[]): void {
    const { width, height } = this.pair!.before;
    const share = (value: number, of: number): string => `${(value / of) * 100}%`;
    this.halves.before.append(...boxes.map((b) => h('i', {
      class: 'torn-spot', style: `left:${share(b.x - 6, width)};top:${share(b.y - 6, height)};width:${share(b.w + 12, width)};height:${share(b.h + 12, height)}`,
    })));
  }

  /** Lays something over each version, such as frames where the photos should be. */
  cover(over: { before: HTMLElement[]; after: HTMLElement[] } | null): void {
    for (const when of ['before', 'after'] as const) {
      const half = this.halves[when];
      half.querySelector('.covers')?.remove();
      if (over) half.prepend(h('div', { class: 'covers' }, ...over[when]));
    }
  }

  /** The links that stay at the bottom of the screen, however far somebody scrolls. */
  hold(bar: BarView | null): void {
    this.bar?.remove();
    this.bar = bar && h('div', { class: 'held', 'aria-hidden': 'true' },
      h('div', { class: 'thumb-bar', style: `--ground:${bar.ground};--ink:${bar.ink};--round:${bar.round}` }, ...bar.items.map((i) => h('span', {}, i.text))));
    if (this.bar) this.frame.after(this.bar);
  }

  set(percent: number): void {
    const at = clamp(percent, 0, 100);
    this.range.value = String(Math.round(at));
    this.range.setAttribute('aria-valuetext', `${Math.round(at)}% before, ${Math.round(100 - at)}% after`);
    this.el.style.setProperty('--at', `${at}%`);
    const split = (at / 100) * this.frame.clientWidth;
    for (const { pin, el, x } of this.pins) el.classList.toggle('mended', pin.mended && x > split);
  }

  get at(): number {
    return Number(this.range.value);
  }

  private get scale(): number {
    return this.pair ? this.frame.clientWidth / this.pair.before.width : 1;
  }

  /** Where a height on the old page is found on the new one. */
  private match(y: number): number {
    const list = this.pair?.anchors ?? [];
    for (let i = 1; i < list.length; i++) {
      const [b0, a0] = list[i - 1]!;
      const [b1, a1] = list[i]!;
      if (y <= b1) return a0 + ((y - b0) / Math.max(1, b1 - b0)) * (a1 - a0);
    }
    return y;
  }

  private keepLevel(): void {
    if (this.waiting) return;
    this.waiting = requestAnimationFrame(() => {
      this.waiting = 0;
      const middle = (this.frame.scrollTop + this.frame.clientHeight * 0.4) / this.scale;
      // At the very top both pages start together; from there the shift eases in.
      const ease = clamp(this.frame.scrollTop / 80, 0, 1);
      this.sheet.style.setProperty('--shift', `${(middle - this.match(middle)) * this.scale * ease}px`);
    });
  }

  private place(): void {
    const k = this.scale;
    const taken: { x: number; y: number }[] = [];
    for (const entry of this.pins) {
      const { pin, el } = entry;
      const width = this.frame.clientWidth;
      let x = clamp((pin.before.x + Math.min(pin.before.w, 40) * 0.5) * k, 18, width - 18);
      let y = Math.max(22, pin.before.y * k + 2);
      // Pins that would sit on top of each other step aside.
      for (let turn = 0; turn < 14 && taken.some((t) => Math.hypot(t.x - x, t.y - y) < 27); turn++) {
        x += 28;
        if (x > width - 18) {
          x = 18 + (turn % 3) * 9;
          y += 28;
        }
      }
      taken.push({ x, y });
      entry.x = x;
      el.style.translate = `${x}px ${y}px`;
    }
    this.keepLevel();
    this.set(this.at);
  }

  /** Brings one element into view, with a stitched line around the old one and the new one. */
  point(pin: Pin | undefined, calm: boolean): void {
    for (const p of this.pins) p.el.toggleAttribute('data-on', p.pin.id === pin?.id);
    const k = this.scale;
    for (const [line, box] of [[this.was, pin?.before], [this.is, pin?.after ?? pin?.before]] as const) {
      line.hidden = !box;
      if (box) line.style.cssText = `left:${box.x * k - 5}px;top:${box.y * k - 5}px;width:${box.w * k + 10}px;height:${Math.min(box.h * k, 900) + 10}px`;
    }
    if (pin) this.frame.scrollTo({ top: Math.max(0, pin.before.y * k - this.frame.clientHeight * 0.3), behavior: calm ? 'auto' : 'smooth' });
  }
}
