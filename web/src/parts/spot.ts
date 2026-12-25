/**
 * A small game: two pieces of the same page, and one of them was repaired. The pieces come from the
 * samples, and there is a measured number behind every answer, so nothing here is a matter of taste.
 */
import type { Measure } from '@site/engine/types';
import list from '../generated/pairs.json';
import { calm } from '../config';
import { h, s, say } from './dom';
import { show } from './format';
import { play } from './sound';
import { stubButton } from './stub';
import '../styles/spot.css';

type Side = 'before' | 'after';
interface Pair {
  id: string;
  measure: Measure;
  before: number[];
  after: number[];
}

const pairs = list as Pair[];

/** What was wrong, in one or two sentences, and the short name for the ticket. */
const TELL: Record<string, { name: string; text: string; was?: string; is?: string }> = {
  pale: { name: 'Pale menu', text: 'The menu was too pale. The same colour, only deeper, can be read outdoors as well.' },
  button: { name: 'Thin button', text: 'The button was thinner than a fingertip. Now it can be hit with a thumb.' },
  lines: { name: 'Tight lines', text: 'The lines were packed so tightly that the eye slips from one to the next.' },
  link: { name: 'Hidden link', text: 'There is a link in the last sentence. Only its colour gave it away, and that is easy to miss.', was: 'colour', is: 'underline' },
  seam: { name: 'Crooked edge', text: 'The photo stood 3 pixels too far to the right. An eye notices that something is off. A ruler says what.' },
};

/** From easy to hard. */
const ORDER = ['pale', 'button', 'lines', 'link', 'seam'];
const LOOK = 3000;

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const values = ({ id, measure }: Pair): [string, string] => [TELL[id]?.was ?? show(measure.before, measure.unit), TELL[id]?.is ?? show(measure.after!, measure.unit)];

/** One piece of cloth with a picture on its face and stitches on its back. */
class Scrap {
  readonly button = h('button', { type: 'button', class: 'scrap', disabled: true });
  private readonly picture = h('img', { alt: '', width: 390, height: 236, draggable: false });
  private readonly marks = h('span', { class: 'scrap-marks', 'aria-hidden': 'true' });

