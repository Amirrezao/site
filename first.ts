import { companiesOf, cookiesOf, withoutThem, type KnownCompanies } from './company';
import { comeBackAtNight, lookAtNight, photographLabel, type NightBefore } from './dyes';
import type { PageLike } from './port';
import type { AssistantView, Blank, Box, ColourPair, CompanyView, Errand, Piece, Pull, Speed, StretchResult, Tear } from './types';
import { ask, dress, LAPTOP, LAPTOP_DEPTH, onOldPhone, open, PHONE, PHONE_DEPTH, shoot, sleep, toBase64, Traffic } from './visit';
import type { Change, Glance, Health, ImageFact, LabelNow, LabelWords, Outline, RawIssue, Shrunk, Sleeve, Vitals } from './probe/contract';

export interface LighterPicture extends Shrunk {
  url: string;
  name: string;
  before: number;
  shown: [number, number];
  path: string;
}

/** Everything learned on the first visit. The browser can be closed after this. */
export interface FirstVisit {
  finalUrl: string;
  outline: Outline;
  vitals: Vitals;
  speed: Speed;
  /** The weight of the scripts in bytes. */
  code: number;
  assistant: AssistantView;
  errands: Errand[];
  /** Which of the words from an earlier report are still on the page. */
  still: Record<string, boolean>;
  glance: Glance;
  stretch: StretchResult;
  torn: Torn | null;
  sleeve: Sleeve;
  pairs: ColourPair[];
  blanks: { phone: Blank[]; desktop: Blank[] };
  /** Seconds until the first screen on an old phone. Null when nobody asked for it. */
  old: number | null;
  company: CompanyView;
  night: NightBefore | null;
  /** What the page says about itself when its link is sent, and what it could say. */
  label: { now: LabelNow; words: LabelWords; bytes: Uint8Array | null } | null;
  /** How often the page asked for a graphics chip that isn't there. */
  chip: number;
  issues: RawIssue[];
  photoWords: PhotoWords[];
  images: ImageFact[];
  lighter: LighterPicture[];
  changes: Change[];
  health: Health;
  phone: { bytes: Uint8Array; height: number };
  laptop: { bytes: Uint8Array; height: number };
  laptopBoxes: Record<string, Box | null>;
  /** Smaller copies for the model. */
  forModel: { phone: string; marked: string; laptop: string };
}

/** The page at the moment it tore, and the picture of it. */
export interface Torn {
  pull: Pull;
  tears: Tear[];
  bytes: Uint8Array;
  /** Where the picture starts, and how far above the first tear that is. */
  top: number;
  above: number;
}

/** The height of the picture that shows a tear. */
export const TORN_HEIGHT = 380;

export interface PhotoWords {
  path: string;
  box: Box;
  text: string;
  need: number;
  value: number;
  veil: number;
  fg: string;
  picture: string;
}

/** How far down the page the model gets to look. */
export const MODEL_DEPTH = 1500;

const fileName = (url: string): string => {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'picture').slice(-48);
  } catch {
    return 'picture';
  }
};

/** Contrast of the words that sit on photos, read from the pixels behind them. */
export async function readPhotoWords(page: PageLike, depth: number): Promise<PhotoWords[]> {
  const items = await ask(page, 'wordsOnPictures', 14, depth);
  if (!items.length) return [];
  const top = Math.max(0, Math.floor(Math.min(...items.map((i) => i.box.y)) - 4));
  const bottom = Math.ceil(Math.max(...items.map((i) => i.box.y + i.box.h)) + 4);
  await ask(page, 'hideWords', items.map((i) => i.path));
  const shot = await shoot(page, PHONE.width, Math.min(bottom - top, depth), { type: 'jpeg', quality: 86, top, scale: 1 });
  await ask(page, 'showWords');
  const readings = await ask(
    page,
    'contrastOnPicture',
    items.map((i) => ({ box: i.box, fg: String(i.data?.fg ?? '#000'), need: i.need })),
    `data:image/jpeg;base64,${toBase64(shot)}`,
    { x: 0, y: top },
    PHONE.deviceScaleFactor,
  );
  return items.map((i, n) => ({
    path: i.path,
    box: i.box,
    text: i.text,
    need: i.need,
    value: readings[n]?.value ?? 21,
    veil: readings[n]?.veil ?? 0,
    fg: String(i.data?.fg ?? '#000'),
    picture: String(i.data?.picture ?? ''),
  }));
}

