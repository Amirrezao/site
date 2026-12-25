/** The page at night, in three other outfits, and the label people see when somebody sends the link. */
import type { PageLike } from './port';
import type { LabelNow, LabelWords, NightReading } from './probe/contract';
import type { LabelFault, LabelSide, LabelView, NightView, OutfitName, Shot } from './types';
import { ask, daytime, open, PHONE, shoot, sleep } from './visit';

/** How much of the page is kept as a picture. Two screens are enough to see what it is like. */
export const NIGHT_DEPTH = 1700;
export const OUTFIT_DEPTH = 1500;
const LABEL = { width: 1200, height: 630 };
const OUTFITS: OutfitName[] = ['linen', 'denim', 'velvet'];

export interface NightBefore {
  state: NightView['state'];
  reading: NightReading;
  /** Only when the page looks different at night. */
  bytes: Uint8Array | null;
  /** Set for a page that looks at the light only once, while it opens, with the mark it then carries, such as html.dark. */
  door?: { mark: string };
}

/** How long a script may take to answer when the light changes. */
const ANSWER = 70;

/** One pale line can happen. When every tenth can't be read, nobody has looked at this page in the dark. */
const isReadable = ({ weak, words }: NightReading): boolean => weak <= words * 0.1;

/** Switches the phone to dark and looks what the page makes of it. */
export async function lookAtNight(page: PageLike, height: number): Promise<NightBefore> {
  const day = await ask(page, 'nightReading');
  await daytime(page, 'dark');
  await sleep(ANSWER);
  const night = await ask(page, 'nightReading');
  const changed = day.look !== night.look;
  const bytes = changed ? await shoot(page, PHONE.width, Math.min(height, NIGHT_DEPTH)) : null;
  await daytime(page, 'light');
  await ask(page, 'rinse');
  const state = !changed ? (day.dark > 0.6 ? 'dark' : 'day') : night.dark > 0.5 && isReadable(night) ? 'own' : 'torn';
  return { state, reading: night, bytes };
}

/** Opens the page on a phone that is dark already. What the page has noted down about earlier visits is forgotten. */
async function enterAtNight(page: PageLike, url: string, height: number): Promise<void> {
  await page.evaluate('(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* It keeps no notes. */ } })()');
  await page.setViewport(PHONE);
  await daytime(page, 'dark');
  await open(page, url, 9000, null);
  await ask(page, 'setAsideBanners');
  await ask(page, 'wake', Math.min(height, NIGHT_DEPTH));
}

/**
 * Many pages ask for light or dark once, while they open, and write the answer down. They stay bright when the
 * phone is switched later. So before anybody says that a page has no night, this comes back after dark.
 */
export async function comeBackAtNight(page: PageLike, url: string, height: number, day: NightBefore): Promise<NightBefore> {
  try {
    if (day.state !== 'day' || (await page.evaluate('window.__askedForDark')) !== true) return day;
    await enterAtNight(page, url, height);
    const reading = await ask(page, 'nightReading');
    if (reading.dark < 0.5 || reading.dark < day.reading.dark + 0.2) return day;
    const mark = reading.marks.find((m) => !day.reading.marks.includes(m) && /dark|night|noir|black|dim/i.test(m)) ?? '';
    return { state: isReadable(reading) ? 'own' : 'torn', reading, bytes: await shoot(page, PHONE.width, Math.min(height, NIGHT_DEPTH)), door: { mark } };
  } catch {
    return day;
  } finally {
    await daytime(page, 'light').catch(() => undefined);
  }
}

export interface NightAfter {
  bytes: Uint8Array | null;
  lowest: number;
  weak: number;
  css: string;
}

/** Gives the page a version for the night, or repairs the one it has. */
export async function dyeForNight(page: PageLike, before: NightBefore, height: number): Promise<NightAfter> {
  const { state } = before;
  if (state === 'dark') return asBefore(await ask(page, 'nightReading'));
  const whole = state !== 'own';
  try {
    if (whole) await ask(page, 'mix', 'night');
    await daytime(page, 'dark');
    await sleep(ANSWER);
    if (!whole) await ask(page, 'mix', 'mend');
    return await dipped(page, height);
  } finally {
    await daytime(page, 'light');
    await ask(page, 'rinse');
  }
}

