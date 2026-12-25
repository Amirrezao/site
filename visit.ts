import { PROBE } from './generated/probe';
import { ReviewError, type CdpLike, type PageLike, type ShotOptions, type Viewport } from './port';
import type { Speed } from './types';
import type { Probe } from './probe/contract';

export const PHONE: Viewport = { width: 390, height: 844, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true };
export const LAPTOP: Viewport = { width: 1280, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

/** How far down the page the screenshots go, in CSS pixels. */
export const PHONE_DEPTH = 3400;
export const LAPTOP_DEPTH = 2000;

/** Chrome's own "Fast 4G" preset, in bytes per second and milliseconds. */
export const FAST_4G = { download: 1_012_500, upload: 168_750, latency: 165 };

const AGENT =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36';

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

type Fn<K extends keyof Probe> = Probe[K];

/** Calls a function of the probe inside the page, with plain JSON in and out. */
export async function ask<K extends keyof Probe>(
  page: PageLike,
  name: K,
  ...args: Parameters<Fn<K>>
): Promise<Awaited<ReturnType<Fn<K>>>> {
  const list = args.map((a) => JSON.stringify(a) ?? 'undefined').join(',');
  return (await page.evaluate(`(async () => await window.__site.${name}(${list}))()`)) as Awaited<ReturnType<Fn<K>>>;
}

export interface Loaded {
  url: string;
  type: string;
  mime: string;
  status: number;
  packed: boolean;
  bytes: number;
  requestId: string;
}

/** Listens to everything the page downloads. */
export class Traffic {
  readonly files = new Map<string, Loaded>();

  constructor(readonly cdp: CdpLike) {}

  static async attach(page: PageLike): Promise<Traffic> {
    const traffic = new Traffic(await page.createCDPSession());
    traffic.cdp.on('Network.responseReceived', (e: {
      requestId: string;
      type: string;
      response: { url: string; mimeType: string; status: number; headers: Record<string, string>; encodedDataLength: number };
    }) => {
      const headers = Object.fromEntries(Object.entries(e.response.headers).map(([k, v]) => [k.toLowerCase(), v]));
      traffic.files.set(e.requestId, {
        url: e.response.url,
        type: e.type,
        mime: e.response.mimeType,
        status: e.response.status,
        packed: Boolean(headers['content-encoding']),
        bytes: e.response.encodedDataLength,
        requestId: e.requestId,
      });
    });
    traffic.cdp.on('Network.loadingFinished', (e: { requestId: string; encodedDataLength: number }) => {
      const file = traffic.files.get(e.requestId);
      if (file) file.bytes = Math.max(file.bytes, e.encodedDataLength);
    });
    await traffic.cdp.send('Network.enable');
    return traffic;
  }

  list(): Loaded[] {
    return [...this.files.values()].filter((f) => /^https?:/.test(f.url));
  }

  find(url: string): Loaded | undefined {
    return this.list().find((f) => f.url === url);
  }

  /** The weight of all scripts, as it came over the line. */
  code(): number {
    return this.list().filter((f) => f.type === 'Script').reduce((sum, f) => sum + f.bytes, 0);
  }

  totals(): Pick<Speed, 'bytes' | 'requests'> {
    const files = this.list();
    return { bytes: files.reduce((sum, f) => sum + f.bytes, 0), requests: files.length };
  }
}

/** Sets the phone to light or to dark, the way people do in their settings. */
export const daytime = (page: PageLike, scheme: 'light' | 'dark'): Promise<void> => page.emulateMediaFeatures([
  { name: 'prefers-reduced-motion', value: 'reduce' },
  { name: 'prefers-color-scheme', value: scheme },
]);

/** Counts how often the page asked for the graphics chip and got nothing. A browser in the cloud has none. */
const CHIP = `(() => {
  const ask = HTMLCanvasElement.prototype.getContext;
  window.__noChip = 0;
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
    const got = ask.call(this, kind, ...more);
    if (!got && /webgl|webgpu/.test(kind)) window.__noChip++;
    return got;
  };
})()`;

/** Notes when a script of the page asks for light or dark. Such a page may only look once, while it opens. */
const LAMP = `(() => {
  const ask = window.matchMedia;
  window.__askedForDark = false;
  window.matchMedia = function (query) {
    if (/prefers-color-scheme/.test(query)) window.__askedForDark = true;
    return ask.call(this, query);
  };
})()`;

export async function dress(page: PageLike): Promise<void> {
  await page.setBypassCSP(true);
  await page.setUserAgent(AGENT);
  await page.setViewport(PHONE);
  await daytime(page, 'light');
  await page.evaluateOnNewDocument(CHIP);
  await page.evaluateOnNewDocument(LAMP);
}

function refuse(status: number): void {
  if (status === 404 || status === 410) throw new ReviewError('not-found', `status ${status}`);
  if (status === 401 || status === 403 || status === 429 || status === 451) throw new ReviewError('blocked', `status ${status}`);
  if (status >= 500) throw new ReviewError('not-found', `status ${status}`);
}

/** Another address worth trying: some sites only answer with www in front, some have no https at all. */
export function otherAddress(url: string, trouble: string): string | null {
  const { protocol, hostname } = new URL(url);
  if (/ERR_NAME_NOT_RESOLVED/i.test(trouble)) {
    return hostname.startsWith('www.') ? null : url.replace(hostname, `www.${hostname}`);
  }
  return protocol === 'https:' ? url.replace(/^https/, 'http') : null;
}

/** Opens the page the way a visitor on a phone would, and waits until it has settled. */
export async function open(page: PageLike, url: string, patience: number, line: typeof FAST_4G | null = FAST_4G): Promise<void> {
  await page.emulateNetworkConditions(line);
  try {
    const answer = await page.goto(url, { waitUntil: 'load', timeout: patience });
    if (answer) {
      refuse(answer.status());
      const type = answer.headers()['content-type'] ?? 'text/html';
      if (!/html/.test(type)) throw new ReviewError('not-a-page', type);
    }
  } catch (error) {
    if (error instanceof ReviewError) throw error;
    const message = String((error as Error).message ?? error);
    if (/timeout|timed out/i.test(message)) {
      // The page may still be usable: a slow advert should not stop the review.
      const words = Number(await page.evaluate('document.body ? document.body.innerText.trim().length : 0').catch(() => 0));
      if (words < 40) throw new ReviewError('too-slow');
    } else if (/ERR_CERT/i.test(message)) {
      throw new ReviewError('bad-certificate', message);
    } else if (/ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_ADDRESS|ERR_SSL|ERR_EMPTY_RESPONSE/i.test(message)) {
      const other = otherAddress(url, message);
      if (other) return open(page, other, patience, line);
      throw new ReviewError('not-found', message);
    } else if (/ERR_ABORTED/i.test(message)) {
      throw new ReviewError('not-a-page', message);
    } else {
      throw error;
    }
  }
  await page.waitForNetworkIdle({ idleTime: 450, timeout: 2200 }).catch(() => undefined);
  await page.evaluate(PROBE);
  // Some pages build themselves after they have loaded. They get a few more seconds.
  let words = 0;
  for (let tries = 0; tries < 16 && words < 20; tries++) {
    if (tries) await sleep(300);
    words = Number(await page.evaluate('document.body ? document.body.innerText.trim().length : 0'));
    if (tries && words >= 20) await sleep(500);
  }
  if (words < 20) throw new ReviewError('empty');
}

/** Takes a picture of the page the way the screen shows it. Sizes are in pixels of that screen. */
export async function shoot(
  page: PageLike,
  width: number,
  height: number,
  options: Partial<ShotOptions> & { scale?: number; top?: number } = {},
): Promise<Uint8Array> {
  const { scale = 1, top = 0, ...rest } = options;
  const { zoom: k, left } = await ask(page, 'frame');
  return page.screenshot({
    type: 'webp',
    quality: 74,
    captureBeyondViewport: true,
    clip: { x: left, y: top / k, width: width / k, height: height / k, scale: scale * k },
    ...rest,
  });
}

/** How much slower the old phone is. Tools for developers use the same number for a cheap one. */
export const OLD_PHONE = 4;

/** Notes when the largest thing on the first screen was painted, for pages that are only timed. */
export const FIRST_SCREEN = `(() => {
  let main = 0;
  new PerformanceObserver((list) => { for (const e of list.getEntries()) main = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  window.__firstScreen = () => main;
})()`;

/** Loads the page once more, on a phone with a slow chip and nothing in its memory. */
export async function onOldPhone(page: PageLike, cdp: CdpLike, url: string): Promise<number | null> {
  try {
    await page.setViewport(PHONE);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: OLD_PHONE });
    await page.emulateNetworkConditions(FAST_4G);
    await page.evaluateOnNewDocument(FIRST_SCREEN);
    await page.goto(url, { waitUntil: 'load', timeout: 20_000 });
    await sleep(700);
    const main = Number(await page.evaluate('window.__firstScreen ? window.__firstScreen() : 0'));
    return main > 0 ? main / 1000 : null;
  } catch {
    return null;
  }
}

export function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
