import { h, s } from './dom';

/** Numbers printed along a tape, one every hundred pixels of the real screen. */
export function ruler(el: HTMLElement): void {
  const draw = (): void => {
    const width = el.clientWidth;
    if (!width || Number(el.dataset.width) === width) return;
    el.dataset.width = String(width);
    const numbers: HTMLElement[] = [];
    for (let x = 100; x < width - 30; x += 100) numbers.push(h('span', { style: `left:${x}px` }, x));
    el.replaceChildren(...numbers);
  };
  new ResizeObserver(draw).observe(el);
  draw();
}

/** A tape from 0 to 100 with a pin where the page was and a needle where it is now. */
export function scoreTape(before: number, after: number): HTMLElement {
  const ticks = s('svg', { class: 'score-ticks', viewBox: '0 0 1000 60', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  for (let i = 0; i <= 100; i++) {
    const tall = i % 10 === 0 ? 26 : i % 5 === 0 ? 18 : 10;
    ticks.append(s('path', { d: `M${i * 10} 60v-${tall}`, 'vector-effect': 'non-scaling-stroke' }));
  }
  const numbers = h('div', { class: 'score-numbers', 'aria-hidden': 'true' });
  for (let i = 10; i < 100; i += 10) numbers.append(h('span', { style: `left:${i}%` }, i));
  const pin = (value: number, kind: 'before' | 'after'): HTMLElement => h('i', { class: `flag ${kind}`, style: `left:${value}%` }, h('span', { class: 'flag-head' }));
  // Each label stands under its own pin, on the side where it has room. The line is cut in two between
  // them, so that larger letters go on in a second line instead of covering the neighbour.
  const [leans, far] = [before > 30, after > 72];
  const cut = !far ? `calc(${after}cqi - 22px)` : leans ? `calc(${before}cqi + 14px)` : `${(before + after) / 2}cqi`;
  const label = (value: number, kind: 'before' | 'after', words: string, style: string): HTMLElement =>
    h('p', { class: kind, style }, h('b', {}, value), ' ', h('span', {}, words));
  return h('div', { class: 'score', role: 'img', 'aria-label': `Score ${before} out of 100 as found, ${after} after the repairs` },
    h('div', { class: 'score-tape' }, ticks, numbers),
    pin(before, 'before'),
    pin(after, 'after'),
    // When the pins stand close together, both labels share the end of the line.
    h('div', { class: `score-words${after - before < 16 ? ' tight' : after - before < 30 ? ' close' : ''}`, style: `--cut:${cut}` },
      label(before, 'before', 'as found', leans ? 'text-align:end' : `--in:max(0px,${before}cqi - 14px)`),
      label(after, 'after', 'repaired', far ? `text-align:end;--in:max(0px,${100 - after}cqi - 14px)` : '')));
}

/** A short tape for one range of values, with a pin where it was and one where it is now. */
export function rangeTape(before: number, after: number, { from, to, unit, words }: { from: number; to: number; unit: string; words: string }): HTMLElement {
  const at = (value: number): number => ((Math.min(to, Math.max(from, value)) - from) / (to - from)) * 100;
  const ticks = s('svg', { class: 'score-ticks', viewBox: '0 0 1000 40', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  for (let i = 0; i <= 50; i++) ticks.append(s('path', { d: `M${i * 20} 40v-${i % 10 === 0 ? 22 : i % 5 === 0 ? 15 : 8}`, 'vector-effect': 'non-scaling-stroke' }));
  const numbers = h('div', { class: 'score-numbers', 'aria-hidden': 'true' });
  for (let i = 1; i < 5; i++) numbers.append(h('span', { style: `left:${i * 20}%` }, Math.round(from + ((to - from) * i) / 5)));
  const pin = (value: number, kind: 'before' | 'after'): HTMLElement => h('i', { class: `range-pin ${kind}`, style: `left:${at(value)}%` });
  return h('div', { class: 'range', role: 'img', 'aria-label': `${words}: ${before}${unit} as found, ${after}${unit} after the repairs` },
    h('div', { class: 'score-tape' }, ticks, numbers), ...(before === after ? [pin(after, 'after')] : [pin(before, 'before'), pin(after, 'after')]));
}

/** The way somebody has to go, one number for every screen. `most` is the length of the whole scale. */
export function wayTape(screens: number, most: number): HTMLElement {
  const wide = Math.max(1, Math.round(screens * 100));
  const ticks = s('svg', { class: 'score-ticks', viewBox: `0 0 ${wide} 40`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  for (let i = 0; i <= wide; i += 5) ticks.append(s('path', { d: `M${i} 40v-${i % 100 === 0 ? 24 : i % 50 === 0 ? 16 : i % 10 === 0 ? 12 : 7}`, 'vector-effect': 'non-scaling-stroke' }));
  const numbers = h('div', { class: 'score-numbers', 'aria-hidden': 'true' });
  // The last number makes room for the pin at the end.
  for (let i = 1; i <= screens; i++) numbers.append(h('span', { class: screens - i < 0.06 ? 'by-the-pin' : '', style: `left:${(i / screens) * 100}%` }, i));
  return h('div', { class: 'way-tape', style: `width:${(screens / most) * 100}%` }, h('div', { class: 'score-tape' }, ticks, numbers), h('i', { class: 'range-pin before', style: 'left:100%' }));
}
