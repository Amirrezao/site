import type { Blank, Report, View } from '@site/engine/types';
import type { Compare } from './compare';
import { h, s } from './dom';

type Eye = 'plain' | 'squint' | 'red-green' | 'sun' | 'blank';

const EYES: Record<Eye, { name: string; text: string }> = {
  plain: { name: 'Your eyes', text: '' },
  squint: { name: 'Squint', text: 'An old trick of designers: blur the page until you can’t read it. What still stands out is what visitors see first.' },
  'red-green': { name: 'Red-green', text: 'About one man in twelve mixes up red and green. This is close to what a page looks like without green cones.' },
  sun: { name: 'In the sun', text: 'Outdoors, daylight lies on top of the screen and pale things disappear into it.' },
  blank: { name: 'No photos', text: 'A weak connection, and none of the photos has arrived. What stands there instead is what the page says about them.' },
};

/** Filters for the picture. The colours are worked out in linear light, the way eyes add them up. */
function lenses(): SVGElement {
  const matrix = '0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.01182 0.04294 0.968881 0 0  0 0 0 1 0';
  const glare = (tag: string): SVGElement => s(tag, { type: 'linear', slope: 0.66, intercept: 0.34 });
  return s('svg', { width: 0, height: 0, class: 'lenses', 'aria-hidden': 'true' },
    s('filter', { id: 'eye-red-green' }, s('feColorMatrix', { type: 'matrix', values: matrix })),
    s('filter', { id: 'eye-sun' }, s('feComponentTransfer', {}, glare('feFuncR'), glare('feFuncG'), glare('feFuncB'))));
}

const frame = ({ box, alt, under }: Blank, page: { width: number; height: number }): HTMLElement => {
  const place = `left:${(box.x / page.width) * 100}%;top:${(box.y / page.height) * 100}%;width:${(box.w / page.width) * 100}%;height:${(box.h / page.height) * 100}%`;
  if (under !== undefined) {
    // The words on a background photo stay, and what matters is the colour that is left behind them.
    return h('span', { class: `blank ground${under ? ' has-colour' : ''}`, style: `${place}${under ? `;background-color:${under}` : ''}` },
      h('span', {}, under ? 'A plain colour, and the words on it stay readable' : 'White, and the white words on it are gone'));
  }
  return h('span', { class: `blank${alt ? '' : ' is-mute'}`, style: place }, h('span', {}, alt || 'Nothing. It has no description'));
};

/** One picture, seen by somebody else. */
export function eyesControl(report: Report, compare: Compare, view: () => View): { el: HTMLElement; refresh: () => void } {
  let eye: Eye = 'plain';
  const text = h('p', { class: 'eyes-text', 'aria-live': 'polite' });
  const strength = h('input', { type: 'range', id: 'squint', min: 1, max: 9, step: 0.5, value: 4, 'aria-label': 'How much to squint' });
  const extra = h('div', { class: 'eyes-extra' });
  const pairs = report.eyes?.pairs ?? [];

  const refresh = (): void => {
    compare.el.dataset.eye = eye;
    const k = Number(strength.value);
    compare.el.style.setProperty('--squint', { plain: 'none', blank: 'none', squint: `blur(${k}px) contrast(${1 + k / 30})`, 'red-green': 'url(#eye-red-green)', sun: 'url(#eye-sun)' }[eye]);
    const blanks = report.eyes?.blanks[view()];
    const page = report.shots[view()];
    compare.cover(eye === 'blank' && blanks ? {
      before: blanks.before.map((b) => frame(b, page.before)),
      after: blanks.after.map((b) => frame(b, page.after)),
    } : null);
    text.textContent = EYES[eye].text;
    extra.replaceChildren(...(eye === 'squint' ? [strength] : eye === 'red-green' ? pairs.map((p) => h('p', { class: 'twins' },
      h('span', { class: 'twin', style: `--a:${p.a};--b:${p.b}` }), h('span', { class: 'twin', style: `--a:${p.seen[0]};--b:${p.seen[1]}` }),
      `${p.use[0]} and ${p.use[1]} turn into one colour. A word or a sign next to them would tell them apart.`)) : []));
  };
  strength.addEventListener('input', refresh);

  const has: Eye[] = ['plain', 'squint', 'red-green', 'sun', ...(report.eyes ? ['blank' as const] : [])];
  const el = h('div', { class: 'eyes' },
    h('fieldset', {}, h('legend', {}, 'See it with'),
      ...has.map((name) => {
        const input = h('input', { type: 'radio', name: 'eye', value: name, checked: name === eye });
        input.addEventListener('change', () => {
          eye = name;
          refresh();
        });
        return h('label', {}, input, h('span', {}, EYES[name].name));
      })),
    text, extra, lenses());
  return { el, refresh };
}
