/** What else can be done with two living copies of a page: threads under its words, other clothes, and a pull from top to bottom. */
import { ABOUT_WORDS, type HandReview } from '@site/engine/hand';
import type { DyeName, PulledThrough } from '@site/engine/probe';
import { h, s } from '../parts/dom';
import { show } from '../parts/format';
import { copyText } from './dress';
import type { Sheet } from './sheet';

/** Red threads run under words that are hard to read, blue ones under the same words once they are repaired. */
export class Threads {
  readonly el: HTMLElement | null;
  private on = true;

  constructor(private readonly sheets: [Sheet, Sheet], private readonly result: HandReview) {
    const count = this.lay();
    const box = h('input', { type: 'checkbox', checked: true });
    box.addEventListener('change', () => {
      this.on = box.checked;
      this.lay();
    });
    this.el = count ? h('label', { class: 'threads' }, box, h('span', {}, 'Threads under the words'), h('i', { class: 'red' }, 'hard to read'), h('i', { class: 'blue' }, 'repaired')) : null;
  }

  private paths(done: boolean | null): string[] {
    if (!this.on) return [];
    return this.result.findings.filter((f) => ABOUT_WORDS.has(f.id) && (done === null || (f.state !== 'advice') === done)).flatMap((f) => this.result.words[f.id] ?? []);
  }

  /** Lays them again, for example when the ground has another colour now. */
  lay(): number {
    const [old, fresh] = this.sheets;
    const count = old.probe.markWords([{ kind: 'found', paths: this.paths(null) }]);
    void fresh.probe.markWords([{ kind: 'mended', paths: this.paths(true) }, { kind: 'found', paths: this.paths(false) }]);
    return count as number;
  }

  /** The words of one finding, on both copies. */
  show(id: string): void {
    for (const { probe } of this.sheets) void probe.markWords([{ kind: 'shown', paths: (id && this.result.words[id]) || [] }]);
  }
}

const CLOTHS: [DyeName | '', string][] = [['', 'Its own'], ['linen', 'Linen'], ['denim', 'Denim'], ['velvet', 'Velvet'], ['night', 'Night']];

/** The repaired copy in other clothes, alive and measured. */
export function tryOn({ probe }: Sheet, home: string, onChange: (worn: boolean) => void): HTMLElement {
  const told = h('p', { role: 'status' }, 'The same page in other colours and letters. Every one of them is measured.');
  let css = '';
  const copy = h('button', { type: 'button', class: 'button quiet', hidden: true }, 'Copy this outfit');
  copy.addEventListener('click', () => void copyText(css, copy.parentElement!).then(() => (copy.textContent = 'Copied')));
  let turn = 0;
  const wear = async (name: DyeName | '', label: string): Promise<void> => {
    const mine = ++turn;
    copy.hidden = true;
    copy.textContent = 'Copy this outfit';
    await probe.rinse();
    if (!name) {
      told.textContent = 'This is how it came.';
      return onChange(false);
    }
    await probe.mix(name, `${home}fonts/`, true);
    if (mine !== turn) return;
    const dyed = await probe.dip();
    if (dyed.trouble) {
      await probe.rinse();
      told.textContent = `${label} doesn’t fit this page. ${dyed.trouble}`;
      return onChange(false);
    }
    css = dyed.css;
    copy.hidden = false;
    told.textContent = `${label} fits. The palest words have a contrast of ${show(dyed.lowest, 'ratio')}, and nothing is cut off.`;
    onChange(true);
  };
  const rack = h('fieldset', { class: 'rack' }, h('legend', { class: 'hidden' }, 'Outfits'), ...CLOTHS.map(([name, label], i) => {
    const input = h('input', { type: 'radio', name: 'cloth', value: name, checked: i === 0 });
    input.addEventListener('change', () => void wear(name, label));
    return h('label', {}, input, h('i', { class: `swatch ${name || 'own'}` }), h('span', {}, label));
  }));
  return h('section', { class: 'more' }, h('h3', {}, 'Try something on'), rack, told, h('div', { class: 'row' }, copy));
}

/** The thread that was pulled along the page. Every picture that came late has left a knot in it. */
function knots({ caught }: PulledThrough): SVGElement {
  return s('svg', { class: 'knots', viewBox: '0 0 500 48', role: 'img', 'aria-label': caught.length ? 'A thread with knots in it' : 'A thread without a knot' },
    s('path', { d: 'M6 26 Q130 21 250 26 T494 25' }),
    ...caught.slice(0, 40).map(({ at, ms }) => {
      const r = Math.min(17, 5 + ms / 24);
      return s('g', { transform: `translate(${(14 + at * 472).toFixed(1)} 25)` }, ...[12, 74, 140].map((angle) => s('ellipse', { rx: r.toFixed(1), ry: (r * 0.46).toFixed(1), transform: `rotate(${angle})` })));
    }));
}

/** Scrolls the page as it is from top to bottom, and tells where it catches. */
export function pullIt({ probe }: Sheet, table: { resting: boolean }): HTMLElement {
  const told = h('p', { role: 'status' }, 'The page runs from top to bottom once, and every picture that comes late leaves a knot in the thread.');
  const thread = h('div', {});
  const button = h('button', { type: 'button', class: 'button quiet' }, 'Pull it through');
  button.addEventListener('click', () => {
    button.disabled = true;
    // The other copy waits, so that only one page has to be painted.
    table.resting = true;
    void Promise.resolve(probe.pullThrough(2600)).then((result) => {
      const { caught, frames } = result;
      thread.replaceChildren(knots(result));
      const worst = [...caught].sort((a, b) => b.ms - a.ms)[0];
      told.textContent = worst
        ? `It catches ${caught.length === 1 ? 'once' : caught.length === 2 ? 'twice' : `${caught.length} times`}. The picture stood still for up to ${worst.ms} ms${worst.script ? `, and ${worst.script} is behind it` : ''}.${worst.layout > worst.ms * 0.35 ? ' It makes the browser lay out the page again and again.' : ''} A cheap phone takes even longer for the same work.`
        : `No knots. ${frames} pictures in 2.6 seconds, and every one of them came in time.`;
    }).finally(() => {
      table.resting = false;
      button.disabled = false;
      button.textContent = 'Once more';
    });
  });
  return h('section', { class: 'more' }, h('h3', {}, 'Does it catch?'), thread, told, h('div', { class: 'row' }, button));
}