/** One shade per photo, just strong enough for the hardest words on it. */
export async function shadePhotos(page: PageLike, words: PhotoWords[], even = false): Promise<Change[]> {
  const changes: Change[] = [];
  const lost = words.filter((w) => w.value < w.need && w.picture);
  for (const picture of new Set(lost.map((w) => w.picture))) {
    const here = lost.filter((w) => w.picture === picture);
    const strength = Math.max(...here.map((w) => w.veil));
    const change = await ask(page, 'scrimFor', picture, here[0]!.fg, strength, here.map((w) => w.path), even);
    if (change) changes.push(change);
  }
  return changes;
}

async function lightenPictures(page: PageLike, traffic: Traffic, images: ImageFact[]): Promise<LighterPicture[]> {
  const heavy = images
    .map((image) => ({ image, file: traffic.find(image.src) }))
    .filter((x) => x.file && x.file.bytes > 60_000 && x.image.shown[0] > 20)
    .sort((a, b) => b.file!.bytes - a.file!.bytes)
    .filter((x, i, all) => all.findIndex((y) => y.image.src === x.image.src) === i)
    .slice(0, 6);
  const lighter: LighterPicture[] = [];
  const { zoom: k } = await ask(page, 'frame');
  for (const { image, file } of heavy) {
    const room: [number, number] = [image.shown[0] / k, image.shown[1] / k];
    let small = await ask(page, 'shrink', image.src, room);
    if (!small) {
      // The site keeps its files to itself: ask the browser for the copy it already has.
      const body = (await traffic.cdp
        .send('Network.getResponseBody', { requestId: file!.requestId })
        .catch(() => null)) as { body: string; base64Encoded: boolean } | null;
      if (body?.base64Encoded) small = await ask(page, 'shrink', `data:${file!.mime};base64,${body.body}`, room);
    }
    if (!small || small.bytes > file!.bytes * 0.8) continue;
    lighter.push({ ...small, url: image.src, name: fileName(image.src), before: file!.bytes, shown: image.shown, path: image.path });
  }
  return lighter;
}

/** A pull that tears something and still looks like a page people might get, words before letters. */
function goodPull({ words, size }: StretchResult): Pull | null {
  const torn = (steps: { at: number; tears: number }[], enough: number): number | undefined =>
    (steps.find((s) => s.tears && s.at >= enough) ?? steps.find((s) => s.tears))?.at;
  const long = torn(words.steps, 40);
  if (long) return { words: long };
  const large = torn(size.steps, 150);
  return large ? { size: large } : null;
}

/** Pulls once more and takes a picture of the spot where the page gives way. */
async function photographTear(page: PageLike, result: StretchResult): Promise<Torn | null> {
  const pull = goodPull(result);
  if (!pull) return null;
  const tears = (await ask(page, 'pullPage', pull)).filter((t) => t.box.w > 4);
  const first = [...tears].sort((a, b) => a.box.y - b.box.y)[0];
  let torn: Torn | null = null;
  if (first) {
    const top = Math.max(0, Math.round(first.box.y - 130));
    torn = { pull, tears, top, above: Math.round(first.box.y - top), bytes: await shoot(page, PHONE.width, TORN_HEIGHT, { top }) };
  }
  await ask(page, 'pullPage', {});
  return torn;
}

/** The pictures of a page as empty frames, with the words that stand in for them. */
export const blanksOf = (pieces: Piece[]): Blank[] =>
  pieces.flatMap((p) => p.parts.filter((x) => x.kind === 'picture').map((x) => ({ box: x.box, alt: x.text ?? '', ...(x.under === undefined ? {} : { under: x.under }) }))).slice(0, 30);

