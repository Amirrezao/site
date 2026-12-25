import type { NightView, Report } from '@site/engine/types';
import { asset, calm } from '../config';
import { Compare } from './compare';
import { copyButton, h, say, thread } from './dom';
import { count, pair } from './format';
import { paper } from './paper';
import { play as sound } from './sound';

const LEAD: Record<NightView['state'], string> = {
  day: 'Almost 40% of the pages people open in Safari are opened on a device that is set to dark. This one doesn’t notice, and shines as brightly as by day.',
  torn: 'This page has the beginning of a dark version. Once the light is out, parts of it can’t be read.',
  own: 'This page has a version for the night. Some of its words are too pale.',
  dark: '',
};

/** How much light a picture gives off, next to a screen that is plain white. */
async function shine(src: string, share: number): Promise<number | null> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  try {
    await image.decode();
    const pen = new OffscreenCanvas(48, 104).getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight * share, 0, 0, 48, 104);
    const { data } = pen.getImageData(0, 0, 48, 104);
    const linear = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.2126 * linear(data[i]!) + 0.7152 * linear(data[i + 1]!) + 0.0722 * linear(data[i + 2]!);
    return sum / (data.length / 4);
  } catch {
    return null;
  }
}

/** The page in the evening. Pull the cord, and the room gets as dark as it is when most people pick up their phone. */
export function nightPart(report: Report): HTMLElement | null {
  const { night } = report;
  if (!night || night.state === 'dark' || (night.state === 'own' && !night.before.weak)) return null;
  const { before, after } = night.shots;
  const compare = new Compare({ scrolls: true, split: 100, label: 'The page at night' });
  compare.load({ before, after, anchors: report.shots.phone.anchors.filter(([a, b]) => a <= before.height && b <= after.height) });
  const day = h('img', { class: 'night-day', src: asset(report.shots.phone.before.src), width: 390, height: report.shots.phone.before.height, alt: '', loading: 'lazy', decoding: 'async' });
  const phone = h('div', { class: 'night-phone' }, compare.el, h('div', { class: 'night-day-frame', 'aria-hidden': 'true' }, day));

  const input = h('input', { type: 'checkbox', role: 'switch', switch: true, checked: true, 'aria-label': 'Light in the room' });
  const cord = h('label', { class: 'cord' }, input, h('i', { class: 'cord-line' }), h('i', { class: 'cord-bead' }));
  const light = h('dd', { class: 'pair' }, '…');
  const hint = h('p', { class: 'night-hint', 'aria-live': 'polite' }, 'Pull the cord of the lamp.');
  const same = night.says === 'only light' ? 'It asks browsers to stay bright.' : night.says === 'both' || night.says === 'dark' ? 'It tells browsers that it can be dark.' : 'It tells browsers nothing about the night.';

  const el = h('section', { class: 'night', id: 'part-night', 'aria-labelledby': 'night-title', 'data-light': 'on' },
    h('div', { class: 'wrap night-grid' },
      h('div', { class: 'night-words' },
        h('h2', { id: 'night-title' }, 'At night'),
        h('p', { class: 'night-lead' }, LEAD[night.state], night.state === 'day' ? h('a', { class: 'night-source', href: 'https://webkit.org/blog/18541/introducing-adaptive-dark-mode/' }, 'Where the number is from') : null),
        h('dl', { class: 'night-facts' },
          h('div', {}, h('dt', {}, 'Light from the screen, next to a plain white one'), light),
          h('div', {}, h('dt', {}, 'The palest words'), h('dd', { class: 'pair' }, ...pair(night.before.lowest, night.after.lowest, 'ratio'))),
          h('div', {}, h('dt', {}, 'Text too pale to read easily'), h('dd', { class: 'pair' }, h('span', { class: 'was' }, count(night.before.weak, 'piece')), thread(), h('span', { class: 'hidden' }, ' to '), h('b', { class: 'is' }, night.after.weak || 'none')))),
        night.css
          ? h('details', { class: 'code' },
            h('summary', {}, 'Show the CSS for the night'),
            h('p', {}, `${night.state === 'own' ? 'Only the pale words got a new colour.' : 'Mixed from the page’s own colours, put on the page and measured in the dark. Photos stay as they are.'} ${same} Since version 27.3, Safari can darken bright pages by itself for people who want that, and leaves a page alone that has lines like these.`),
            h('pre', { tabindex: 0 }, h('code', {}, night.css)), copyButton('Copy it', () => night.css))
          : null,
        paper(before.src, after.src)),
      h('div', { class: 'night-room' },
        h('div', { class: 'lamp', 'aria-hidden': 'true' }, h('img', { class: 'lamp-off', src: './table/lamp-off.webp', width: 600, height: 517, alt: '', loading: 'lazy' }), h('img', { class: 'lamp-on', src: './table/lamp-on.webp', width: 600, height: 517, alt: '', loading: 'lazy' })),
        cord, phone, hint)));

  // The phone lights up the room as long as the page on it is bright.
  const glow: [number, number] = [0.8, 0.05];
  const dim = (): void => {
    const share = Number(compare.range.value) / 100;
    phone.style.setProperty('--glow', String(Math.sqrt(glow[0] * share + glow[1] * (1 - share))));
  };
  compare.range.addEventListener('input', dim);
  compare.el.addEventListener('slide', dim);
  dim();
  void Promise.all([shine(asset(before.src), 844 / before.height), shine(asset(after.src), 844 / after.height)]).then(([a, b]) => {
    if (a === null || b === null) return light.parentElement!.remove();
    [glow[0], glow[1]] = [a, b];
    light.replaceChildren(...pair(Math.max(1, a * 100), Math.max(1, b * 100), 'percent'));
    dim();
  });

  let sliding = 0;
  const slideTo = (to: number): void => {
    cancelAnimationFrame(sliding);
    const from = Number(compare.range.value);
    const start = performance.now() + (to < 100 ? 900 : 0);
    if (calm.matches || to === 100) {
      compare.set(to);
      return dim();
    }
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - start) / 1300));
      compare.set(from + (to - from) * (1 - (1 - t) ** 3));
      dim();
      if (t < 1) sliding = requestAnimationFrame(step);
    };
    sliding = requestAnimationFrame(step);
  };
  compare.el.addEventListener('pointerdown', () => cancelAnimationFrame(sliding));

  const switchTo = (on: boolean): void => {
    el.dataset.light = on ? 'on' : 'off';
    input.checked = on;
    sound('snap');
    slideTo(on ? 100 : 46);
    hint.textContent = on ? 'Pull the cord of the lamp.' : 'Drag across the page. On the left as it was found, on the right with a night of its own.';
    say(on ? 'The light is on' : 'The light is off');
  };
  input.addEventListener('change', () => switchTo(input.checked));

  // The cord can be pulled, too. It gives a little, clicks, and jumps back.
  let [from, clicked] = [-1, false];
  cord.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    [from, clicked] = [event.clientY, false];
    cord.setPointerCapture(event.pointerId);
  });
  cord.addEventListener('pointermove', (event) => {
    if (from < 0) return;
    const way = Math.max(0, Math.min(46, (event.clientY - from) * 0.8));
    cord.style.setProperty('--pulled', `${way}px`);
    if (way > 24 && !clicked) {
      clicked = true;
      navigator.vibrate?.(8);
      switchTo(!input.checked);
    }
  });
  for (const name of ['pointerup', 'pointercancel'] as const) {
    cord.addEventListener(name, () => {
      from = -1;
      cord.style.setProperty('--pulled', '0px');
    });
  }
  cord.addEventListener('click', (event) => {
    // The pull has done it already, and the click at the end of it must not undo it.
    if (clicked) event.preventDefault();
    clicked = false;
  });
  return el;
}
