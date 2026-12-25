/** What a ruler says about one single element. The pocket tape asks this for whatever somebody points at. */
import { contrast, parseColor } from './color';
import type { Unit } from '../types';
import { backdrop, forget, looksLikeButton, needed, ownText, short, words } from './dom';

export interface PointFact {
  label: string;
  /** A measured value, or a word where there is nothing to count. */
  value: number | string;
  unit?: Unit;
  goal: string;
  fine: boolean;
}

export interface Point {
  el: Element;
  kind: 'words' | 'button' | 'field' | 'picture' | 'box';
  text: string;
  facts: PointFact[];
}

const round = (n: number, digits = 1): number => Number(n.toFixed(digits));

/** The thing somebody means when the pointer is on `el`: a whole button, not the word inside it. */
function meant(el: Element): Element {
  const press = el.closest('a[href], button, [role="button"], input, select, textarea, summary');
  if (press && (press.matches('input, select, textarea') || looksLikeButton(press))) return press;
  for (let at: Element | null = el, up = 0; at && at !== document.body && up < 3; at = at.parentElement, up++) if (ownText(at).length > 1) return at;
  return el;
}

function linesIn(el: Element): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  const tops: number[] = [];
  for (const r of range.getClientRects()) if (r.width > 1 && !tops.some((t) => Math.abs(t - r.top) < r.height * 0.6)) tops.push(r.top);
  return tops.length;
}

function wordFacts(el: Element): PointFact[] {
  const style = getComputedStyle(el);
  const behind = backdrop(el);
  const need = needed(style);
  const ratio = round(contrast(parseColor(style.color), behind.color));
  const size = parseFloat(style.fontSize);
  const text = words(el);
  const lines = linesIn(el);
  const least = text.length > 80 ? 16 : 12;
  const facts: PointFact[] = [
    behind.picture
      ? { label: 'Contrast', value: 'on a photo', goal: 'Look at the brightest spot', fine: true }
      : { label: 'Contrast', value: ratio, unit: 'ratio', goal: `${need}:1 or more`, fine: ratio >= need },
    { label: 'Letters', value: round(size), unit: 'px', goal: `${least} px or more`, fine: size >= least },
  ];
  if (lines > 2) {
    const leading = round((parseFloat(style.lineHeight) || size * 1.2) / size, 2);
    const long = Math.round(text.length / lines);
    facts.push({ label: 'Line height', value: leading, unit: 'times', goal: '1.4 or more', fine: leading >= 1.4 });
    facts.push({ label: 'Letters in a line', value: long, unit: 'number', goal: '85 or fewer', fine: long <= 85 });
  }
  return facts;
}

const nameOf = (el: Element): string =>
  (el.getAttribute('aria-label') ?? '').trim() || words(el) || [...((el as HTMLInputElement).labels ?? [])].map(words).join(' ') ||
  (el.querySelector('img[alt]')?.getAttribute('alt') ?? '').trim() || (el.getAttribute('title') ?? '').trim();

export function measureAt(under: Element): Point {
  forget();
  const el = meant(under);
  const r = el.getBoundingClientRect();
  if (el.matches('img, video, canvas, picture')) {
    const image = el instanceof HTMLImageElement ? el : el.querySelector('img');
    const facts: PointFact[] = [];
    if (image?.naturalWidth && !/\.svg(\?|$)/i.test(image.currentSrc)) {
      const times = round(image.naturalWidth / Math.max(1, r.width));
      facts.push({ label: 'Size of the file', value: `${image.naturalWidth} × ${image.naturalHeight}`, goal: 'Up to 2 times the size it is shown', fine: times <= 2.2 });
    }
    if (image) facts.push({ label: 'Description', value: image.hasAttribute('alt') ? (image.alt ? 'yes' : 'empty') : 'none', goal: 'A few words, or empty when it only decorates', fine: image.hasAttribute('alt') });
    return { el, kind: 'picture', text: short(image?.alt ?? '', 60), facts };
  }
  const field = el.matches('input, select, textarea');
  if (field || looksLikeButton(el)) {
    const name = nameOf(el);
    const inner = [...el.querySelectorAll('*')].find((c) => ownText(c).length > 1) ?? el;
    return {
      el, kind: field ? 'field' : 'button', text: short(name, 60),
      facts: [
        { label: 'Height', value: Math.round(r.height), unit: 'px', goal: '44 px for a thumb', fine: r.height >= 43.5 },
        { label: 'Name', value: name ? 'yes' : 'none', goal: 'Something a screen reader can say', fine: !!name },
        ...(words(el) ? wordFacts(inner) : []),
      ],
    };
  }
  const text = ownText(el);
  return text.length > 1 ? { el, kind: 'words', text: short(words(el), 60), facts: wordFacts(el) } : { el, kind: 'box', text: '', facts: [] };
}
