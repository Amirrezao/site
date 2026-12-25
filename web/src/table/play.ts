import type { LiveRule } from '@site/engine/probe';
import { calm } from '../config';
import { $, h, say } from '../parts/dom';
import { play, sound } from '../parts/sound';
import { KINDS, SPOTS, Table, wording, type Change4, type Repair } from './table';

/** The needle gets faster with every round people win. */
const PACES = [1, 0.62, 0.4, 0.26, 0.17, 0.11, 0.07];

export interface Result {
  repairs: Map<LiveRule, Repair>;
  breaks: number;
  mended: number;
  rounds: number;
  /** The quickest repair, in milliseconds. */
  best: number;
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** The switches beside the cloth, what they say, and the race against the needle. */
export class Play {
  readonly table: Table;
  readonly result: Result;
  onTicket: (result: Result) => void = () => undefined;

  private readonly rows = new Map<LiveRule, { el: HTMLElement; input: HTMLInputElement; value: HTMLElement }>();
  private readonly note = h('p', { class: 'play-note' });
  private readonly goal = h('p', { class: 'play-goal' });
  private readonly ticket = h('button', { type: 'button', class: 'button', hidden: true }, 'Take your ticket');
  private round = 0;
  private winning = false;
  /** True as soon as somebody has touched the table. Until then it shows by itself what it can do. */
  private touched = false;

  constructor(cloth: HTMLElement, panel: HTMLElement) {
    this.table = new Table(cloth);
    this.result = { repairs: this.table.repairs, breaks: 0, mended: 0, rounds: 0, best: Infinity };
    const height = 600;
    const middle: Record<LiveRule, number> = { 'heavy-pictures': 158, contrast: 306, 'tap-small': 402, label: 483, 'phone-far': 564 };
    const rows = KINDS.map((kind) => {
      const input = h('input', { type: 'checkbox', role: 'switch', switch: true, class: 'switch-knob' });
      const value = h('span', { class: 'breaker-value' }, '…');
      const el = h('label', { class: 'breaker', style: `--at:${(middle[kind] / height) * 100}%` }, input,
        h('span', { class: 'breaker-name' }, SPOTS[kind].name), value);
      input.addEventListener('change', () => {
        this.touch();
        navigator.vibrate?.(8);
        this.table.toggle(kind);
      });
      this.rows.set(kind, { el, input, value });
      return el;
    });
    const loud = h('button', { type: 'button', class: 'play-sound', 'aria-pressed': 'false' }, 'Sound');
    loud.addEventListener('click', () => {
      sound.set(!sound.on);
      loud.setAttribute('aria-pressed', String(sound.on));
    });
    this.ticket.addEventListener('click', () => this.onTicket(this.result));
    panel.append(
      h('div', { class: 'play-head' }, this.goal, this.note),
      h('fieldset', { class: 'breakers' }, h('legend', { class: 'hidden' }, 'Break the shop'), ...rows),
      h('div', { class: 'play-foot' }, this.ticket, loud));
    this.table.onChange = (change) => this.show(change);
    this.table.onWalk = () => {
      if (!this.winning) this.note.textContent = 'Looking for the phone number, the way a customer has to.';
    };
    this.table.onIdle = () => this.idle();
    this.goal.textContent = 'Round 1: get all five broken at once.';
    this.note.textContent = 'Flip a switch, or tap the shop.';
  }

  private write(kind: LiveRule, text: string): void {
    const { value } = this.rows.get(kind)!;
    value.textContent = text;
    value.classList.toggle('is-long', text.length > 17);
  }

