import type { Box, LiveEvent, Report, Shot, Unit } from '@site/engine/types';
import { asset, calm } from '../config';
import { clamp, h, s, say, thread } from './dom';
import { count, show } from './format';

interface Row {
  el: HTMLElement;
  value: HTMLElement;
}

interface Dropped {
  el: HTMLElement;
  y: number;
  id: string;
}

const NOW: Record<string, string> = {
  open: 'Opening the page',
  measure: 'Measuring',
  pin: 'Pinning what is wrong',
  think: 'Looking',
  fix: 'Repairing',
  check: 'Measuring again',
  done: 'Done',
};

/** An empty pattern piece in the shape of a page. The thread runs around it while a page is being opened. */
const piece = (): SVGElement => {
  const page = 'M8 1h374a7 7 0 0 1 7 7v684a7 7 0 0 1-7 7H8a7 7 0 0 1-7-7V8a7 7 0 0 1 7-7Z';
  return s('svg', { class: 'fit-piece', viewBox: '0 0 390 700', 'aria-hidden': 'true' },
    s('path', { class: 'chalk', d: 'M22 34h110M250 34h34M302 34h30M350 34h20M1 66h388M1 330h388M96 160h198M126 196h138M144 250h102v38H144ZM22 384h180M22 424h340M22 450h322M22 476h336M22 502h210M22 548h164v110H22ZM204 548h164v110H204Z' }),
    s('path', { class: 'chalk', d: page }),
    s('path', { class: 'running', d: page, pathLength: 100 }));
};

/** How many pins are dropped one by one. A longer list would only make people wait. */
const PINS = 8;

/**
 * Shows a review as it happens: the page is unrolled, read from top to bottom, pinned,
 * repaired and measured again. Live events and recorded runs go through the same door.
 */
export class Fitting {
  readonly el: HTMLElement;
  private readonly frame = h('div', { class: 'fit-frame' });
  private readonly sheet = h('div', { class: 'fit-sheet' });
  private readonly tape = h('div', { class: 'fit-tape', 'aria-hidden': 'true' });
  private readonly line = h('div', { class: 'fit-line', 'aria-hidden': 'true' });
  private readonly pins = h('div', { class: 'pins', 'aria-hidden': 'true' });
  private readonly now = h('h3', { class: 'fit-now' });
  private readonly text = h('p', { class: 'fit-text' });
  private readonly rows = h('ul', { class: 'fit-rows' });
  private readonly foot = h('div', { class: 'fit-foot' });
  private readonly pause = h('button', { type: 'button', class: 'button quiet', hidden: true }, 'Pause');
  private readonly numbers = new Map<string, Row>();
  private readonly found = new Map<string, { before: number; unit: Unit }>();
  private dropped: Dropped[] = [];
  private shot: Shot | null = null;
  private top = 0;
  private run = 0;
  private queue: Promise<void> = Promise.resolve();
  private waiting = 0;
  private held: (() => void)[] | null = null;
  /** Called when the last scene has played. */
  onEnd: (() => void) | null = null;

  /** A live review is read out by screen readers. A recorded one stays quiet. */
  constructor(live = false) {
    if (live) this.text.setAttribute('aria-live', 'polite');
    this.frame.append(this.tape, this.sheet, piece(), this.line);
    this.pause.addEventListener('click', () => this.toggle());
    this.el = h('div', { class: 'fitting' },
      h('div', { class: 'fit-stage' }, this.frame, this.pause),
      h('div', { class: 'fit-side' }, this.now, this.text, this.rows, this.foot));
    new ResizeObserver(() => this.settle()).observe(this.frame);
  }

  /** Clears the table for a new page. Scenes that are still waiting are dropped. */
  begin(title: string, text: string): void {
    this.run++;
    this.release();
    this.queue = Promise.resolve();
    this.waiting = 0;
    this.numbers.clear();
    this.found.clear();
    this.dropped = [];
    this.shot = null;
    this.top = 0;
    this.rows.replaceChildren(...Array.from({ length: PINS }, () => h('li', { class: 'blank', 'aria-hidden': 'true' })));
    this.pins.replaceChildren();
    this.sheet.replaceChildren();
    this.tape.replaceChildren();
    this.foot.replaceChildren();
    this.el.className = 'fitting';
    delete this.el.dataset.scene;
    this.now.textContent = title;
    this.text.textContent = text;
    this.pause.hidden = true;
  }

  /**
   * Plays a finished report from the start. The pictures come in where they tell the story best:
   * the page as soon as it is open, the repaired page while the repairs go on.
   */
  replay(report: Report): void {
    this.begin(NOW.open!, '');
    this.pause.hidden = calm.matches;
    this.pause.textContent = 'Pause';
    const phone = report.shots.phone;
    let [opened, pinned, fixes] = [false, false, 0];
    for (const step of report.steps) {
      if (!opened && step.kind === 'measure') {
        opened = true;
        this.push({ type: 'shot', view: 'phone', when: 'before', shot: phone.before });
      }
      if (!pinned && !['open', 'measure', 'pin'].includes(step.kind)) {
        pinned = true;
        this.push({ type: 'pins', findings: report.findings.filter((f) => f.by === 'check') });
      }
      this.push({ type: 'step', step });
      if (step.kind === 'fix' && ++fixes === 2) this.push({ type: 'shot', view: 'phone', when: 'after', shot: phone.after });
    }
    this.push({ type: 'done', id: report.id });
  }

