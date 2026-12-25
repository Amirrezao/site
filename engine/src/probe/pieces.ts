/** The page cut into the pieces it was sewn from: sections, and the things that lie on them. */
import { hex, parseColor } from './color';
import type { Piece } from './contract';
import { boxOf, isSeen, looksLikeButton, ownText, short, words } from './dom';

const NAMES: Record<string, string> = { HEADER: 'Header', NAV: 'Menu', FOOTER: 'Footer', ASIDE: 'Side note', FORM: 'Form' };

function nameOf(el: Element, index: number): string {
  if (/^(HEADER|NAV|FOOTER)$/.test(el.tagName)) return NAMES[el.tagName]!;
  const heading = [...el.querySelectorAll('h1, h2, h3, h4')].find((h) => isSeen(h) && words(h));
  if (heading) return short(words(heading), 30);
  if (NAMES[el.tagName]) return NAMES[el.tagName]!;
  const text = words(el);
  if (text) return short(text, 24);
  return el.querySelector('img, picture, video') || el.matches('img, picture, video') ? 'Picture' : `Piece ${index + 1}`;
}

/** Walks down until the page really splits up. */
function sections(): Element[] {
  let list = [...document.body.children].filter(isSeen);
  for (let depth = 0; depth < 5; depth++) {
    const total = list.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
    const big = list.find((el) => el.getBoundingClientRect().height > total * 0.72 && el.children.length > 1 && !/^(HEADER|FOOTER|NAV)$/.test(el.tagName));
    if (!big) break;
    list = list.flatMap((el) => (el === big ? [...el.children].filter(isSeen) : [el]));
  }
  return list;
}

export function pieces(): Piece[] {
  return sections()
    .map((el) => ({ el, box: boxOf(el) }))
    .filter(({ el, box }) => box.h >= 22 && box.w >= screen.width * 0.5 && !el.matches('.quick-contact'))
    .sort((a, b) => a.box.y - b.box.y)
    .slice(0, 14)
    .map(({ el, box }, i) => {
      const parts: Piece['parts'] = [];
      const visit = (at: Element): void => {
        if (parts.length >= 22 || !isSeen(at)) return;
        const own = boxOf(at);
        if (at.matches('img, video, picture, canvas, iframe')) {
          if (own.w > 30 && own.h > 24) parts.push({ kind: 'picture', box: own, text: at.getAttribute('alt') ?? '' });
          return;
        }
        if (at.matches('input:not([type="hidden"]), select, textarea')) return void parts.push({ kind: 'field', box: own });
        if (looksLikeButton(at)) return void parts.push({ kind: 'button', box: own, text: short(words(at), 24) });
        if (/url\(/.test(getComputedStyle(at).backgroundImage) && own.w > 60 && own.h > 60) {
          const under = parseColor(getComputedStyle(at).backgroundColor);
          parts.push({ kind: 'picture', box: own, text: '', under: under[3] > 0.9 ? hex(under) : '' });
        }
        if (ownText(at).length > 1 && own.w > 8) {
          const range = document.createRange();
          range.selectNodeContents(at);
          const r = range.getBoundingClientRect();
          parts.push({ kind: 'words', box: { ...own, w: Math.min(own.w, Math.round(r.width)), h: Math.round(Math.min(own.h, r.height)) }, text: short(words(at), 40) });
          return;
        }
        for (const child of at.children) visit(child);
      };
      visit(el);
      return { name: nameOf(el, i), box, parts };
    });
}
