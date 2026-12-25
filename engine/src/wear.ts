/**
 * Puts repairs on a page and keeps only what the page can take. It works the same way in a
 * browser on the server and in a frame beside us, so it asks for the probe instead of a page.
 */
import type { Change, Health, Probe } from './probe/contract';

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

const byRule = (changes: Change[]): Map<string, Change[]> => {
  const groups = new Map<string, Change[]>();
  for (const c of changes) groups.set(c.rule, [...(groups.get(c.rule) ?? []), c]);
  return groups;
};

/** Looks once more for pale words, because some only come into view with the repairs, and gives them a colour as well. */
export async function lookAgain(ask: Ask, kept: Change[], labels: Record<string, string>, base: Health): Promise<Change[]> {
  const left = await ask('stillPale');
  const more = left ? await ask('planFixes', [left]) : [];
  if (!more.length) return kept;
  await ask('apply', [...kept, ...more], labels);
  if (!worse(await ask('health'), base)) return [...kept, ...more];
  await ask('apply', kept, labels);
  return kept;
}

/** Tries everything at once. Only when something breaks, it finds out which repair did it. */
export async function wear(
  ask: Ask,
  changes: Change[],
  labels: Record<string, string>,
  base: Health,
  onDropped: (rule: string) => void = () => undefined,
): Promise<{ kept: Change[]; dropped: Set<string> }> {
  const dropped = new Set<string>();
  const breaks = async (some: Change[]): Promise<boolean> => {
    await ask('apply', some, labels);
    await new Promise((r) => setTimeout(r, 40));
    return worse(await ask('health'), base) !== '';
  };
  if (!(await breaks(changes))) return { kept: changes, dropped };

  let kept: Change[] = [];
  let tries = 40;
  // Often only one part of a repair does the harm, so a part that breaks something is cut in two and tried again.
  const keepWhatHolds = async (part: Change[]): Promise<boolean> => {
    if (tries-- > 0 && !(await breaks([...kept, ...part]))) {
      kept = [...kept, ...part];
      return true;
    }
    if (part.length === 1 || tries <= 0) return false;
    const half = Math.ceil(part.length / 2);
    const left = await keepWhatHolds(part.slice(0, half));
    const right = await keepWhatHolds(part.slice(half));
    return left && right;
  };
  for (const [rule, group] of byRule(changes)) {
    if (await keepWhatHolds(group)) continue;
    dropped.add(rule);
    onDropped(rule);
  }
  await ask('apply', kept, labels);
  return { kept, dropped };
}