  /** Adds one event. Each one waits until the scene before it has finished. */
  push(event: LiveEvent): void {
    const run = this.run;
    this.waiting++;
    this.queue = this.queue.then(async () => {
      if (run !== this.run) return;
      this.waiting--;
      await this.play(event).catch(() => undefined);
      if (event.type === 'step' && event.step.kind === 'think') await this.wander();
    });
  }

  /** While the model thinks, the page drifts by, the way an eye would go over it. */
  private async wander(): Promise<void> {
    const run = this.run;
    while (!calm.matches && !this.waiting && run === this.run && this.lowest > 0) {
      await this.glide(this.top > this.lowest / 2 ? 0 : this.lowest, 14_000, 'drift');
    }
  }

  /** Something to show under the numbers once the review is over. */
  finish(...nodes: Node[]): void {
    this.foot.replaceChildren(...nodes);
  }

  private async play(event: LiveEvent): Promise<void> {
    if (event.type === 'queued') {
      this.now.textContent = 'Waiting';
      this.text.textContent = event.ahead > 0 ? `${count(event.ahead, 'website')} before yours. Each one takes about a minute.` : 'Yours is next.';
      return;
    }
    if (event.type === 'step') return this.step(event.step);
    if (event.type === 'shot' && event.view === 'phone') return event.when === 'before' ? this.unroll(event.shot) : this.mend(event.shot);
    if (event.type === 'pins') return this.pinAll(event.findings);
    if (event.type === 'done') {
      this.pause.hidden = true;
      this.el.classList.add('is-done');
      say('The review is finished.');
      this.onEnd?.();
    }
  }

  private async step(step: Extract<LiveEvent, { type: 'step' }>['step']): Promise<void> {
    if (step.kind === 'pin') {
      if (step.finding && step.value) this.found.set(step.finding, step.value);
      return;
    }
    if (step.kind === 'check' && step.finding) {
      const row = this.numbers.get(step.finding);
      if (!row) return;
      row.value.append(thread(), h('b', {}, step.value?.after === undefined ? 'repaired' : show(step.value.after, step.value.unit)));
      row.el.classList.add('is-repaired');
      this.dropped.find((p) => p.id === step.finding)?.el.classList.add('mended');
      await this.wait(190);
      return;
    }
    this.now.textContent = NOW[step.kind] ?? '';
    this.text.textContent = step.text;
    this.el.dataset.scene = step.kind;
    if (step.kind === 'done') return;
    // Every measurement goes over the page once, down or up.
    const again = step.kind === 'measure' && this.shot !== null;
    this.el.classList.toggle('is-reading', again);
    await Promise.all([this.wait(step.kind === 'open' ? 1100 : 1300), again && this.glide(this.top ? 0 : this.lowest, 1250)]);
    this.el.classList.remove('is-reading');
  }

  private async unroll(shot: Shot): Promise<void> {
    this.shot = shot;
    const img = h('img', { src: asset(shot.src), alt: '', width: shot.width, height: shot.height, class: 'fit-before' });
    this.sheet.replaceChildren(img, this.pins);
    this.sheet.style.aspectRatio = `${shot.width} / ${shot.height}`;
    for (let y = 100; y < shot.height; y += 100) this.tape.append(h('span', { style: `top:${(y / shot.height) * 100}%` }, y));
    await img.decode().catch(() => undefined);
    this.settle();
    if (this.el.dataset.scene === 'open') {
      this.now.textContent = NOW.measure!;
      this.text.textContent = 'Reading the page from top to bottom.';
    }
    this.el.classList.add('has-page');
    await this.wait(700);
    this.el.classList.add('is-reading');
    await this.glide(this.lowest, 1900);
    this.el.classList.remove('is-reading');
    await this.glide(0, 500);
  }

  private async pinAll(findings: { id: string; title: string; marks: { view: string; before: Box }[] }[]): Promise<void> {
    this.now.textContent = NOW.pin!;
    this.text.textContent = `Found ${count(findings.length, 'thing')} to look at.`;
    const placed = findings
      .map((f) => ({ ...f, mark: f.marks.find((m) => m.view === 'phone' && m.before.w > 0 && m.before.y < (this.shot?.height ?? 0)) }))
      .filter((f) => f.mark);
    for (const [i, f] of placed.slice(0, PINS).entries()) {
      const { x, y, w } = f.mark!.before;
      const el = h('span', { class: 'pin drop' }, h('span', {}, i + 1));
      this.pins.append(el);
      this.dropped.push({ el, y, id: f.id });
      el.dataset.x = String(x + Math.min(w, 40) / 2);
      el.dataset.y = String(y);
      this.settle();
      this.addRow(f.id, i + 1, f.title);
      this.text.textContent = f.title;
      await Promise.all([this.glide(y * this.scale - this.frame.clientHeight * 0.4, 340), this.wait(430)]);
    }
    for (const blank of this.rows.querySelectorAll('.blank')) blank.remove();
    await this.wait(300);
  }

