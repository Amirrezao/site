/**
 * A review by hand. The page is open twice in frames beside us, so there is no browser to send
 * around and nobody to wait for. It uses the same checks, the same repairs and the same score as
 * the agent on the server. What can't be measured from here is left out: loading times, and words
 * that sit on photos.
 */
import { assemble, groupIssues, hasPlace, labelsFor } from './assemble';
import type { FirstVisit, LighterPicture } from './first';
import type { Change, ImageFact, Probe } from './probe/contract';
import { RULES } from './rules';
import type { SecondVisit } from './second';
import type { Box, Errand, Finding, Score, StretchResult } from './types';
import { lookAgain, wear, type Ask } from './wear';

export interface HandReview {
  findings: Finding[];
  score: Score;
  css: string;
  /** Heights that show the same thing on both pages, from top to bottom. */
  anchors: [number, number][];
  errands: { before: Errand[]; after: Errand[] };
  stretch: { before: StretchResult; after: StretchResult };
  /** Where the words of each finding are, on both pages. */
  words: Record<string, string[]>;
}

/** Findings that are about words, and not about the box around them. */
export const ABOUT_WORDS = new Set([
  'contrast', 'text-tiny', 'text-small', 'lines-tight', 'lines-long', 'long-centred', 'link-in-text', 'button-blends', 'phone-plain', 'tap-tiny', 'tap-small',
]);

export interface Pinned {
  id: string;
  title: string;
  boxes: Box[];
}

type Step = { kind: 'measured'; pins: Pinned[] } | { kind: 'repaired' } | { kind: 'dropped'; title: string };

const DEPTH = 6000;
const nothing = { bytes: new Uint8Array(), height: 0 };

const asked = (probe: Probe): Ask => async (name, ...args) => (probe[name] as unknown as (...list: unknown[]) => never)(...args);

/** Weighs the pictures and makes lighter copies. Files that a website keeps to itself are left alone. */
async function lighten(probe: Probe, images: ImageFact[]): Promise<LighterPicture[]> {
  const seen = new Set<string>();
  const files = await Promise.all(images
    .filter((i) => i.shown[0] > 20 && /^https?:/.test(i.src) && !seen.has(i.src) && seen.add(i.src))
    .slice(0, 40)
    .map(async (image) => {
      const file = await fetch(image.src, { cache: 'force-cache' }).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
      return { image, bytes: file?.size ?? 0 };
    }));
  const lighter: LighterPicture[] = [];
  for (const { image, bytes } of files.filter((f) => f.bytes > 60_000).sort((a, b) => b.bytes - a.bytes).slice(0, 6)) {
    const small = await probe.shrink(image.src, image.shown);
    if (!small || small.bytes > bytes * 0.8) continue;
    const name = decodeURIComponent(new URL(image.src).pathname.split('/').pop() || 'picture').slice(-48);
    lighter.push({ ...small, url: image.src, name, before: bytes, shown: image.shown, path: image.path });
  }
  return lighter;
}

const swaps = (lighter: LighterPicture[], images: ImageFact[]): Change[] =>
  lighter
    .filter((p) => !images.find((i) => i.path === p.path)?.background)
    .flatMap((p) => [
      { kind: 'attr' as const, rule: 'heavy-pictures', path: p.path, selector: '', name: 'srcset', value: '' },
      { kind: 'attr' as const, rule: 'heavy-pictures', path: p.path, selector: '', name: 'src', value: `data:${p.type};base64,${p.data}` },
    ]);

