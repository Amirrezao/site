/**
 * The label in the collar: what people see of this page before they open it, when somebody sends
 * the link. Reads the one that is there, and sews a better one from the page's own words, letters,
 * colours and photo.
 */
import { facts } from './business';
import { contrast, hex, luminance, parseColor, pushApart, toOklch, fromOklch, type Rgba } from './color';
import { boxOf, isSeen, looksLikeButton, pageUrl, short, textElements, words } from './dom';
import type { LabelNow, LabelWords } from './contract';
import { images } from './pictures';

const HOST = 'site-label';
/** The shape that chats and feeds ask for. */
const SIZE = { width: 1200, height: 630 };

const tag = (...names: string[]): string => {
  for (const name of names) {
    const found = document.head.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content')?.trim();
    if (found) return found;
  }
  return '';
};

/** Titles that could belong to anybody. */
const EMPTY = /^(home|homepage|index|untitled|welcome|new page|start|startseite|accueil|inicio)\b[\s!.|–-]*$/i;

const load = (src: string, patience: number): Promise<HTMLImageElement | null> =>
  new Promise((done) => {
    const image = new Image();
    const late = setTimeout(() => done(null), patience);
    image.onload = () => {
      clearTimeout(late);
      done(image);
    };
    image.onerror = () => {
      clearTimeout(late);
      done(null);
    };
    image.src = src;
  });

/** What the page says about itself in its head, and whether the picture it names really arrives. */
export async function labelNow(): Promise<LabelNow> {
  const picture = tag('og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src');
  let [size, bytes]: [LabelNow['size'], number] = [null, 0];
  if (picture) {
    const src = new URL(picture, pageUrl()).href;
    const image = await load(src, 2500);
    if (image) {
      size = [image.naturalWidth, image.naturalHeight];
      bytes = await fetch(src, { cache: 'force-cache', signal: AbortSignal.timeout(1500) }).then((r) => (r.ok ? r.blob() : null)).then((b) => b?.size ?? 0).catch(() => 0);
    }
  }
  return {
    title: tag('og:title', 'twitter:title') || document.title.trim(),
    text: tag('og:description', 'twitter:description', 'description'),
    site: tag('og:site_name'),
    picture,
    whole: /^https?:\/\//i.test(picture),
    size,
    bytes,
    address: pageUrl().host.replace(/^www\./, ''),
  };
}

/** The first words on the page that say something, cut where a sentence ends. */
function ownWords(): string {
  for (const el of textElements(300)) {
    if (el.closest('nav, header nav, footer, form, table, button, a')) continue;
    const text = words(el);
    if (text.length < 60 || !/[.!?…。]/.test(text)) continue;
    const sentences = text.match(/[^.!?…。]+[.!?…。]+/g) ?? [text];
    let out = '';
    for (const s of sentences) {
      if (out && (out + s).length > 155) break;
      out += s;
    }
    return short(out.trim(), 155);
  }
  return '';
}

/** Words for the label. Nothing is made up: all of it is already on the page. */
export function labelWords(better?: string): LabelWords {
  const now = { title: tag('og:title') || document.title.trim(), text: tag('og:description', 'description') };
  const name = tag('og:site_name') || facts().name.text;
  const heading = [...document.querySelectorAll('h1, h2')].find((el) => isSeen(el) && words(el).length > 8 && !/^welcome\b/i.test(words(el)));
  const says = heading ? words(heading) : '';
  const text = now.text.length >= 40 ? now.text : better || ownWords();
  let title = now.title.length >= 5 && !EMPTY.test(now.title) ? now.title : name;
  // A name alone says who, and not what.
  if (title && title === name && says && !says.includes(name) && title.length + says.length < 62) title = `${name}: ${says}`;
  return { title: short(title || says || pageUrl().host, 70), text: short(text, 155), site: name, line: says && says.length < 74 ? says : (text.match(/^[^.!?]+[.!?]/)?.[0] ?? '').slice(0, 74) };
}

/** A ground for the words: the strongest dark colour of the page, or the colour of its buttons made deeper. */
function groundOf(): Rgba {
  const seen: { c: Rgba; weight: number }[] = [];
  for (const el of [...document.querySelectorAll('header, footer, section, nav, a, button, [class*="logo" i], h1, h2')].slice(0, 300)) {
    if (!isSeen(el)) continue;
    const style = getComputedStyle(el);
    const box = boxOf(el);
    const button = looksLikeButton(el);
    const paint = parseColor(style.backgroundColor);
    if (paint[3] > 0.9) seen.push({ c: paint, weight: (button ? 9000 : Math.min(9000, box.w * box.h * 0.08)) * (0.25 + toOklch(paint)[1] * 5) });
    if (/^H[12]$/.test(el.tagName) || el.closest('[class*="logo" i]')) seen.push({ c: parseColor(style.color), weight: 9000 * (0.1 + toOklch(parseColor(style.color))[1] * 5) });
  }
  const best = seen.filter(({ c }) => luminance(c) < 0.75).sort((a, b) => b.weight - a.weight)[0]?.c;
  if (!best) return [30, 32, 38, 1];
  const [l, c, h] = toOklch(best);
  return parseColor(hex(fromOklch([Math.min(l, 0.4), Math.min(c, 0.13), h])));
}

