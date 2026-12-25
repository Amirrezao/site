import type { Change, LiveProbe, LiveReading, LiveRule } from '@site/engine/probe';
import type { Box } from '@site/engine/types';
import { calm } from '../config';
import { h, say } from '../parts/dom';
import { show } from '../parts/format';
import { play } from '../parts/sound';
import { LivingCloth } from './cloth';
import { Needlework } from './needlework';
import { poster, SHOP, shopPage } from './shop';

export type State = 'whole' | 'broken' | 'mending' | 'mended';

interface Spot {
  /** What the switch says. */
  name: string;
  /** What is being measured. */
  label: string;
  /** Where the pin goes in, in pixels of the shop. The folds in the cloth were made for these places. */
  pin: { x: number; y: number };
  /** Words for people who can't see it happen. */
  broke: string;
  mended: string;
}

export const SPOTS: Record<LiveRule, Spot> = {
  'heavy-pictures': {
    name: 'Heavy photo', label: 'Photo', pin: { x: 330, y: 74 },
    broke: 'The photo is now far too heavy', mended: 'The photo was saved again at the right size',
  },
  contrast: {
    name: 'Pale text', label: 'Contrast', pin: { x: 322, y: 262 },
    broke: 'The text has faded', mended: 'The text has a deeper colour',
  },
  'tap-small': {
    name: 'Tiny button', label: 'Button', pin: { x: 202, y: 398 },
    broke: 'The button has shrunk', mended: 'The button is as tall as a fingertip',
  },
  label: {
    name: 'Lost label', label: 'Field', pin: { x: 334, y: 466 },
    broke: 'The field has lost its name', mended: 'The field has a name again',
  },
  'phone-far': {
    name: 'Hidden number', label: 'Phone number', pin: { x: 208, y: 556 },
    broke: 'The call button came off. To find the number, a customer has to scroll', mended: 'There is a call button under the thumb again',
  },
};

export const KINDS = Object.keys(SPOTS) as LiveRule[];

export function wording(kind: LiveRule, reading: LiveReading): string {
  if (kind === 'contrast') return show(reading.value, 'ratio');
  if (kind === 'tap-small') return show(reading.value, 'px');
  if (kind === 'heavy-pictures') return show(reading.value, 'bytes');
  if (kind === 'phone-far') return reading.value ? show(reading.value, 'screens') : reading.taps ? '1 tap' : 'By hand';
  return reading.name || 'No name';
}

/** What a screen reader says when somebody lands on the field. */
const spoken = (name: string): string => (name === 'No name' ? 'Edit text, blank' : `${name}, edit text`);

export interface Change4 {
  kind: LiveRule;
  state: State;
  /** The newest value and the one before it. */
  now: string;
  was?: string;
}

/** What was measured before and after the last repair of one spot. */
export interface Repair {
  before: string;
  after: string;
  /** Milliseconds from the break to the last measurement. */
  took: number;
}

/** Room around the cloth for the needle, in pixels of the shop. */
const MARGIN = { x: 130, y: 60 };
const BASE = './table/';

/** Milliseconds for every part of a repair at normal pace. */
const TIME = { look: 420, pin: 300, plan: 240, baste: 280, settle: 260, sew: 640, walk: 1250, back: 430 };

/** Where the call button sits, and where its pin goes in once it is sewn on. In pixels of the shop. */
const BAR = { x: 4, y: 532, w: 352, h: 64 };
const BAR_PIN = { x: 322, y: 560 };

/**
 * The cutting table on the first page: a live page printed on cloth. Whatever is broken gets
 * found, repaired and measured again by the same code that reviews real websites.
 */
export class Table {
  readonly el: HTMLElement;
  readonly repairs = new Map<LiveRule, Repair>();
  /** How fast the needle works. 1 is a pace people can follow. */
  pace = 1;
  onChange: (change: Change4) => void = () => undefined;
  /** Somebody goes looking for the phone number, down the page. */
  onWalk: () => void = () => undefined;
  onIdle: () => void = () => undefined;
  /** Milliseconds the engine itself needed for the last repair, without any sewing. */
  work = 0;