  constructor(readonly name: string) {
    this.button.append(
      h('span', { class: 'scrap-in' },
        h('span', { class: 'scrap-face' }, this.picture, this.marks),
        h('span', { class: 'scrap-back', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 390 236', preserveAspectRatio: 'none' }, s('rect', { x: 14, y: 14, width: 362, height: 208, rx: 12 })))),
      h('span', { class: 'scrap-name' }, name));
  }

  async show(pair: Pair, side: Side): Promise<void> {
    this.marks.replaceChildren();
    this.button.classList.remove('is-right', 'is-wrong', 'is-picked');
    this.picture.src = `./game/${pair.id}-${side}.webp`;
    this.picture.alt = `${this.name} version`;
    await this.picture.decode().catch(() => undefined);
  }

  turn(up: boolean): void {
    this.button.classList.toggle('is-up', up);
  }

  /** Blue thread around the repair, or a red pin where the problem is, both with the number that was measured. */
  mark(pair: Pair, side: Side, value: string): void {
    const [x = 0, y = 0, w = 0, tall = 0] = pair[side];
    const bottom = Math.min(0.955, y + tall);
    const place = `left:${x * 100 - 1.6}%;top:${y * 100 - 2.4}%;width:${Math.min(w * 100 + 3.2, 100 - x * 100)}%;height:${(bottom - y) * 100 + 4.4}%`;
    this.marks.append(side === 'after'
      ? h('span', { class: 'scrap-seam', style: place })
      : h('span', { class: 'scrap-pin', style: `left:${x * 100 - 0.8}%;top:${y * 100 - 1}%` }),
    h('span', { class: `scrap-value ${side}` }, value));
  }
}

export function mountSpot(room: HTMLElement): void {
  const scraps: [Scrap, Scrap] = [new Scrap('Left'), new Scrap('Right')];
  const tape = h('div', { class: 'spot-tape', 'aria-hidden': 'true' }, h('span', { class: 'spot-tape-in' }, ...[1, 2, 3].map((n) => h('b', { style: `left:${(n / 3) * 100}%` }, n))));
  const told = h('div', { class: 'spot-told' });
  const count = h('ol', { class: 'spot-count', 'aria-hidden': 'true' }, ...ORDER.map(() => h('li', {})));
  const table = h('div', { class: 'spot-pair' }, scraps[0].button, scraps[1].button);
  room.replaceChildren(h('div', { class: 'spot-head' }, count, tape), table, told);

  const names = matchMedia('(max-width: 699px)');
  const label = (): void => {
    for (const [i, scrap] of scraps.entries()) scrap.button.querySelector('.scrap-name')!.textContent = (names.matches ? ['Top', 'Bottom'] : ['Left', 'Right'])[i]!;
  };
  names.addEventListener('change', label);
  label();

  let timed = true;
  let answers: boolean[] = [];
  let answer: ((picked: number) => void) | null = null;
  for (const [i, scrap] of scraps.entries()) scrap.button.addEventListener('click', () => answer?.(i));

  const start = (clock: boolean): void => {
    timed = clock;
    answers = [];
    // Both pieces and the answer should be on the screen before the clock starts.
    if (room.getBoundingClientRect().bottom > innerHeight) room.scrollIntoView({ block: 'end', behavior: calm.matches ? 'auto' : 'smooth' });
    for (const dot of count.children) dot.className = '';
    void round(0);
  };
  const button = (text: string, action: () => void, quiet = false): HTMLButtonElement => h('button', { type: 'button', class: `button${quiet ? ' quiet' : ''}`, onclick: action }, text);

  function ready(): void {
    told.replaceChildren(
      h('p', {}, 'You get three seconds for each pair, then the pieces turn over. You can also look as long as you like.'),
      h('div', { class: 'row' }, button('Start with three seconds', () => start(true)), button('Start without a clock', () => start(false), true)));
  }

  async function round(n: number): Promise<void> {
    const pair = pairs.find((p) => p.id === ORDER[n])!;
    const sides: [Side, Side] = Math.random() < 0.5 ? ['before', 'after'] : ['after', 'before'];
    for (const scrap of scraps) {
      scrap.turn(false);
      scrap.button.disabled = true;
    }
    room.dataset.state = 'look';
    count.children[n]!.className = 'is-now';
    told.replaceChildren(h('p', { class: 'spot-ask' }, `Pair ${n + 1} of ${ORDER.length}. Which one was repaired?`));
    await wait(calm.matches ? 60 : 420);
    await Promise.all(scraps.map((scrap, i) => scrap.show(pair, sides[i]!)));
    const picked = new Promise<number>((done) => (answer = done));
    for (const scrap of scraps) {
      scrap.turn(true);
      scrap.button.disabled = false;
    }
    play('snap');
    if (n === 0 || document.activeElement === document.body) scraps[0].button.focus({ preventScroll: true });
    say(`Pair ${n + 1} of ${ORDER.length}. Which one was repaired?`);

    // The tape is pulled in while the pieces lie open.
    let run: Animation | null = null;
    if (timed) {
      run = tape.firstElementChild!.animate([{ clipPath: 'inset(-4px 0 -4px 0)' }, { clipPath: 'inset(-4px 100% -4px 0)' }], { duration: LOOK, easing: calm.matches ? 'steps(3)' : 'linear', fill: 'forwards' });
      tape.classList.add('is-out');
      void run.finished.then(() => {
        if (!answer) return;
        for (const scrap of scraps) scrap.turn(false);
        play('zip');
      }, () => undefined);
    }
    const choice = await picked;
    answer = null;
    // The tape stops where it is and fades, instead of jumping back to its full length.
    run?.pause();
    tape.classList.remove('is-out');
    setTimeout(() => run?.cancel(), 400);
    tell(n, pair, sides, choice);
  }

  function tell(n: number, pair: Pair, sides: [Side, Side], choice: number): void {
    const right = sides[choice] === 'after';
    answers.push(right);
    const [was, is] = values(pair);
    for (const [i, scrap] of scraps.entries()) {
      scrap.turn(true);
      scrap.button.disabled = true;
      scrap.button.classList.add(sides[i] === 'after' ? 'is-right' : 'is-wrong');
      scrap.button.classList.toggle('is-picked', i === choice);
      scrap.mark(pair, sides[i]!, sides[i] === 'after' ? is : was);
    }
    play(right ? 'sew' : 'pin');
    count.children[n]!.className = right ? 'is-right' : 'is-wrong';
    room.dataset.state = 'told';
    const side = scraps[sides.indexOf('after') as 0 | 1].button.querySelector('.scrap-name')!.textContent!.toLowerCase();
    const verdict = right ? `Yes, the ${side} one.` : `It was the ${side} one.`;
    const last = n === ORDER.length - 1;
    const next = button(last ? 'See how you did' : 'Next pair', () => (last ? end() : void round(n + 1)));
    told.replaceChildren(h('p', {}, h('b', {}, verdict), ` ${TELL[pair.id]!.text}`), h('div', { class: 'row' }, next));
    say(`${verdict} ${TELL[pair.id]!.text} ${was}, then ${is}.`);
    next.focus({ preventScroll: true });
  }

  function end(): void {
    const hits = answers.filter(Boolean).length;
    room.dataset.state = 'end';
    const words = ['That is what the ruler is for.', 'That is what the ruler is for.', 'That is what the ruler is for.', 'A good eye. The ruler does the rest.', 'A very good eye.', 'Nothing gets past you.'][hits]!;
    const rows = ORDER.map((id, i): [string, string, string] => [`${answers[i] ? '✓' : '✗'} ${TELL[id]!.name}`, ...values(pairs.find((p) => p.id === id)!)]);
    const heading = h('h3', { tabindex: -1 }, h('b', {}, `${hits} of ${ORDER.length}`), ` ${words}`);
    told.replaceChildren(heading,
      h('div', { class: 'row' },
        stubButton({
          shout: ['I spotted', `${hits} of ${ORDER.length}`, 'repairs.'], title: 'Eye test', line: 'Which one was repaired?', rows,
          facts: [`${hits} of ${ORDER.length} spotted`, timed ? 'Three seconds each' : 'Without a clock'], file: 'eye-test.png',
        }, `I spotted ${hits} of ${ORDER.length} repairs.`),
        button('Play again', () => start(timed), true),
        button(timed ? 'Without a clock' : 'With three seconds', () => start(!timed), true)));
    if (hits === ORDER.length) play('win');
    heading.focus({ preventScroll: true });
  }

  room.dataset.state = 'ready';
  ready();
}
