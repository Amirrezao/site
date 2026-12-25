/**
 * Puts repairs on a page and keeps only what the page can take. It works the same way in a
 * browser on the server and in a frame beside us, so it asks for the probe instead of a page.
 */
import type { Change, Health, Probe, RawIssue } from './probe/contract';

export type Ask = <K extends keyof Probe>(name: K, ...args: Parameters<Probe[K]>) => Promise<Awaited<ReturnType<Probe[K]>>>;

/** What got worse on the page, in words, or an empty string. */
export const worse = (now: Health, then: Health): string => {
  if (now.sideways > then.sideways + 2) return `The page became ${now.sideways} px wider than the phone screen.`;
  if (now.clipped > then.clipped) return 'Some text is now cut off by its box.';
  if (now.collisions > then.collisions) return 'Some text now lies on top of other text.';
  if (now.text < then.text * 0.92) return 'Some text disappeared from the page.';
  if (now.rows < then.rows) return 'Things that stood next to each other no longer fit on one line.';
  return '';
};

/** Some pages move by themselves, with pictures that take turns. What they do without any repair is no fault of a repair. */
export const loosest = (a: Health, b: Health): Health => ({
  sideways: Math.max(a.sideways, b.sideways),
  clipped: Math.max(a.clipped, b.clipped),
  collisions: Math.max(a.collisions, b.collisions),
  text: Math.min(a.text, b.text),
  rows: Math.min(a.rows, b.rows),
});

const byRule = (changes: Change[]): Map<string, Change[]> => {
  const groups = new Map<string, Change[]>();
  for (const c of changes) groups.set(c.rule, [...(groups.get(c.rule) ?? []), c]);
  return groups;
};

/**
 * Looks once more for pale words, because some only come into view with the repairs, and gives them a colour as well.
 * `sure` can take a picture of them first, where there is somebody to take it.
 */
export async function lookAgain(
  ask: Ask,
  kept: Change[],
  labels: Record<string, string>,
  base: Health,
  sure: (issue: RawIssue) => Promise<RawIssue | null> = async (issue) => issue,
): Promise<Change[]> {
  const pale = await ask('stillPale');
  const left = pale && (await sure(pale));
  const more = left ? await ask('planFixes', [left]) : [];
  if (!more.length) return kept;
  await ask('apply', [...kept, ...more], labels);
  if (!worse(await ask('health'), base)) return [...kept, ...more];
  await ask('apply', kept, labels);
  return kept;
}

/** Browser time is short. After this many milliseconds, what still breaks something stays off. */
const PATIENCE = 6000;

/** Tries everything at once. Only when something breaks, it finds out which repair did it. `base` comes back with what the page does by itself. */
export async function wear(
  ask: Ask,
  changes: Change[],
  labels: Record<string, string>,
  base: Health,
  onDropped: (rule: string) => void = () => undefined,
): Promise<{ kept: Change[]; dropped: Set<string>; base: Health }> {
  const dropped = new Set<string>();
  let kept: Change[] = [];
  const healthWith = async (some: Change[]): Promise<Health> => {
    await ask('apply', some, labels);
    await new Promise((r) => setTimeout(r, 40));
    return ask('health');
  };
  const breaks = async (some: Change[]): Promise<boolean> => {
    if (!worse(await healthWith(some), base)) return false;
    // Before a repair gets the blame, the page is looked at once more without it.
    const without = await healthWith(kept);
    if (!worse(without, base)) return true;
    base = loosest(base, without);
    return worse(await healthWith(some), base) !== '';
  };
  if (!(await breaks(changes))) return { kept: changes, dropped, base };

  // Every repair as a whole first, so that a difficult one can't use up the time of all the others.
  const hard: [string, Change[]][] = [];
  for (const [rule, group] of byRule(changes)) {
    if (await breaks([...kept, ...group])) hard.push([rule, group]);
    else kept = [...kept, ...group];
  }
  let tries = 0;
  const start = Date.now();
  // Often only one part of a repair does the harm, so what breaks something is cut in two and tried again.
  const keepWhatHolds = async (part: Change[]): Promise<void> => {
    if (tries-- <= 0 || Date.now() - start > PATIENCE) return;
    if (!(await breaks([...kept, ...part]))) kept = [...kept, ...part];
    else await cutInTwo(part);
  };
  const cutInTwo = async (part: Change[]): Promise<void> => {
    if (part.length < 2) return;
    const half = Math.ceil(part.length / 2);
    await keepWhatHolds(part.slice(0, half));
    await keepWhatHolds(part.slice(half));
  };
  for (const [rule, group] of hard) {
    tries = Math.max(6, Math.floor(36 / hard.length));
    await cutInTwo(group);
    dropped.add(rule);
    onDropped(rule);
  }
  await ask('apply', kept, labels);
  return { kept, dropped, base };
}
