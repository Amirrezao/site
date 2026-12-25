import type { OutfitName, Report, Shot } from '@site/engine/types';
import { asset, calm } from '../config';
import { copyButton, h } from './dom';
import { show } from './format';

const OUTFITS: Record<OutfitName, { name: string; text: string; letters: string }> = {
  linen: { name: 'Linen', text: 'Light and quiet. The page’s own colour is still there, but only as a hint.', letters: 'Young Serif and Jost' },
  denim: { name: 'Denim', text: 'Strong and hard-wearing, with a seam in another colour around everything that can be pressed.', letters: 'Archivo and Atkinson Hyperlegible' },
  velvet: { name: 'Velvet', text: 'For the evening. A deep ground, thin letters and a little gold.', letters: 'Bodoni Moda and Jost' },
};

interface Hung {
  name: string;
  text: string;
  shot: Shot;
  facts: [string, string][];
  css: string;
}

/** Everything on the rail swings when it is touched, and hangs still after a while. */
function swing(rail: HTMLElement, items: HTMLElement[]): void {
  const state = items.map(() => ({ angle: 0, speed: 0 }));
  let running = 0;
  const step = (): void => {
    let moving = false;
    state.forEach((s, i) => {
      s.speed = (s.speed - s.angle * 0.035) * 0.965;
      s.angle += s.speed;
      if (Math.abs(s.angle) + Math.abs(s.speed) > 0.02) moving = true;
      else s.angle = s.speed = 0;
      items[i]!.style.rotate = `${s.angle.toFixed(3)}deg`;
    });
    running = moving ? requestAnimationFrame(step) : 0;
  };
  const push = (i: number, by: number): void => {
    if (calm.matches) return;
    state[i]!.speed = Math.max(-0.9, Math.min(0.9, state[i]!.speed + by));
    running ||= requestAnimationFrame(step);
  };
  items.forEach((item, i) => item.parentElement!.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && Math.abs(event.movementX) > 1) push(i, event.movementX * 0.006);
  }, { passive: true }));
  let last = rail.scrollLeft;
  rail.addEventListener('scroll', () => {
    const by = rail.scrollLeft - last;
    last = rail.scrollLeft;
    items.forEach((_, i) => push(i, by * 0.012));
  }, { passive: true });
  rail.addEventListener('change', () => items.forEach((_, i) => push(i, i % 2 ? 0.16 : -0.16)));
}

/** The repaired page in three other cloths, next to itself. */
export function outfitsPart(report: Report): HTMLElement | null {
  const outfits = (report.outfits ?? []).filter((o) => o.held);
  if (outfits.length < 2) return null;
  const hung: Hung[] = [
    { name: 'Its own', text: 'The page with its repairs, in the clothes it came in.', shot: report.shots.phone.after, facts: [], css: '' },
    ...outfits.map((o): Hung => ({
      name: OUTFITS[o.name].name, text: OUTFITS[o.name].text, shot: o.shot, css: o.css,
      facts: [['Letters', o.ownLetters ? 'its own, because there is no room for others' : OUTFITS[o.name].letters], ['The palest words', show(o.lowest, 'ratio')], ['Cut off or covered', 'nothing']],
    })),
  ];
  const facts = h('div', { class: 'wrap outfit-facts', 'aria-live': 'polite' });
  const tell = (i: number): void => {
    const { name, text, facts: list, css } = hung[i]!;
    facts.replaceChildren(
      h('h3', {}, name), h('p', {}, text),
      list.length ? h('dl', {}, ...list.map(([ask, answer]) => h('div', {}, h('dt', {}, ask), h('dd', {}, answer)))) : h('p', { class: 'outfit-ask' }, 'Take another one from the rail.'),
      css ? h('div', { class: 'row' }, copyButton('Copy this outfit', () => css)) : '');
  };
  const cloths: HTMLElement[] = [];
  const labels = hung.map(({ name, shot }, i) => {
    const input = h('input', { type: 'radio', name: 'outfit', value: i, checked: i === 0 });
    input.addEventListener('change', () => tell(i));
    const page = h('span', { class: 'hung-page' }, h('i', { class: 'hung-strip', 'aria-hidden': 'true' }), h('img', { src: asset(shot.src), width: shot.width, height: shot.height, alt: '', loading: 'lazy', decoding: 'async' }));
    const cloth = h('span', { class: 'hung-cloth' }, h('img', { class: 'hung-hanger', src: './table/hanger.webp', width: 560, height: 368, alt: '', loading: 'lazy' }), page);
    cloths.push(cloth);
    return h('label', { class: 'hung' }, input, cloth, h('span', { class: 'hung-name' }, name));
  });
  const rail = h('div', { class: 'rail' }, h('fieldset', { class: 'rail-in' }, h('legend', { class: 'hidden' }, 'Outfits'), h('i', { class: 'rail-tube', 'aria-hidden': 'true' }), ...labels));
  tell(0);
  swing(rail, cloths);
  return h('section', { class: 'outfits', id: 'part-outfits', 'aria-labelledby': 'outfits-title' },
    h('div', { class: 'wrap section-head' },
      h('h2', { id: 'outfits-title' }, outfits.length === 3 ? 'Three other outfits' : 'Two other outfits'),
      h('p', {}, 'The same words, the same photos, the same order. Only the colours, the letters and the corners are different. Each one was put on the page and measured like every repair.')),
    rail, facts);
}