  private readonly frame = h('iframe', { class: 'cloth-page', title: 'A small made-up flower shop', tabindex: -1, scrolling: 'no' });
  private readonly canvas = h('canvas', { class: 'cloth-work', 'aria-hidden': 'true' });
  private readonly marks = h('div', { class: 'cloth-marks', 'aria-hidden': 'true' });
  private readonly folds = new Map<LiveRule, HTMLElement>();
  private readonly pins = new Map<LiveRule, HTMLElement>();
  private readonly needle = new Needlework(this.canvas, MARGIN);
  private readonly states = new Map<LiveRule, State>(KINDS.map((k) => [k, 'whole']));
  private readonly kept = new Map<LiveRule, Change[]>();
  private readonly since = new Map<LiveRule, number>();
  private queue: LiveRule[] = [];
  private busy = false;
  private probe: LiveProbe | null = null;
  private heavy: string | null = null;
  private light = '';
  private name: { el: HTMLElement; before: Node } | null = null;
  /** Only in browsers that can draw a live page onto a surface. */
  private living: LivingCloth | null = null;

  constructor(cloth: HTMLElement) {
    this.el = cloth;
    for (const kind of KINDS) {
      const { x, y } = SPOTS[kind].pin;
      const fold = h('div', { class: 'cloth-fold', style: `--x:${((x + 55) / 470) * 100}%;--y:${((y + 55) / 710) * 100}%` });
      this.folds.set(kind, fold);
    }
    this.canvas.style.cssText = `left:${(-MARGIN.x / SHOP.width) * 100}%;top:${(-MARGIN.y / SHOP.height) * 100}%;width:${((SHOP.width + 2 * MARGIN.x) / SHOP.width) * 100}%;height:${((SHOP.height + 2 * MARGIN.y) / SHOP.height) * 100}%`;
    cloth.append(...this.folds.values(), this.frame, this.canvas, this.marks);
    if (LivingCloth.able()) {
      this.living = new LivingCloth(cloth, this.frame, KINDS.map((k) => SPOTS[k].pin));
      this.canvas.before(this.living.canvas);
      this.needle.onStitch = (x, y) => this.living!.push(x, y, 46, 11);
    }
    new ResizeObserver(() => this.fit()).observe(cloth);
    this.fit();
  }

  private get scale(): number {
    return this.el.clientWidth / SHOP.width;
  }

  private fit(): void {
    this.el.style.setProperty('--k', String(this.scale));
    this.needle.resize(this.scale);
    this.living?.resize(this.scale);
  }

  /** Opens the shop, brings in the engine and takes the first measurements. */
  async open(): Promise<Map<LiveRule, LiveReading>> {
    const loaded = new Promise<void>((done) => this.frame.addEventListener('load', () => done(), { once: true }));
    this.frame.srcdoc = shopPage(document.baseURI);
    const [{ LIVE }] = await Promise.all([import('@site/engine/live'), loaded, this.needle.load(BASE).catch(() => undefined)]);
    const page = this.page;
    const script = page.createElement('script');
    script.textContent = LIVE;
    page.head.append(script);
    this.probe = (this.frame.contentWindow as unknown as { __live: LiveProbe }).__live;
    await page.fonts.ready;
    await this.photo.decode().catch(() => undefined);
    this.light = this.photo.getAttribute('src')!;
    page.addEventListener('click', (event) => {
      const at = (event.target as Element).closest<HTMLElement>('[data-break]');
      if (at) this.toggle(at.dataset.break as LiveRule);
    });
    page.addEventListener('pointerdown', (event) => event.preventDefault());
    if (this.living) {
      page.addEventListener('pointerdown', (event) => this.living!.push(event.clientX, event.clientY, -420, 17));
      page.addEventListener('pointermove', (event) => this.living!.stroke(event.clientX, event.clientY, event.movementX, event.movementY));
      await this.living.weave(BASE).catch(() => undefined);
    }
    await this.unfolded();
    this.lay();
    const readings = new Map<LiveRule, LiveReading>();
    for (const kind of KINDS) readings.set(kind, await this.measure(kind));
    return readings;
  }

