/** Films the repairs in the page, one after the other, at the end of the second visit. */
import { RECORDER } from './generated/film';
import type { PageLike } from './port';
import type { Change, Cut } from './probe/contract';
import { FAMILY } from './rules';
import type { Box } from './types';
import { ask, fromBase64, sleep } from './visit';

export interface Film {
  bytes: Uint8Array;
  /** The findings in the order in which their repairs were made. */
  ids: string[];
  /** Where each repair was made, on the page as it was at that moment. */
  boxes: (Box | null)[];
  /** How wide the page took the screen to be, before the first repair and after each one. */
  wide: number[];
}

/** One finding, and how much it matters. The most important ones go first. */
export interface SceneWish {
  id: string;
  weight: number;
  /** The thing to show. */
  path: string;
}

/** Repairs nobody can see on a phone get no scene of their own. They are in place from the start. */
const UNSEEN = new Set([
  'image-alt', 'icon-name', 'no-description', 'no-title', 'no-local-data', 'no-share-picture', 'html-has-lang', 'lang-wrong',
  'stretch', 'text-grows', 'photo-gone', 'lines-long', 'meta-viewport', 'heading-jumps', 'frame-title', 'jumps',
]);

/** Browser time is short, so a heavy page gets a shorter film. */
const PATIENCE = 2200;

export async function filmRepairs(page: PageLike, kept: Change[], labels: Record<string, string>, wishes: SceneWish[]): Promise<Film | null> {
  // Better words on a button come with the notes about the design, so they go on with the first one.
  const notes = wishes.find(({ id }) => id.startsWith('eye-'))?.id;
  const sceneOf = (c: Change): string => (c.rule === 'words' && notes) || (FAMILY[c.rule] ?? c.rule);
  const there = new Set(kept.map(sceneOf));
  const scenes = wishes.filter(({ id }) => there.has(id) && !UNSEEN.has(id)).sort((a, b) => b.weight - a.weight);
  if (scenes.length < 2) return null;
  const start = Date.now();
  const film = async (call: string): Promise<unknown> => page.evaluate(`window.__film.${call}`);
  const cut = async (path = ''): Promise<Cut> => (await film(`cut(${JSON.stringify(path)})`)) as Cut;
  try {
    const off = new Set(scenes.map((s) => s.id));
    await ask(page, 'apply', kept.filter((c) => !off.has(sceneOf(c))), labels);
    await page.evaluate(RECORDER);
    await film('start()');
    const ids: string[] = [];
    const cuts = [await cut()];
    for (const { id, path } of scenes) {
      if (Date.now() - start > PATIENCE) break;
      off.delete(id);
      await ask(page, 'apply', kept.filter((c) => !off.has(sceneOf(c))), labels);
      await sleep(12);
      cuts.push(await cut(path));
      ids.push(id);
    }
    const packed = String(await film('end()'));
    return packed && packed.length < 1_900_000 ? { bytes: fromBase64(packed), ids, boxes: cuts.slice(1).map((c) => c.box), wide: cuts.map((c) => c.wide) } : null;
  } catch {
    // The film is an extra. A page that doesn't want to be filmed still gets its report.
    return null;
  } finally {
    await ask(page, 'apply', kept, labels);
    await sleep(40);
  }
}