/** The same for a page that only looks at the light while it opens: once more after dark, with the repairs on. */
export async function mendAtNight(page: PageLike, { reading, door }: NightBefore, url: string, height: number, putOn: () => Promise<unknown>): Promise<NightAfter> {
  try {
    await enterAtNight(page, url, height);
    await putOn();
    await sleep(ANSWER);
    await ask(page, 'mix', 'mend', '', false, door?.mark ?? '');
    return await dipped(page, height);
  } catch {
    return asBefore(reading);
  } finally {
    await daytime(page, 'light').catch(() => undefined);
  }
}

/** A night that nobody has touched. */
export const asBefore = ({ lowest, weak }: NightReading): NightAfter => ({ bytes: null, lowest, weak, css: '' });

async function dipped(page: PageLike, height: number): Promise<NightAfter> {
  const { css, lowest, weak } = await ask(page, 'dip');
  await sleep(60);
  return { bytes: await shoot(page, PHONE.width, Math.min(height, NIGHT_DEPTH)), lowest, weak, css };
}

export interface Fitted {
  name: OutfitName;
  bytes: Uint8Array;
  lowest: number;
  held: boolean;
  ownLetters?: boolean;
  css: string;
}

/** The same words, photos and order in other colours and letters. `letters` is where the typefaces are. */
export async function tryOutfits(page: PageLike, height: number, letters: string): Promise<Fitted[]> {
  const out: Fitted[] = [];
  for (const name of OUTFITS) {
    await ask(page, 'mix', name, letters);
    const { css, lowest, weak, trouble, letters: broke } = await ask(page, 'dip');
    await sleep(60);
    out.push({ name, css, lowest, held: !trouble && !weak, ...(broke ? { ownLetters: true } : {}), bytes: await shoot(page, PHONE.width, Math.min(height, OUTFIT_DEPTH), { quality: 70 }) });
  }
  await ask(page, 'rinse');
  return out;
}

/** Below 600 by 315 pixels most apps shrink the picture to a stamp, and the largest chat app leaves out what weighs more than 600 KB. */
export function labelFaults({ title, text, picture, whole, size, bytes }: LabelNow): LabelFault[] {
  const out: LabelFault[] = [];
  if (!picture) out.push('no-picture');
  else if (!whole) out.push('short-address');
  else if (!size) out.push('lost-picture');
  if (size) {
    if (size[0] < 600 || size[1] < 315) out.push('small-picture');
    const shape = size[0] / size[1];
    if (shape < 1.45 || shape > 2.3) out.push('cut-picture');
  }
  if (bytes > 600_000) out.push('heavy-picture');
  if (text.length < 40) out.push('no-text');
  if (title.length < 5 || /^(home|homepage|index|untitled|welcome|new page)\b[\s!.|–-]*$/i.test(title)) out.push('empty-title');
  else if (title.length > 70) out.push('long-title');
  return out;
}

export async function photographLabel(page: PageLike): Promise<Uint8Array> {
  const bytes = await shoot(page, LABEL.width, LABEL.height, { type: 'jpeg', quality: 84 });
  await ask(page, 'dropLabel');
  return bytes;
}

const escape = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The lines for the head of the page, with the new picture under a name the owner can use. */
export function labelCode(words: Pick<LabelWords, 'title' | 'text' | 'site'>, url: string): string {
  const { origin, pathname } = new URL(url);
  const line = (key: string, name: string, value: string): string[] => (value ? [`<meta ${key}="${name}" content="${escape(value)}">`] : []);
  return [
    ...line('name', 'description', words.text),
    ...line('property', 'og:title', words.title),
    ...line('property', 'og:description', words.text),
    ...line('property', 'og:site_name', words.site),
    ...line('property', 'og:url', `${origin}${pathname}`),
    ...line('property', 'og:image', `${origin}/share.jpg`),
    ...line('property', 'og:image:width', String(LABEL.width)),
    ...line('property', 'og:image:height', String(LABEL.height)),
    ...line('name', 'twitter:card', 'summary_large_image'),
  ].join('\n');
}

const picture = (src: string): Shot => ({ src, ...LABEL });

export function labelView(now: LabelNow, words: LabelWords, url: string, shots: { before: string; after: string }): LabelView {
  const faults = labelFaults(now);
  const before: LabelSide = { title: now.title, text: now.text, site: now.site, shot: shots.before && now.whole ? picture(shots.before) : null };
  const same = !faults.length || !shots.after;
  return {
    before,
    after: same ? before : { title: words.title, text: words.text, site: words.site, shot: picture(shots.after) },
    faults,
    address: now.address,
    code: same ? '' : labelCode(words, url),
  };
}