  /** While a report is open the table is folded away, and nothing on it has a size. Then the job waits and starts again. */
  private async steady<T>(job: () => Promise<T>): Promise<T> {
    for (;;) {
      await this.unfolded();
      try {
        const result = await job();
        if (this.el.clientWidth) return result;
      } catch (error) {
        if (this.el.clientWidth) throw error;
      }
    }
  }

  private measure(kind: LiveRule): Promise<LiveReading> {
    return this.steady(() => this.probe!.read(kind));
  }

  private unfolded(): Promise<void> {
    if (this.el.clientWidth) return Promise.resolve();
    return new Promise((done) => {
      const watch = new ResizeObserver(() => {
        if (!this.el.clientWidth) return;
        watch.disconnect();
        done();
      });
      watch.observe(this.el);
    });
  }

  /** Where the needle waits: beside the cloth when there is room, on its hem when there is not. */
  lay(): void {
    const spool = this.el.querySelector<HTMLElement>('.cloth-spool');
    const beside = Boolean(spool?.offsetWidth);
    const rest = beside ? { x: -40, y: 452, angle: -1.3 } : { x: 236, y: 584, angle: -0.2 };
    // The thread comes off the spool, wherever that lies on this screen.
    const tie = beside
      ? { x: (spool!.offsetLeft + spool!.offsetWidth * 0.64) / this.scale, y: (spool!.offsetTop + spool!.offsetHeight * 0.36) / this.scale }
      : { x: 60, y: 598 };
    this.needle.home = tie;
    this.needle.lay(rest, tie);
  }

  private get page(): Document {
    return this.frame.contentDocument!;
  }

  private get photo(): HTMLImageElement {
    return this.page.querySelector('.photo img')!;
  }

  /** One big wave through the whole cloth. */
  shake(): void {
    this.living?.push(SHOP.width / 2, SHOP.height / 2, 2400, 46);
  }

  state(kind: LiveRule): State {
    return this.states.get(kind)!;
  }

  get broken(): number {
    return KINDS.filter((k) => this.state(k) === 'broken' || this.state(k) === 'mending').length;
  }

  toggle(kind: LiveRule): void {
    if (this.state(kind) === 'broken') this.heal(kind);
    else if (this.state(kind) !== 'mending') void this.break(kind);
  }

  private set(kind: LiveRule, state: State, now: string, was?: string): void {
    this.states.set(kind, state);
    this.folds.get(kind)!.classList.toggle('is-pulled', state === 'broken' || state === 'mending');
    this.living?.pull(KINDS.indexOf(kind), state === 'broken' || state === 'mending');
    this.onChange({ kind, state, now, ...(was === undefined ? {} : { was }) });
  }

  /** Breaks one thing. The damage is real: other colours, other sizes, another file. */
  async break(kind: LiveRule): Promise<void> {
    if (!this.probe || this.broken === KINDS.length) return;
    const state = this.state(kind);
    if (state === 'broken' || state === 'mending') return;
    this.since.set(kind, performance.now());
    this.states.set(kind, 'broken');
    this.needle.tear(kind);
    if (kind === 'phone-far') this.drop(state === 'mended');
    this.kept.delete(kind);
    this.probe.apply([...this.kept.values()].flat());
    if (kind === 'contrast') this.page.documentElement.classList.add('pale');
    if (kind === 'tap-small') this.page.documentElement.classList.add('small');
    if (kind === 'label') this.hideName();
    if (kind === 'phone-far') this.page.documentElement.classList.add('lost');
    this.set(kind, 'broken', kind === 'heavy-pictures' || kind === 'phone-far' ? '…' : wording(kind, await this.measure(kind)));
    play('snap');
    if (kind === 'heavy-pictures') {
      this.page.querySelector('.photo')!.animate([{ filter: 'blur(0)' }, { filter: 'blur(7px)' }], { duration: 160, fill: 'forwards', id: 'load' });
      this.heavy ??= URL.createObjectURL(await poster(this.photo));
      this.photo.src = this.heavy;
      await this.photo.decode().catch(() => undefined);
      if (this.state(kind) !== 'broken') return;
      this.set(kind, 'broken', wording(kind, await this.measure(kind)));
    }
    this.queue.push(kind);
    void this.mendAll();
  }

