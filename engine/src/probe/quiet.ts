import { fold, viewWidth, zoom } from './dom';

/** Consent banners hide the page they sit on, so they are set aside before looking at it. */
export function setAsideBanners(): number {
  const about = /cookie|consent|gdpr|privacy|datenschutz|confidentialit|privacidad|usercentrics|onetrust|sp_message/i;
  const least = viewWidth() * fold() * 0.06;
  let hidden = 0;
  const hide = (el: HTMLElement): void => {
    el.style.setProperty('display', 'none', 'important');
    hidden++;
  };
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    // Some banners live in a small world of their own, where the page cannot see their words.
    if (el.shadowRoot && about.test(`${el.id} ${el.tagName} ${(el.shadowRoot.textContent ?? '').slice(0, 3000)}`)) {
      hide(el);
      continue;
    }
    if (!/^(DIV|SECTION|ASIDE|DIALOG|FORM|IFRAME)$/.test(el.tagName)) continue;
    const style = getComputedStyle(el);
    if (style.position !== 'fixed' && style.position !== 'sticky') continue;
    const box = el.getBoundingClientRect();
    if (box.width * box.height < least) continue;
    const named = about.test(`${el.id} ${el.className} ${el.title} ${el instanceof HTMLIFrameElement ? el.src : ''}`);
    if (named || about.test((el.innerText || '').slice(0, 600))) hide(el);
  }
  if (hidden) {
    for (const el of [document.documentElement, document.body]) {
      if (/hidden|clip/.test(getComputedStyle(el).overflowY)) el.style.setProperty('overflow', 'visible', 'important');
    }
  }
  return hidden;
}

/** Laptops ignore the viewport line, so it may not hold the page at the width of a phone. */
export function asLaptop(): void {
  let line = document.head.querySelector('meta[name="viewport"]');
  if (!line) {
    line = document.createElement('meta');
    line.setAttribute('name', 'viewport');
    document.head.append(line);
  }
  line.setAttribute('content', 'width=device-width, initial-scale=1');
}

const HIDE = 'site-hide-words';

/** Makes chosen words transparent for one screenshot, so what is painted behind them can be read. */
export function hideWords(paths: string[]): void {
  const style = document.createElement('style');
  style.id = HIDE;
  style.textContent = `[data-${HIDE}], [data-${HIDE}] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; }`;
  document.head.append(style);
  for (const path of paths) document.querySelector(path)?.setAttribute(`data-${HIDE}`, '');
}

export function showWords(): void {
  document.getElementById(HIDE)?.remove();
  for (const el of document.querySelectorAll(`[data-${HIDE}]`)) el.removeAttribute(`data-${HIDE}`);
}

const STILL = 'site-still';

/**
 * Many pages let their colours and sizes glide to a new value. Whoever measures during the way gets
 * numbers that are neither here nor there, and pages that scroll softly are still on their way up. So from now on everything arrives at once. Inside a layer
 * this also wins against lines of the page that are marked as important.
 */
export function holdStill(): void {
  if (document.getElementById(STILL)) return;
  const style = document.createElement('style');
  style.id = STILL;
  style.textContent = '@layer site-still { *, ::before, ::after { transition: none !important; scroll-behavior: auto !important; } }';
  document.head.append(style);
}

const asked = new WeakSet<Element>();
/** Nothing there yet, or only the tiny stand-in that waits for the real one. */
const isEmpty = (i: HTMLImageElement): boolean => !i.currentSrc || (i.currentSrc.startsWith('data:') && Object.keys(i.dataset).some((k) => /src/i.test(k)));

/**
 * Pictures that a script fetches once somebody stops in front of them. Website builders do that, and a quick
 * scroll leaves an empty space. A picture that is still missing after a proper look stays missing.
 */
async function lookAtPictures(limit: number): Promise<void> {
  const missing = [...document.images]
    .map((image) => ({ image, box: image.getBoundingClientRect() }))
    .filter(({ image, box }) => !asked.has(image) && isEmpty(image) && box.top + scrollY < limit && (box.width > 20 || (image.parentElement?.getBoundingClientRect().width ?? 0) > 20))
    .sort((a, b) => a.box.top - b.box.top);
  const until = performance.now() + 5000;
  for (const { image } of missing) {
    asked.add(image);
    if (!isEmpty(image) || performance.now() > until) continue;
    image.scrollIntoView({ block: 'center', behavior: 'instant' });
    for (let i = 0; i < 12 && isEmpty(image); i++) await new Promise((r) => setTimeout(r, 50));
  }
}

/** Bars that come and go with the scrolling need a moment to find their place once the page is back at the top. */
async function comeToRest(): Promise<void> {
  const bars = [...document.querySelectorAll<HTMLElement>('header, nav, [class*="header" i], [id*="header" i]')].slice(0, 60);
  const where = (): string => [scrollY, ...bars.map((b) => Math.round(b.getBoundingClientRect().top))].join();
  let last = '';
  for (let i = 0, same = 0; i < 25 && same < 3; i++) {
    const now = where();
    same = now === last ? same + 1 : 0;
    last = now;
    await new Promise((r) => setTimeout(r, 60));
  }
}

/** Scrolls through the page once, so pictures and sections that wait for the visitor appear. */
export async function wake(depth: number): Promise<number> {
  holdStill();
  const limit = depth / zoom();
  const height = Math.min(limit, document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += fold() * 0.8) {
    scrollTo({ top: y, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 60));
  }
  await lookAtPictures(limit);
  scrollTo({ top: 0, behavior: 'instant' });
  const waiting = [...document.images].filter((i) => !i.complete && i.getBoundingClientRect().top < limit);
  await Promise.race([
    Promise.all(waiting.map((i) => i.decode().catch(() => undefined))),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
  await comeToRest();
  return document.documentElement.scrollHeight;
}
