/** One look at a page, for holding it against itself in another year. */
import { contrast, parseColor } from './color';
import type { Glance } from './contract';
import { backdrop, isAsleep, isPainted, isSeen, ownText, textElements, words, zoom } from './dom';

const flat = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Which of these words are still somewhere on the page. */
export function stillSays(texts: string[]): boolean[] {
  const all = flat(words(document.body));
  return texts.map((text) => all.includes(flat(text.replace(/…$/, ''))));
}

export function glance(): Glance {
  const texts = textElements(700);
  const sizes = texts.filter((el) => ownText(el).length > 2).map((el) => parseFloat(getComputedStyle(el).fontSize) * zoom());
  const values = texts
    .filter((el) => !isPainted(el) && !isAsleep(el) && !backdrop(el).picture)
    .map((el) => contrast(parseColor(getComputedStyle(el).color), backdrop(el).color));
  return {
    pictures: [...document.images].filter((i) => isSeen(i) && i.naturalWidth > 24).length,
    words: (words(document.body).match(/[\p{L}\p{N}’'-]+/gu) ?? []).length,
    smallest: Math.round(Math.min(99, ...sizes) * 10) / 10,
    contrast: Math.round(Math.min(21, ...values) * 10) / 10,
  };
}