  /** The visitor puts it right by hand. */
  private heal(kind: LiveRule): void {
    this.queue = this.queue.filter((k) => k !== kind);
    this.pull(kind);
    this.undo(kind);
    void this.measure(kind).then((r) => this.set(kind, 'whole', wording(kind, r)));
    this.states.set(kind, 'whole');
  }

  private undo(kind: LiveRule): void {
    const root = this.page.documentElement;
    if (kind === 'contrast') root.classList.remove('pale');
    if (kind === 'tap-small') root.classList.remove('small');
    if (kind === 'label') this.showName();
    if (kind === 'phone-far') root.classList.remove('lost');
    if (kind === 'heavy-pictures') {
      this.photo.src = this.light;
      this.sharpen();
    }
  }

  private sharpen(): void {
    for (const a of this.page.querySelector('.photo')!.getAnimations()) a.cancel();
  }

  private hideName(): void {
    const label = this.page.querySelector<HTMLElement>('label');
    if (!label || this.name) return;
    const gap = this.page.createElement('div');
    gap.style.height = '24px';
    label.replaceWith(gap);
    this.name = { el: label, before: gap };
  }

  private showName(): void {
    if (!this.name) return;
    (this.name.before as ChildNode).replaceWith(this.name.el);
    this.name = null;
  }

