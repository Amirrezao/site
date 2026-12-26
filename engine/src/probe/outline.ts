import { contrast, hex, parseColor } from './color';
import { backdrop, boxOf, isSeen, looksLikeButton, ownText, pathOf, selectorFor, textElements, words, wordsInSight } from './dom';
import type { Outline } from './contract';

const TAGS: Record<string, string> = { A: 'link', BUTTON: 'button', IMG: 'picture', INPUT: 'field', SELECT: 'field', TEXTAREA: 'field' };

/**
 * A short written description of the page, in reading order: what each element says,
 * where it sits and how it looks. It travels to the model together with the screenshot.
 */
export function outline(max: number): Outline {
  const picked = new Set<Element>(textElements(400));
  for (const el of document.querySelectorAll('img, input:not([type="hidden"]), select, textarea, button')) {
    if (isSeen(el)) picked.add(el);
  }
  const all = [...picked]
    .map((el) => ({ el, box: boxOf(el) }))
    .filter(({ box }) => box.w > 6 && box.h > 6)
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  // The first screens matter most: keep them whole and thin out the rest.
  const near = all.filter(({ box }) => box.y < screen.height * 2.5);
  const far = all.filter(({ box, el }) => box.y >= screen.height * 2.5 && (/^H[1-4]$/.test(el.tagName) || looksLikeButton(el)));
  const kept = [...near.slice(0, Math.round(max * 0.75)), ...far].slice(0, max);

  return {
    title: document.title.trim().slice(0, 120),
    description: document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim().slice(0, 200) ?? '',
    language: document.documentElement.lang || '',
    items: kept.map(({ el, box }, index) => {
      const style = getComputedStyle(el);
      let look: string;
      if (el instanceof HTMLImageElement) {
        look = `file ${el.naturalWidth}x${el.naturalHeight}`;
      } else if (words(el) && !wordsInSight(el).length) {
        look = 'an icon, its words are for screen readers only';
      } else {
        const b = backdrop(el);
        const ink = parseColor(style.color);
        const pair = b.picture ? 'on a picture' : `on ${hex(b.color)} (${contrast(ink, b.color).toFixed(1)})`;
        look = `${Math.round(parseFloat(style.fontSize))}px/${style.fontWeight} ${hex(ink)} ${pair}`;
      }
      const text = el instanceof HTMLImageElement
        ? el.alt || `(no description) ${el.currentSrc.split('/').pop()?.slice(0, 40) ?? ''}`
        : ownText(el) || words(el) || el.getAttribute('placeholder') || '';
      return {
        id: `r${index + 1}`,
        tag: looksLikeButton(el) ? 'button' : TAGS[el.tagName] ?? el.tagName.toLowerCase(),
        text: text.slice(0, 110),
        box,
        look,
        path: pathOf(el),
        selector: selectorFor(el),
      };
    }),
  };
}