/** `old` stays as it is. All repairs go onto `fresh`, which shows the same page. */
export async function reviewByHand(old: Probe, fresh: Probe, url: string, onStep: (step: Step) => void): Promise<HandReview> {
  const [was, is] = [asked(old), asked(fresh)];
  await Promise.all([was, is].map(async (ask) => {
    await ask('setAsideBanners');
    await ask('wake', DEPTH);
  }));
  await was('askServer');
  const vitals = await was('vitals');
  const outline = await was('outline', 64);
  const images = await was('images');
  const issues = await was('runChecks', 'phone');
  const lighter = await lighten(old, images);
  const first: FirstVisit = {
    finalUrl: url,
    outline,
    vitals: { ...vitals, main: Number.NaN },
    speed: { main: Number.NaN, shift: 0, bytes: 0, requests: 0 },
    code: 0,
    assistant: await was('assistantView'),
    errands: await was('errands'),
    still: {},
    glance: await was('glance'),
    stretch: await was('stretch'),
    torn: null,
    sleeve: await was('sleeve', 0),
    pairs: [],
    blanks: { phone: [], desktop: [] },
    old: null,
    company: { list: [], own: { bytes: 0, requests: 0, cookies: 0 }, asks: false },
    night: null,
    label: null,
    chip: 0,
    issues,
    photoWords: [],
    images,
    lighter,
    changes: [...(await was('planFixes', issues)), ...swaps(lighter, images)],
    health: await was('health'),
    phone: nothing,
    laptop: nothing,
    laptopBoxes: {},
    forModel: { phone: '', marked: '', laptop: '' },
  };
  const groups = groupIssues(first).sort((a, b) => RULES[b.rule]!.weight(b.nodes.length, 0) - RULES[a.rule]!.weight(a.nodes.length, 0));
  onStep({
    kind: 'measured',
    pins: groups.map((g) => ({ id: g.rule, title: RULES[g.rule]!.title(g.nodes.length), boxes: g.nodes.filter(hasPlace).map((n) => n.box) })),
  });

  const labels = labelsFor(groups, null);
  const base = await is('health');
  const worn = await wear(is, first.changes, labels, base, (rule) => onStep({ kind: 'dropped', title: RULES[rule]?.title(1) ?? rule }));
  const { dropped } = worn;
  const kept = await lookAgain(is, worn.kept, labels, base);
  onStep({ kind: 'repaired' });
  const css = await is('apply', kept, labels);
  const readings: SecondVisit['readings'] = {};
  for (const issue of issues) readings[issue.rule] = await is('readAgain', issue.rule, issue.nodes.map((n) => n.path));
  const paths = [...new Set([...issues.flatMap((i) => i.nodes.map((n) => n.path)), ...outline.items.map((i) => i.path), ...images.map((i) => i.path)])];
  const boxes = await is('boxes', paths);
  const phone = Object.fromEntries(paths.map((p, i) => [p, boxes[i] ?? null]));
  const second: SecondVisit = {
    css,
    speed: first.speed,
    assistant: await is('assistantView'),
    issues: await is('runChecks', 'phone'),
    errands: await is('errands'),
    stretch: await is('stretch'),
    torn: null,
    film: null,
    night: null,
    outfits: [],
    label: null,
    sleeve: await is('sleeve', 0),
    pattern: { phone: [], desktop: [] },
    blanks: { phone: [], desktop: [] },
    old: null,
    photoWords: [],
    kept,
    dropped,
    notes: [],
    readings,
    forModel: '',
    phone: nothing,
    laptop: nothing,
    boxes: { phone, laptop: {} },
  };

  const anchors: [number, number][] = [[0, 0]];
  for (const { box, path } of outline.items) {
    const now = phone[path];
    const last = anchors[anchors.length - 1]!;
    if (now && box.y - last[0] > 24 && now.y >= last[1]) anchors.push([Math.round(box.y), Math.round(now.y)]);
  }
  const ends = [await was('size'), await is('size')];
  anchors.push([Math.max(ends[0]!.height, anchors[anchors.length - 1]![0] + 1), ends[1]!.height]);
  const { findings, score } = assemble(groups, first, second, null, labels);
  const words = Object.fromEntries(groups.map((g) => [g.rule, g.nodes.map((n) => n.path)]));
  return { findings, score, css, anchors, errands: { before: first.errands, after: second.errands }, stretch: { before: first.stretch, after: second.stretch }, words };
}