  private async mendAll(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) await this.mend(this.queue.shift()!);
    this.busy = false;
    this.onIdle();
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, calm.matches ? Math.min(ms, 500) : ms * this.pace));
  }

  /** The call button comes off and falls out of the picture. */
  private drop(sewn: boolean): void {
    if (calm.matches) return;
    const { x, y, w, h: tall } = BAR;
    const patch = h('div', { class: `cloth-patch${sewn ? ' was-sewn' : ''}`, style: `--x:${x + 6};--y:${y + 6};--w:${w - 12};--h:${tall - 12}` }, 'Call 020 7946 0018');
    this.marks.append(patch);
    void patch.animate([
      { transform: 'none', opacity: 1 },
      { transform: 'rotate(5deg)', opacity: 1, offset: 0.28 },
      { transform: `translate(-14px, ${190 * this.scale}px) rotate(15deg)`, opacity: 0 },
    ], { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' }).finished.finally(() => patch.remove());
  }

  /** Goes down the page the way a customer has to, with the tape running along. */
  private walk(target: Box): Promise<void> {
    const to = target.y + target.h;
    const view = this.frame.contentWindow!;
    this.onWalk();
    // A pin that is on its way out would point at the wrong words as soon as the page moves.
    for (const pin of this.marks.querySelectorAll('.stuck.is-out')) pin.remove();
    play('pull');
    let told = '';
    return this.needle.measure(to, Math.max(0, to - SHOP.height + 40), calm.matches ? 1 : TIME.walk * this.pace, (scroll, share) => {
      view.scrollTo(0, scroll);
      const now = show(((to - SHOP.height) / SHOP.height) * share, 'screens');
      if (now !== told && this.state('phone-far') === 'broken') this.onChange({ kind: 'phone-far', state: 'broken', now: told = now });
    });
  }

  private comeBack(): Promise<void> {
    const view = this.frame.contentWindow!;
    play('zip');
    return this.needle.letGo(calm.matches ? 1 : TIME.back * this.pace, (scroll) => view.scrollTo(0, scroll)).then(() => view.scrollTo(0, 0));
  }

  /** The box around everything that belongs to one spot, with a little air. */
  private around(kind: LiveRule): Box {
    if (kind === 'phone-far') return BAR;
    const el = this.page.querySelector(`[data-break="${kind}"]`)!;
    const parts = kind === 'contrast' ? [...el.children] : [el];
    const rects = parts.map((p) => p.getBoundingClientRect());
    const x = Math.min(...rects.map((r) => r.left)) - 6;
    const y = Math.min(...rects.map((r) => r.top)) - 6;
    return {
      x, y,
      w: Math.max(...rects.map((r) => r.right)) + 6 - x,
      h: Math.max(...rects.map((r) => r.bottom)) + 6 - y,
    };
  }

  private async mend(kind: LiveRule): Promise<void> {
    const probe = this.probe!;
    const spot = SPOTS[kind];
    const still = (): boolean => this.state(kind) === 'broken' || this.state(kind) === 'mending';
    let worked = 0;
    const timed = <T>(job: () => Promise<T>): Promise<T> => this.steady(async () => {
      const start = performance.now();
      const result = await job();
      worked += performance.now() - start;
      return result;
    });

    await this.wait(TIME.look);
    if (!still()) return;
    const issue = await timed(() => probe.find(kind));
    if (!issue) return this.set(kind, 'whole', wording(kind, await this.measure(kind)));
    const before = wording(kind, await timed(() => probe.read(kind)));
    const far = kind === 'phone-far';
    if (far) {
      await this.walk(issue.nodes[0]!.box);
      if (!still()) return this.comeBack();
      this.set(kind, 'broken', before);
    }
    let pin = this.push(kind, before);
    play('pin');
    say(`${spot.broke}: ${before}.`);
    await this.wait(TIME.pin + TIME.plan);
    if (!still()) return far ? this.comeBack() : undefined;

    this.set(kind, 'mending', before);
    const changes = await timed(() => probe.plan(issue));
    if (far) {
      this.pull(kind);
      await this.comeBack();
    }
    await this.needle.baste(kind, this.around(kind), calm.matches ? 1 : TIME.baste * this.pace);
    if (kind === 'label') (this.name?.before as HTMLElement | undefined)?.style.setProperty('height', '0');
    this.kept.set(kind, changes);
    const start = performance.now();
    probe.apply([...this.kept.values()].flat());
    if (kind === 'heavy-pictures') await this.photo.decode().catch(() => undefined);
    worked += performance.now() - start;
    this.sharpen();

    // Only a second measurement decides whether the repair may stay.
    const left = await timed(() => probe.find(kind));
    const after = wording(kind, await timed(() => probe.read(kind)));
    await this.wait(TIME.settle);
    if (left) {
      this.kept.delete(kind);
      probe.apply([...this.kept.values()].flat());
      this.pull(kind);
      return this.set(kind, 'broken', before);
    }
    if (far) pin = this.push(kind, after, BAR_PIN);
    pin.classList.add('is-mended');
    pin.querySelector('.reading')!.textContent = kind === 'label' ? spoken(after) : after;
    play('sew');
    await this.needle.sew(kind, this.around(kind), calm.matches ? 1 : TIME.sew * this.pace);
    this.work = worked;
    this.repairs.set(kind, { before, after, took: performance.now() - this.since.get(kind)! });
    this.set(kind, 'mended', after, before);
    play('done');
    say(`${spot.mended}: ${after}.`);
    this.pull(kind);
  }

  private push(kind: LiveRule, value: string, { x, y } = SPOTS[kind].pin): HTMLElement {
    this.pins.get(kind)?.remove();
    const pin = h('div', { class: `stuck${kind === 'label' ? ' says' : ''}`, style: `--x:${x};--y:${y}` },
      h('img', { class: 'stuck-shade', src: `${BASE}pin-shade.webp`, alt: '', width: 140, height: 110 }),
      h('img', { class: 'stuck-pin', src: `${BASE}pin.webp`, alt: '', width: 140, height: 110 }),
      h('span', { class: 'reading' }, kind === 'label' ? spoken(value) : value));
    this.marks.append(pin);
    this.pins.set(kind, pin);
    return pin;
  }

  private pull(kind: LiveRule): void {
    const pin = this.pins.get(kind);
    if (!pin) return;
    this.pins.delete(kind);
    pin.classList.add('is-out');
    setTimeout(() => pin.remove(), calm.matches ? 900 : 1300);
  }
}
