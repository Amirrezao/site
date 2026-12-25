/** Words on photos: how well they can be read, and what helps. */
import type { PageLike } from './port';
import type { Change, Dyed, PhotoReading, RawIssue } from './probe/contract';
import type { Box } from './types';
import { ask, PHONE, shoot, toBase64 } from './visit';

export interface PhotoWords {
  path: string;
  box: Box;
  text: string;
  need: number;
  value: number;
  /** The same words in the ink somebody asked about. */
  inked: number;
  veil: number;
  stronger: string;
  fg: string;
  picture: string;
}

interface Words {
  path: string;
  box: Box;
  fg: string;
  need: number;
}

/** Takes a picture of what is behind some words, and reads their contrast from it. */
async function readBehind(page: PageLike, words: Words[], depth: number, ink = ''): Promise<PhotoReading[]> {
  const top = Math.max(0, Math.floor(Math.min(...words.map((i) => i.box.y)) - 4));
  const bottom = Math.ceil(Math.max(...words.map((i) => i.box.y + i.box.h)) + 4);
  await ask(page, 'hideWords', words.map((i) => i.path));
  const shot = await shoot(page, PHONE.width, Math.min(bottom - top, depth), { type: 'jpeg', quality: 86, top, scale: 1 });
  await ask(page, 'showWords');
  const own = words.map(({ box, fg, need }) => ({ box, fg, need }));
  return ask(
    page,
    'contrastOnPicture',
    ink ? [...own, ...own.map((i) => ({ ...i, fg: ink }))] : own,
    `data:image/jpeg;base64,${toBase64(shot)}`,
    { x: 0, y: top },
    PHONE.deviceScaleFactor,
  );
}

/** Contrast of the words that sit on photos, read from the pixels behind them. */
export async function readPhotoWords(page: PageLike, depth: number, ink = ''): Promise<PhotoWords[]> {
  const items = await ask(page, 'wordsOnPictures', 14, depth);
  if (!items.length) return [];
  const own = items.map(({ path, box, need, data }) => ({ path, box, need, fg: String(data?.fg ?? '#000') }));
  const readings = await readBehind(page, own, depth, ink);
  return items.map((i, n) => ({
    path: i.path,
    box: i.box,
    text: i.text,
    need: i.need,
    value: readings[n]?.value ?? 21,
    inked: readings[n + items.length]?.value ?? 0,
    veil: readings[n]?.veil ?? 0,
    stronger: readings[n]?.stronger ?? '',
    fg: own[n]!.fg,
    picture: String(i.data?.picture ?? ''),
  }));
}

/**
 * The styles of a page can be misread, its picture can't. When words are clearer on the screen than their styles say,
 * they stand on something else than we think, and nobody should give them another colour for that.
 */
export async function onlyPale(page: PageLike, issue: RawIssue, depth: number): Promise<RawIssue | null> {
  const seen = issue.nodes.filter(({ box }) => box.y >= 0 && box.y + box.h < depth);
  if (!seen.length) return issue;
  const readings = await readBehind(page, seen.map(({ path, box, data }) => ({ path, box, fg: String(data?.fg ?? '#000'), need: Number(data?.need ?? 4.5) })), depth);
  const misread = new Set(seen.filter((n, i) => readings[i]!.value > (n.value ?? 0) * 1.25));
  const nodes = issue.nodes.filter((n) => !misread.has(n));
  return nodes.length ? { ...issue, nodes } : null;
}

/** Inks come as #rrggbb. */
const isLight = (ink: string): boolean => {
  const [r = 0, g = 0, b = 0] = (ink.match(/[\da-f]{2}/gi) ?? []).map((part) => (parseInt(part, 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35;
};

/**
 * Grey words only need a stronger grey. White and black ones can't get any stronger, so there the photo gives way:
 * one shade for each, just strong enough for the hardest words on it.
 */
export async function shadePhotos(page: PageLike, words: PhotoWords[], even = false): Promise<Change[]> {
  const changes: Change[] = [];
  for (const { path, stronger } of words.filter((w) => w.value < w.need && w.stronger)) {
    const change = await ask(page, 'inkFor', path, stronger);
    if (change) changes.push(change);
  }
  const lost = words.filter((w) => w.value < w.need && !w.stronger && w.picture);
  for (const picture of new Set(lost.map((w) => w.picture))) {
    const all = lost.filter((w) => w.picture === picture);
    // One photo can't be dark for some words and light for others. Most of them decide.
    const light = all.filter((w) => isLight(w.fg)).length * 2 >= all.length;
    const here = all.filter((w) => isLight(w.fg) === light);
    const strength = Math.max(...here.map((w) => w.veil));
    const change = await ask(page, 'scrimFor', picture, here[0]!.fg, strength, here.map((w) => w.path), even);
    if (!change) continue;
    changes.push(change);
    // The shade that helps white words swallows the black ones next to them, so those turn white as well.
    for (const other of words.filter((w) => w.picture === picture && isLight(w.fg) !== light)) {
      const turned = await ask(page, 'inkFor', other.path, here[0]!.fg);
      if (turned) changes.push(turned);
    }
  }
  return changes;
}

/**
 * Dips the page into its dye. A picture with holes in it shows the ground of the page, so when that turns from
 * light to dark, words on such a picture can no longer be read. They get the ink of the page as well.
 */
export async function dipWithPhotos(page: PageLike, depth: number): Promise<Dyed> {
  const dyed = await ask(page, 'dip');
  if (!dyed.ink) return dyed;
  const lost = (await readPhotoWords(page, depth, dyed.ink)).filter((w) => w.value < w.need && w.inked > w.value * 1.3);
  return lost.length ? ask(page, 'dip', lost.map((w) => w.path)) : dyed;
}