/** The first visit: open, measure, look, and work out the repairs. */
export async function firstVisit(
  page: PageLike,
  url: string,
  onLook: (what: 'measure' | 'phone', visit: Partial<FirstVisit>) => Promise<void> | void,
  old = false,
  /** Words that were on the page last time. */
  remembered: string[] = [],
  known: KnownCompanies = {},
): Promise<FirstVisit> {
  await dress(page);
  const traffic = await Traffic.attach(page);
  await open(page, url, 24_000);
  const finalUrl = page.url();

  const vitals = await ask(page, 'vitals');
  const speed: Speed = { main: vitals.main / 1000, shift: vitals.shift, ...traffic.totals() };
  await page.emulateNetworkConditions(null);
  await onLook('measure', { vitals, speed });

  const code = traffic.code();
  // Everything up to here came by itself. Nobody has pressed or answered anything yet.
  const files = traffic.list().map((f) => ({ ...f }));
  const cookies = await cookiesOf(traffic.cdp);
  const asked = ask(page, 'askServer');
  const banners = await ask(page, 'setAsideBanners');
  const company: CompanyView = { ...companiesOf(files, finalUrl, vitals.blocking.map((b) => b.url), cookies, known), asks: banners > 0 };
  await ask(page, 'wake', PHONE_DEPTH + 1200);
  await asked;
  const total = await ask(page, 'size');
  const height = Math.min(total.height, PHONE_DEPTH);
  const phoneBytes = await shoot(page, PHONE.width, height);
  await onLook('phone', { phone: { bytes: phoneBytes, height } });

  const issues = await ask(page, 'runChecks', 'phone');
  const photoWords = await readPhotoWords(page, height);
  const outline = await ask(page, 'outline', 64);
  const assistant = await ask(page, 'assistantView');
  const errands = await ask(page, 'errands');
  const still = remembered.length ? await ask(page, 'stillSays', remembered) : [];
  const glance = await ask(page, 'glance');
  const sleeve = await ask(page, 'sleeve', speed.shift);
  const pairs = await ask(page, 'colourPairs');
  const blanks = { phone: blanksOf(await ask(page, 'pieces')), desktop: [] as Blank[] };
  const images = await ask(page, 'images');
  const health = await ask(page, 'health');
  const label = { now: await ask(page, 'labelNow'), words: await ask(page, 'labelWords'), bytes: null as Uint8Array | null };
  let night = await lookAtNight(page, height);
  const stretch = await ask(page, 'stretch');
  const torn = await photographTear(page, stretch);
  const lighter = await lightenPictures(page, traffic, images);
  const changes = await ask(page, 'planFixes', issues);
  changes.push(...(await ask(page, 'planSleeve')), ...(await shadePhotos(page, photoWords)));
  if (speed.shift > 0.05 || lighter.length) changes.push(...(await ask(page, 'sizePictures')));
  const near = Math.min(height, MODEL_DEPTH);
  const phoneSmall = await shoot(page, PHONE.width, near, { type: 'jpeg', quality: 62, scale: 0.6 });
  await ask(page, 'showMarks', outline.items.filter((i) => i.box.y < near).map(({ path, id }) => ({ path, id })));
  const marked = await shoot(page, PHONE.width, near, { type: 'jpeg', quality: 56, scale: 0.6 });
  await ask(page, 'hideMarks');

  await ask(page, 'asLaptop');
  await page.setViewport(LAPTOP);
  await sleep(350);
  await ask(page, 'wake', LAPTOP_DEPTH);
  const wide = await ask(page, 'size');
  const laptopHeight = Math.min(wide.height, LAPTOP_DEPTH);
  const laptopIssues = await ask(page, 'runChecks', 'desktop');
  issues.push(...laptopIssues);
  changes.push(...(await ask(page, 'planFixes', laptopIssues)));
  const laptopBytes = await shoot(page, LAPTOP.width, laptopHeight);
  const laptopSmall = await shoot(page, LAPTOP.width, Math.min(laptopHeight, 900), { type: 'jpeg', quality: 60, scale: 0.6 });
  const paths = [...new Set([...issues.flatMap((i) => i.nodes.map((n) => n.path)), ...photoWords.map((w) => w.path), ...outline.items.map((i) => i.path)])];
  const boxes = await ask(page, 'boxes', paths);
  blanks.desktop = blanksOf(await ask(page, 'pieces'));
  if (label.now.size && label.now.whole && (await ask(page, 'showLabelPicture', label.now.picture))) label.bytes = await photographLabel(page);
  const chip = Number(await page.evaluate('window.__noChip || 0'));
  // From here on the page is opened again and again, so everything about this visit has to be known.
  night = await comeBackAtNight(page, finalUrl, height, night);
  if (old && company.list.length) {
    const alone = await withoutThem(page, traffic.cdp, finalUrl, files);
    if (alone) company.alone = alone;
  }
  const slow = old ? await onOldPhone(page, traffic.cdp, finalUrl) : null;

  return {
    finalUrl,
    outline,
    vitals,
    speed,
    code,
    assistant,
    errands,
    still: Object.fromEntries(remembered.map((text, i) => [text, still[i] ?? false])),
    glance,
    stretch,
    torn,
    sleeve,
    pairs,
    blanks,
    old: slow,
    company,
    night,
    label,
    chip,
    issues,
    photoWords,
    images,
    lighter,
    changes,
    health,
    phone: { bytes: phoneBytes, height },
    laptop: { bytes: laptopBytes, height: laptopHeight },
    laptopBoxes: Object.fromEntries(paths.map((p, i) => [p, boxes[i] ?? null])),
    forModel: { phone: toBase64(phoneSmall), marked: toBase64(marked), laptop: toBase64(laptopSmall) },
  };
}
