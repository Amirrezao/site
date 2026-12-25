/**
 * How far something is from a thumb. A customer who wants to call has to find the number first and
 * press it afterwards, so this counts screens to scroll, and it can put what people come for at the
 * bottom of the screen, where a thumb already is.
 */
import { chroma, contrast, hex, luminance, over, parseColor, pushApart, type Rgba } from './color';
import type { BarItem, Change } from './contract';
import { backdrop, boxOf, isSeen, looksLikeButton, textElements, words } from './dom';
import { plainPhone } from './phone';

const isFixed = (el: Element): boolean => {
  for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) if (getComputedStyle(at).position === 'fixed') return true;
  return false;
};

/** Screens people have to scroll until all of this is in view. 0 when it is there from the start. */
export function screensTo(el: Element, tall = screen.height): number {
  if (isFixed(el)) return 0;
  const { y, h } = boxOf(el);
  return Math.max(0, Math.round(((y + h - tall) / tall) * 10) / 10);
}

export interface WayToCall {
  el: Element;
  text: string;
  tel: string;
  /** Can be pressed. Without a link the number has to be copied by hand. */
  link: boolean;
  screens: number;
}

/** Every number on the page, the one that is the least work first. */
export function waysToCall(tall = screen.height): WayToCall[] {
  const ways: WayToCall[] = [];
  for (const el of document.querySelectorAll('a[href^="tel:"]')) {
    if (isSeen(el)) ways.push({ el, text: words(el), tel: el.getAttribute('href')!.slice(4).trim(), link: true, screens: screensTo(el, tall) });
  }
  for (const el of textElements()) {
    const phone = plainPhone(el);
    if (phone) ways.push({ el, ...phone, link: false, screens: screensTo(el, tall) });
  }
  // Copying a number by hand is about as much trouble as one more screen.
  const work = (w: WayToCall): number => w.screens + (w.link ? 0 : 1);
  return ways.sort((a, b) => work(a) - work(b));
}

/** The words on the bar, in the language of the page: call, opening hours, the way there. */
const WORDS: Record<string, [string, string, string]> = {
  en: ['Call', 'Hours', 'Directions'],
  de: ['Anrufen', 'Öffnungszeiten', 'Route'],
  fr: ['Appeler', 'Horaires', 'Itinéraire'],
  es: ['Llamar', 'Horario', 'Cómo llegar'],
  it: ['Chiama', 'Orari', 'Indicazioni'],
  nl: ['Bellen', 'Openingstijden', 'Route'],
  pt: ['Ligar', 'Horário', 'Como chegar'],
  tr: ['Ara', 'Saatler', 'Yol tarifi'],
  fa: ['تماس', 'ساعت کار', 'مسیر'],
  ar: ['اتصال', 'ساعات العمل', 'الاتجاهات'],
};

export const barWords = (language: string): [string, string, string] => WORDS[language.slice(0, 2).toLowerCase()] ?? WORDS.en!;

/** The bar borrows its colours and its corners from the main button, so it looks as if it had always been there. */
function look(): { ground: string; ink: string; round: string } {
  const page = backdrop(document.body).color;
  const button = [...document.querySelectorAll('a[href], button, input[type="submit"]')]
    .filter((el) => looksLikeButton(el) && isSeen(el) && !el.closest('nav') && getComputedStyle(el).backgroundImage === 'none')
    .map((el) => ({ el, box: boxOf(el) }))
    .filter(({ box }) => box.y < screen.height * 2)
    .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0]?.el;
  // Without a button to borrow from, the strongest colour of the headings and links is made deep enough.
  const own = [...document.querySelectorAll('h1, h2, h3, a')].filter(isSeen).slice(0, 40)
    .map((el) => parseColor(getComputedStyle(el).color)).sort((a, b) => chroma(b) - chroma(a))[0];
  let ink: Rgba = [255, 255, 255, 1];
  let ground: Rgba = (own && chroma(own) > 0.04 && pushApart(own, ink, 5)) || [27, 35, 64, 1];
  let round = '8px';
  if (button) {
    const style = getComputedStyle(button);
    const own = over(parseColor(style.backgroundColor), backdrop(button.parentElement ?? document.body).color);
    const letters = over(parseColor(style.color), own);
    round = `${Math.min(26, parseFloat(style.borderTopLeftRadius) || 0)}px`;
    // An outlined button has the colour of the page. Then the bar takes its letters as the ground.
    if (contrast(own, page) >= 1.8) [ground, ink] = [own, letters];
    else if (contrast(letters, page) >= 4.5) [ground, ink] = [letters, page];
  }
  if (contrast(ground, ink) < 4.5) {
    const lighter = luminance(ink) > luminance(ground);
    ink = lighter ? [255, 255, 255, 1] : [20, 20, 24, 1];
    ground = contrast(ground, ink) >= 4.5 ? ground : (pushApart(ground, ink, 4.5) ?? [27, 35, 64, 1]);
    if (contrast(ground, ink) < 4.5) ink = [255, 255, 255, 1];
  }
  return { ground: hex(ground), ink: hex(ink), round };
}

/** True when something of the site already sits where the bar would go. */
const isTaken = (): boolean => {
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  return [w * 0.2, w * 0.5, w * 0.8].some((x) => {
    const el = document.elementFromPoint(x, h - 30);
    return el !== null && !el.closest('.quick-contact') && isFixed(el);
  });
};

const BAR_HEIGHT = 52;

/** The name under which a link finds a place on this page. The nearest one that already exists is good enough. */
export function anchorOf(el: Element, wished: string): string {
  const top = el.getBoundingClientRect().top;
  for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
    if (at.id && top - at.getBoundingClientRect().top < screen.height * 0.35) return at.id;
  }
  let name = wished;
  for (let i = 2; document.getElementById(name); i++) name = `${wished}-${i}`;
  return name;
}

/** One bar at the bottom of the screen for everything that was too far away. */
export function planBar(items: BarItem[]): Change | null {
  if (!items.length || isTaken()) return null;
  return { kind: 'bar', rule: items[0]!.rule, items, look: look() };
}

/** The same bar as CSS. It stays off larger screens, where the page has room for all of it. */
export function barCss({ look: { ground, ink, round } }: Extract<Change, { kind: 'bar' }>): string {
  const line = luminance(parseColor(ink)) > 0.5 ? '255 255 255' : '0 0 0';
  return `.quick-contact {
  all: revert;
  position: fixed;
  inset: auto 10px calc(10px + env(safe-area-inset-bottom));
  z-index: 900;
  display: flex;
  flex-wrap: wrap;
  overflow: hidden;
  border-radius: ${round};
  background: ${ground};
}

.quick-contact a {
  all: revert;
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: ${BAR_HEIGHT}px;
  padding: 0 12px;
  color: ${ink};
  font-size: 17px;
  font-weight: 700;
  text-decoration: none;
}

.quick-contact a + a {
  border-inline-start: 1px solid rgb(${line} / 0.3);
}

body {
  padding-bottom: ${BAR_HEIGHT + 20}px;
}`;
}