/** Where to cut a photo that is too wide: the part with the most in it stays, and empty walls go. In percent, for CSS. */
function focusOf(image: HTMLImageElement, shape: number): number {
  const [w, h] = [96, Math.max(8, Math.round((96 * image.naturalHeight) / image.naturalWidth))];
  const width = Math.round(h * shape);
  if (width >= w) return 50;
  try {
    const pen = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(image, 0, 0, w, h);
    const { data } = pen.getImageData(0, 0, w, h);
    const light = (x: number, y: number): number => data[(y * w + x) * 4]! * 0.3 + data[(y * w + x) * 4 + 1]! * 0.6 + data[(y * w + x) * 4 + 2]! * 0.1;
    const busy = Array.from({ length: w - 1 }, (_, x) => {
      let sum = 0;
      for (let y = 0; y < h - 1; y++) {
        const i = (y * w + x) * 4;
        const strong = Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
        sum += Math.abs(light(x + 1, y) - light(x, y)) + Math.abs(light(x, y + 1) - light(x, y)) + strong * 0.35;
      }
      return sum;
    });
    let [best, start] = [-1, 0];
    for (let x = 0; x <= w - 1 - width; x++) {
      const sum = busy.slice(x, x + width).reduce((a, b) => a + b, 0);
      if (sum > best) [best, start] = [sum, x];
    }
    return Math.round((start / (w - 1 - width || 1)) * 100);
  } catch {
    return 50;
  }
}

/** Lays the new label over the top left corner of the page, ready to be photographed. */
export async function sewLabel(better?: string): Promise<LabelWords> {
  dropLabel();
  const text = labelWords(better);
  const good = (i: { src: string; shown: [number, number] }): boolean => i.shown[0] >= 220 && i.shown[1] >= 130 && !/logo|icon|avatar/i.test(i.src) && !/\.svg([?#]|$)/i.test(i.src);
  const weight = (i: { shown: [number, number]; y: number }): number => (i.shown[0] * i.shown[1]) / (1 + i.y / 1500);
  let photo: { src: string } | null = null;
  let at = 50;
  for (const image of images().filter(good).sort((a, b) => weight(b) - weight(a)).slice(0, 3)) {
    const file = await load(image.src, 2500);
    if (!file || file.naturalWidth < 500 || file.naturalHeight < 300) continue;
    photo = image;
    at = focusOf(file, 636 / SIZE.height);
    break;
  }
  const ground = groundOf();
  const ink = pushApart([245, 244, 240, 1], ground, 9) ?? [255, 255, 255, 1];
  const quiet = pushApart(ground, ground, 5.2) ?? ink;
  const logo = [...document.querySelectorAll('[class*="logo" i], [class*="brand" i], header a, h1')].find((el) => isSeen(el) && words(el).length > 1);
  const head = [...document.querySelectorAll('h1, h2')].find(isSeen) ?? document.body;
  const face = (el: Element): string => getComputedStyle(el).fontFamily.replace(/"/g, "'");
  const host = document.createElement('div');
  host.id = HOST;
  host.style.cssText = `all:initial;position:absolute;left:0;top:0;width:${SIZE.width}px;height:${SIZE.height}px;z-index:2147483647`;
  const root = host.attachShadow({ mode: 'open' });
  const el = (kind: string, style: string, say = ''): HTMLElement => {
    const made = document.createElement(kind);
    made.style.cssText = style;
    made.textContent = say;
    return made;
  };
  const card = el('div', `position:absolute;inset:0;display:flex;overflow:hidden;background:${hex(ground)};color:${hex(ink)}`);
  const side = el('div', `box-sizing:border-box;width:${photo ? '47%' : '100%'};padding:58px 54px 50px;display:flex;flex-direction:column`);
  const name = el('div', `font:${getComputedStyle(logo ?? head).fontWeight} 78px/1.05 ${face(logo ?? head)};overflow-wrap:anywhere;white-space:pre-wrap`, text.site || text.title);
  const line = el('div', `margin-top:auto;font:${Math.min(600, Number(getComputedStyle(head).fontWeight) || 500)} 42px/1.22 ${face(head)}`, text.line === text.site ? '' : text.line);
  const where = el('div', `margin-top:30px;font:400 24px/1.2 ${face(document.body)};color:${hex(contrast(quiet, ground) > 4.5 ? quiet : ink)}`, pageUrl().host.replace(/^www\./, ''));
  side.append(name, line, where);
  card.append(side);
  if (photo) card.append(el('div', `flex:1;background:url("${photo.src.replace(/"/g, '%22')}") ${at}% 50%/cover`));
  root.append(card);
  document.documentElement.append(host);
  // Long names get smaller letters instead of a second and a third line.
  for (let size = 78; size > 34 && (name.scrollWidth > name.clientWidth + 1 || name.offsetHeight > size * 2.2 || side.scrollHeight > SIZE.height); size -= 4) name.style.fontSize = `${size - 4}px`;
  for (let size = 42; size > 26 && side.scrollHeight > SIZE.height; size -= 2) line.style.fontSize = `${size - 2}px`;
  return text;
}

/** Shows the picture that is named today, cut the way most apps cut it. */
export async function showLabelPicture(src: string): Promise<boolean> {
  dropLabel();
  const image = await load(new URL(src, pageUrl()).href, 2500);
  if (!image) return false;
  const host = document.createElement('div');
  host.id = HOST;
  host.style.cssText = `all:initial;position:absolute;left:0;top:0;width:${SIZE.width}px;height:${SIZE.height}px;z-index:2147483647;background:#fff url("${image.src.replace(/"/g, '%22')}") center/cover`;
  document.documentElement.append(host);
  return true;
}

export function dropLabel(): void {
  document.getElementById(HOST)?.remove();
}