  async start(): Promise<void> {
    const readings = await this.table.open();
    for (const [kind, reading] of readings) this.write(kind, wording(kind, reading));
    this.table.el.classList.add('is-open');
    for (const name of ['pointerdown', 'keydown'] as const) {
      this.table.el.querySelector('iframe')!.contentDocument!.addEventListener(name, () => this.touch(), { once: true });
    }
    // Every press breaks the next part that is whole at the moment.
    const order: LiveRule[] = ['phone-far', 'contrast', 'tap-small', 'heavy-pictures', 'label'];
    $('#break').addEventListener('click', () => {
      this.touch();
      const next = order.find((kind) => /whole|mended/.test(this.table.state(kind)));
      if (!next) return;
      order.push(...order.splice(order.indexOf(next), 1));
      navigator.vibrate?.(8);
      void this.table.break(next);
    });
    if (!calm.matches) this.invite();
  }

  /** Breaks the shop on somebody's behalf and answers once everything is repaired. */
  async breakFor(kinds: LiveRule[]): Promise<{ part: string; measured: string; repaired: string; seconds: number }[]> {
    this.touch();
    await Promise.all(kinds.map((kind) => this.table.break(kind)));
    while (kinds.some((kind) => /broken|mending/.test(this.table.state(kind)))) await new Promise((r) => setTimeout(r, 120));
    return kinds.flatMap((kind) => {
      const repair = this.table.repairs.get(kind);
      return repair ? [{ part: SPOTS[kind].name, measured: repair.before, repaired: repair.after, seconds: Math.round(repair.took / 100) / 10 }] : [];
    });
  }

  private touch(): void {
    this.touched = true;
  }

  /** Shows one repair without being asked, so nobody has to guess what this is. */
  private invite(): void {
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      setTimeout(() => {
        if (this.touched || document.hidden) return;
        this.demo = 'phone-far';
        void this.table.break(this.demo);
      }, 1300);
    }, { threshold: 0.55 });
    seen.observe(this.table.el);
  }

  /** The repair that was started without anybody asking. It counts for nobody. */
  private demo: LiveRule | null = null;

  private show({ kind, state, now, was }: Change4): void {
    const { el, input } = this.rows.get(kind)!;
    const broken = state === 'broken' || state === 'mending';
    const fresh = broken && !/broken|mending/.test(el.dataset.state ?? '');
    if (fresh && this.demo !== kind) this.result.breaks++;
    input.checked = broken;
    el.dataset.state = state;
    this.write(kind, now);
    if (state === 'mended' && was) {
      const took = this.table.repairs.get(kind)!.took;
      const work = Math.max(1, Math.round(this.table.work));
      if (!this.winning) this.note.textContent = `Repaired in ${seconds(took)}. The engine needed ${work} ms of that. The rest is sewing.`;
      if (this.demo !== kind) {
        this.result.mended++;
        this.result.best = Math.min(this.result.best, took);
        this.ticket.hidden = false;
      }
    }
    if (this.table.broken === KINDS.length && !this.winning) this.win();
  }

  private win(): void {
    this.winning = true;
    this.round++;
    this.result.rounds = this.round;
    this.table.pace = 0.34;
    this.goal.textContent = `All five at once. You win round ${this.round}.`;
    this.note.textContent = 'Now it all gets sewn up again.';
    this.table.shake();
    this.table.el.classList.add('is-won');
    setTimeout(() => this.table.el.classList.remove('is-won'), 700);
    play('win');
    say(this.goal.textContent);
  }

  private idle(): void {
    if (!this.winning) {
      if (this.demo && !this.touched) this.note.textContent = 'That was a demonstration. Now you: flip a switch, or tap the shop.';
      this.demo = null;
      return;
    }
    this.winning = false;
    this.demo = null;
    const pace = PACES[Math.min(this.round, PACES.length - 1)]!;
    this.table.pace = pace;
    this.goal.textContent = `Round ${this.round + 1}: the needle is ${this.round === 1 ? 'faster now' : 'faster again'}.`;
    this.note.textContent = 'Can you still get all five broken at once?';
  }
}

export function openTable(onTicket: (result: Result) => void): Play {
  const play = new Play($('#cloth'), $('#play'));
  play.onTicket = onTicket;
  void play.start();
  return play;
}