  private addRow(id: string, number: number, title: string): void {
    const found = this.found.get(id);
    const value = h('span', { class: 'fit-value' }, found && show(found.before, found.unit));
    const el = h('li', {}, h('span', { class: 'dot', 'aria-hidden': 'true' }, number), h('span', { class: 'fit-title' }, title), value);
    const blank = this.rows.querySelector('.blank');
    if (blank) blank.replaceWith(el);
    else this.rows.append(el);
    this.numbers.set(id, { el, value });
  }

  private async mend(shot: Shot): Promise<void> {
    const img = h('img', { src: asset(shot.src), alt: '', width: shot.width, height: shot.height, class: 'fit-after' });
    await img.decode().catch(() => undefined);
    this.pins.before(img);
    await this.glide(0, 400);
    this.el.classList.add('is-mending');
    await this.glide(this.lowest, 2300, 'mend');
    this.sheet.style.setProperty('--done', '100%');
    this.el.classList.remove('is-mending');
    this.el.classList.add('is-mended');
    await this.glide(0, 700);
  }

  private get scale(): number {
    return this.shot ? this.sheet.clientWidth / this.shot.width : 1;
  }

  private get lowest(): number {
    return Math.max(0, this.sheet.clientHeight - this.frame.clientHeight);
  }

  /**
   * Moves the page under the frame. While mending, the stitched line pulls the new version along.
   * A drift has nothing to say, so it stops as soon as there is something to show.
   */
  private glide(to: number, ms: number, kind: 'move' | 'mend' | 'drift' = 'move'): Promise<void> {
    const from = this.top;
    const goal = clamp(to, 0, this.lowest);
    const run = this.run;
    const put = (k: number): void => {
      this.top = from + (goal - from) * k;
      this.frame.style.setProperty('--top', `${-this.top}px`);
      if (kind !== 'mend') return;
      const reach = this.top + this.frame.clientHeight * k;
      this.line.style.top = `${this.frame.clientHeight * k}px`;
      this.sheet.style.setProperty('--done', `${(reach / this.sheet.clientHeight) * 100}%`);
    };
    if (calm.matches || (from === goal && kind !== 'mend')) {
      put(1);
      return Promise.resolve();
    }
    const smooth = kind === 'drift' ? (t: number) => 0.5 - Math.cos(t * Math.PI) / 2 : ms > 1500 ? (t: number) => t : (t: number) => 1 - (1 - t) ** 3;
    return new Promise((done) => {
      let spent = 0;
      let last = performance.now();
      const frame = (time: number): void => {
        if (run !== this.run || (kind === 'drift' && this.waiting)) return done();
        if (!this.held) spent += Math.min(60, time - last);
        last = time;
        const t = clamp(spent / ms, 0, 1);
        put(smooth(t));
        if (t < 1) requestAnimationFrame(frame);
        else done();
      };
      requestAnimationFrame(frame);
    });
  }

  private async wait(ms: number): Promise<void> {
    if (calm.matches) return;
    const run = this.run;
    const step = 40;
    for (let spent = 0; spent < ms && run === this.run; spent += step) {
      await new Promise((r) => setTimeout(r, step));
      if (this.held) await new Promise<void>((go) => this.held?.push(go) ?? go());
    }
  }

  private toggle(): void {
    if (this.held) {
      this.release();
      this.pause.textContent = 'Pause';
    } else {
      this.held = [];
      this.pause.textContent = 'Carry on';
    }
  }

  private release(): void {
    const waiting = this.held ?? [];
    this.held = null;
    for (const go of waiting) go();
  }

  /** Puts pins and tape back in place after the frame changes size. */
  private settle(): void {
    const k = this.scale;
    this.tape.style.height = `${this.sheet.clientHeight}px`;
    this.tape.style.setProperty('--tick', `${10 * k}px`);
    const taken: { x: number; y: number }[] = [];
    for (const { el } of this.dropped) {
      let x = clamp(Number(el.dataset.x) * k, 14, this.sheet.clientWidth - 14);
      const y = Math.max(16, Number(el.dataset.y) * k);
      while (taken.some((t) => Math.hypot(t.x - x, t.y - y) < 24) && x < this.sheet.clientWidth - 30) x += 26;
      taken.push({ x, y });
      el.style.translate = `${x}px ${y}px`;
    }
    this.top = clamp(this.top, 0, this.lowest);
    this.frame.style.setProperty('--top', `${-this.top}px`);
  }
}
