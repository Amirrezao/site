import type { Note, Notes } from './agent/critic';
import type { FirstVisit, LighterPicture } from './first';
import { FAMILY, PRAISE, RULES } from './rules';
import type { SecondVisit } from './second';
import type { Area, Box, Finding, FindingState, Mark, Measure, Score, Weight } from './types';
import type { Change, RawNode } from './probe/contract';
import { BAR_LABEL, barHtml } from './probe/bar';

const AREAS: Area[] = ['reading', 'speed', 'touch', 'clarity', 'design', 'access', 'sharing'];
const COST: Record<Weight, number> = { 3: 12, 2: 7, 1: 3 };
const TAP_GOAL = 44;

interface Group {
  rule: string;
  nodes: (RawNode & { from: string })[];
}

/** Puts rules that are one problem to the owner under one roof. */
export function groupIssues(first: FirstVisit): Group[] {
  const groups = new Map<string, Group>();
  const add = (rule: string, node: RawNode, from: string): void => {
    const group = groups.get(rule) ?? { rule, nodes: [] };
    if (!group.nodes.some((n) => n.path === node.path)) group.nodes.push({ ...node, from });
    groups.set(rule, group);
  };
  for (const issue of first.issues) for (const n of issue.nodes) add(FAMILY[issue.rule] ?? issue.rule, n, issue.rule);
  for (const w of first.photoWords) {
    if (w.value < w.need) add('contrast-photo', { path: w.path, box: w.box, text: w.text, value: w.value }, 'contrast-photo');
  }
  // The samples (.example) and a page that is still being built run on a plain server of their own.
  const { protocol, hostname } = new URL(first.finalUrl);
  if (protocol === 'http:' && !/(^|\.)(example|localhost|test|local)$|^127\.|^192\.168\.|^\[::1\]$/.test(hostname)) {
    add('no-https', { path: 'html', box: { x: 0, y: 0, w: 0, h: 0 }, text: '' }, 'no-https');
  }
  if (first.speed.main > 2.5) {
    const v = first.vitals;
    add('slow-main', { path: v.mainPath, box: v.mainBox ?? { x: 0, y: 0, w: 390, h: 300 }, text: '', value: first.speed.main }, 'slow-main');
  }
  if (first.speed.shift > 0.1) {
    const loose = first.images.filter((i) => !i.sized && !i.background).slice(0, 4);
    for (const i of loose.length ? loose : [{ path: 'html>body:nth-child(2)', shown: [390, 200] as [number, number], y: 0 }]) {
      add('jumps', { path: i.path, box: { x: 0, y: i.y, w: i.shown[0], h: i.shown[1] }, text: '', value: first.speed.shift }, 'jumps');
    }
  }
  const saved = first.lighter.reduce((sum, p) => sum + p.before - p.bytes, 0);
  if (saved > 120_000) {
    const total = first.lighter.reduce((sum, p) => sum + p.before, 0);
    for (const p of first.lighter) {
      const image = first.images.find((i) => i.path === p.path);
      add('heavy-pictures', { path: p.path, box: { x: 0, y: image?.y ?? 0, w: p.shown[0], h: p.shown[1] }, text: p.name, value: total }, 'heavy-pictures');
    }
  }
  if (first.code > 900_000) add('heavy-code', { path: 'html', box: { x: 0, y: 0, w: 0, h: 0 }, text: '', value: first.code }, 'heavy-code');
  const slowing = first.vitals.blocking.filter((b) => b.kind === 'script');
  if (slowing.length > 1) {
    for (const b of slowing) add('blocking', { path: b.url, box: { x: 0, y: 0, w: 0, h: 0 }, text: b.url.split('/').pop() ?? '' }, 'blocking');
  }
  return [...groups.values()].filter((g) => RULES[g.rule]);
}

const worst = (values: number[], better: Measure['better']): number =>
  better === 'higher' ? Math.min(...values) : Math.max(...values);

const round = (n: number): number => Math.round(n * 100) / 100;

/** Problems in the head of the page have no spot to put a pin on. */
export const hasPlace = (node: { path: string; box: Box }): boolean => node.box.w >= 1 && node.path !== 'html';

/** Long lines only exist on wide screens, so these places were measured on the laptop. */
const WIDE = new Set(['lines-long']);

function marksFor(nodes: { path: string; box: Box; from?: string }[], first: FirstVisit, second: SecondVisit): Mark[] {
  const marks: Mark[] = [];
  const placed = nodes.filter(hasPlace).slice(0, 12);
  for (const n of placed) {
    if (WIDE.has(n.from ?? '')) continue;
    const after = second.boxes.phone[n.path];
    marks.push({ view: 'phone', before: n.box, ...(after ? { after } : {}) });
  }
  for (const n of placed) {
    const before = WIDE.has(n.from ?? '') ? n.box : first.laptopBoxes[n.path];
    const after = second.boxes.laptop[n.path];
    if (before && before.w > 1) marks.push({ view: 'desktop', before, ...(after ? { after } : {}) });
  }
  return marks;
}

function measureFor(group: Group, first: FirstVisit, second: SecondVisit): Measure | undefined {
  const spec = RULES[group.rule]?.measure;
  if (!spec) return undefined;
  const values = group.nodes.map((n) => n.value).filter((v): v is number => v !== undefined);
  let before = spec.unit === 'count' ? group.nodes.length : values.length ? worst(values, spec.better) : 0;
  let after: number | undefined;
  switch (group.rule) {
    case 'contrast-photo': {
      const paths = new Set(group.nodes.map((n) => n.path));
      const again = second.photoWords.filter((w) => paths.has(w.path)).map((w) => w.value);
      after = again.length ? Math.min(...again) : undefined;
      break;
    }
    case 'slow-main':
      after = second.speed.main;
      break;
    case 'jumps':
      after = second.speed.shift;
      break;
    case 'heavy-pictures':
      before = first.lighter.reduce((sum, p) => sum + p.before, 0);
      after = first.lighter.reduce((sum, p) => sum + p.bytes, 0);
      break;
    case 'sideways':
      after = Math.max(0, ...second.issues.filter((i) => i.rule === 'sideways').flatMap((i) => i.nodes.map((n) => n.value ?? 0)));
      break;
    default:
      if (spec.unit === 'count') {
        const still = second.issues.filter((i) => (FAMILY[i.rule] ?? i.rule) === group.rule).flatMap((i) => i.nodes);
        after = still.length;
      } else {
        const again = (second.readings[group.rule] ?? []).map((r) => r.value).filter((v): v is number => v !== null);
        after = again.length ? worst(again, spec.better) : undefined;
      }
  }
  let target = group.rule === 'heavy-pictures' ? round(after ?? 0) : spec.target;
  if (group.rule === 'blurry-pictures') target = Math.round(Number(group.nodes.find((n) => n.value === before)?.data?.shown ?? 0) * 2);
  if (group.rule === 'contrast' || group.rule === 'contrast-photo') {
    // Follow the hardest element, so before and after speak about the same words.
    const hardest = [...group.nodes].sort((a, b) => (a.value ?? 21) - (b.value ?? 21))[0]!;
    before = hardest.value ?? before;
    if (group.rule === 'contrast') {
      const paths = first.issues.filter((i) => i.rule === 'contrast').flatMap((i) => i.nodes.map((n) => n.path));
      const again = second.readings.contrast?.[paths.indexOf(hardest.path)];
      after = again?.value ?? after;
      target = Number(hardest.data?.need ?? spec.target);
    } else {
      const again = second.photoWords.find((w) => w.path === hardest.path);
      after = again?.value ?? after;
      target = first.photoWords.find((w) => w.path === hardest.path)?.need ?? spec.target;
    }
  }
  return { ...spec, target, before: round(before), ...(after === undefined ? {} : { after: round(after) }) };
}

/** The bar at the bottom of the screen answers more than one problem at once. */
const answers = (change: Change, rules: Set<string>): boolean =>
  rules.has(change.rule) || (change.kind === 'bar' && change.items.some((i) => rules.has(i.rule)));

function stateOf(group: Group, measure: Measure | undefined, second: SecondVisit): FindingState {
  const rules = new Set(group.nodes.map((n) => n.from));
  const touched = second.kept.some((c) => answers(c, rules)) || ['heavy-pictures', 'slow-main', 'jumps'].includes(group.rule);
  // A design note can also settle a measured problem, such as a page with nothing to press.
  const gone = group.rule === 'no-action' && !second.issues.some((i) => i.rule === 'no-action');
  if (!touched && !gone) return 'advice';
  if (group.rule === 'contrast') {
    const before = new Set(group.nodes.map((n) => n.path));
    const left = second.issues.filter((i) => i.rule === 'contrast').flatMap((i) => i.nodes).filter((n) => before.has(n.path)).length;
    return left === 0 ? 'fixed' : left < before.size * 0.5 ? 'better' : 'advice';
  }
  if (measure?.after !== undefined) {
    const { after, before, target, better } = measure;
    const reached = better === 'higher' ? after >= target - 0.05 : after <= target + 0.005;
    if (reached) return 'fixed';
    const moved = better === 'higher' ? after > before * 1.1 : after < before * 0.9;
    return moved ? 'better' : 'advice';
  }
  const paths = new Set(group.nodes.map((n) => n.path));
  const still = second.issues.filter((i) => rules.has(i.rule)).some((i) => i.nodes.some((n) => paths.has(n.path)));
  return still ? 'better' : 'fixed';
}

const escape = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function htmlFor(group: Group, first: FirstVisit, second: SecondVisit): string {
  const rules = new Set(group.nodes.map((n) => n.from));
  const fileOf = (p: LighterPicture): string => `${escape(p.name.replace(/\.\w+$/, ''))}-${p.width}.webp`;
  const isBackground = (p: LighterPicture): boolean => first.images.find((i) => i.path === p.path)?.background ?? false;
  if (group.rule === 'heavy-pictures') {
    return first.lighter
      .map((p) => (isBackground(p)
        ? `<!-- in the CSS --> background-image: url("${fileOf(p)}");`
        : `<img src="${fileOf(p)}" width="${p.width}" height="${p.height}" alt="…">`))
      .join('\n');
  }
  if (group.rule === 'slow-main') {
    const main = first.lighter.find((p) => p.url === first.vitals.mainUrl);
    if (!main) return '';
    return isBackground(main)
      ? `<link rel="preload" as="image" href="${fileOf(main)}" fetchpriority="high">`
      : `<img src="${fileOf(main)}" fetchpriority="high" …>`;
  }
  const bar = second.kept.find((c) => c.kind === 'bar');
  if (bar && answers(bar, rules)) return `${barHtml(bar.items)}\n\n<style>\n${cssFor(second.css, BAR_LABEL)}\n</style>`;
  if (group.rule === 'phone-far') return `<a href="tel:${escape(String(group.nodes[0]?.data?.tel ?? ''))}">Call us</a>`;
  if (group.rule === 'no-share-picture' && !second.kept.some((c) => c.rule === 'no-share-picture')) return '<meta property="og:image" content="https://…/share.jpg">';
  if (group.rule === 'blocking') return group.nodes.slice(0, 5).map((n) => `<script src="…/${escape(n.text)}" defer></script>`).join('\n');
  return second.kept
    .filter((c) => rules.has(c.rule) && c.kind !== 'css')
    .map((c) => {
      if (c.kind === 'phone') return `<a href="tel:${c.tel}">${escape(c.text)}</a>`;
      if (c.kind === 'attr' && c.rule !== 'jumps') {
        const attribute = `${c.name}="${escape(c.value)}"`;
        return c.selector === 'html' ? `<html ${attribute}>` : `<!-- ${c.selector} -->\n${attribute}`;
      }
      if (c.kind === 'text') return `<h1>${escape(c.value)}</h1>`;
      if (c.kind === 'label') return `<!-- in front of ${c.selector} -->\n<label for="…">${escape(c.value)}</label>`;
      if (c.kind === 'head') return c.html;
      return '';
    })
    .filter(Boolean)
    .slice(0, 8)
    .join('\n');
}

/** The part of the patch that stands under one comment, with all its brackets. */
export function cssFor(css: string, label: string): string {
  const start = css.indexOf(`/* ${label} */`);
  if (start < 0) return '';
  const lines: string[] = [];
  let depth = 0;
  for (const line of css.slice(css.indexOf('\n', start) + 1).split('\n')) {
    if (depth === 0 && /^\s*(\/\*|@media|\})/.test(line)) break;
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    lines.push(line);
  }
  // Repairs for phones are indented, because they stand inside a media query.
  const inside = lines[0]?.startsWith('  ') ?? false;
  return lines.map((line) => (inside ? line.replace(/^ {2}/, '') : line)).join('\n').trim();
}

export function labelsFor(groups: Group[], notes: Notes | null): Record<string, string> {
  const labels: Record<string, string> = { jumps: 'Room for the pictures, so nothing jumps' };
  for (const g of groups) for (const n of g.nodes) labels[n.from] = RULES[g.rule]!.title(g.nodes.length);
  for (const [i, note] of (notes?.problems ?? []).entries()) labels[`eye-${i}`] = note.title.replace(/\*\//g, '');
  return labels;
}

function measuredFindings(groups: Group[], first: FirstVisit, second: SecondVisit, labels: Record<string, string>): Finding[] {
  return groups.map((group) => {
    const rule = RULES[group.rule]!;
    const measure = measureFor(group, first, second);
    const state = stateOf(group, measure, second);
    if (measure && (group.rule === 'tap-tiny' || group.rule === 'tap-small')) measure.target = Math.min(measure.target, TAP_GOAL);
    const css = cssFor(second.css, labels[group.nodes[0]!.from] ?? '');
    const html = htmlFor(group, first, second);
    const code = html || css;
    let note = rule.note;
    const better = second.kept.find((c) => c.kind === 'text' && c.rule === group.rule);
    if (better?.kind === 'text') note = `Try: “${better.value}”`;
    if (group.nodes.some((n) => second.dropped.has(n.from))) {
      note = group.rule === 'no-viewport'
        ? 'One line is not enough here. The layout was made for a wide screen, and it needs a version for phones.'
        : state === 'advice'
          ? `${rule.note} The agent tried it and something else on the page broke, so this one needs a closer look.`
          : `${rule.note} One part of the repair was taken back, because something else on the page broke.`;
    }
    return {
      id: group.rule,
      rule: group.rule,
      area: rule.area,
      weight: rule.weight(group.nodes.length, measure?.before ?? 0),
      title: rule.title(group.nodes.length),
      why: rule.why,
      count: group.nodes.length,
      about: [...new Set(group.nodes.filter(hasPlace).map((n) => n.text.slice(0, 60).trim()).filter((t) => t.length > 3 && !/\.(jpe?g|png|webp|gif|avif|svg)$/i.test(t)))].slice(0, 3),
      marks: group.rule === 'blocking' ? [] : marksFor(group.nodes, first, second),
      ...(measure ? { measure } : {}),
      fix: {
        kind: group.rule === 'heavy-pictures' || group.rule === 'slow-main' ? 'picture' : html ? 'html' : css ? 'css' : 'advice',
        note,
        ...(code ? { code } : {}),
      },
      state,
      by: 'check',
    };
  });
}

function seenFindings(first: FirstVisit, second: SecondVisit, labels: Record<string, string>): Finding[] {
  return second.notes.map(({ note, held, second: verdict }, index) => {
    const nodes = note.elements
      .map((id) => first.outline.items.find((i) => i.id === id))
      .filter((i) => i !== undefined)
      .map((i) => ({ path: i.path, box: i.box }));
    const code = held ? cssFor(second.css, labels[`eye-${index}`] ?? '') : '';
    return {
      id: `eye-${index}`,
      rule: 'eye',
      area: note.area,
      weight: note.weight,
      title: note.title,
      why: note.why,
      count: 1,
      marks: marksFor(nodes, first, second),
      fix: { kind: code ? 'css' : 'advice', note: note.advice, ...(code ? { code } : {}) },
      state: held ? 'fixed' : 'advice',
      by: 'eye',
      ...(note.quote ? { quote: note.quote } : {}),
      ...(held && verdict ? { second: verdict } : {}),
    };
  });
}

/** Counts only what was measured. The model's opinion never moves the score. */
export function scoreOf(findings: Finding[]): Score {
  const measured = findings.filter((f) => f.by === 'check');
  const left = (f: Finding): number => (f.state === 'fixed' ? 0 : f.state === 'better' ? 0.4 : 1);
  // Each new problem costs a little less than the one before it, so the scale never runs out.
  const total = (list: Finding[], share: (f: Finding) => number, patience: number): number =>
    Math.round(100 * Math.exp(-list.reduce((sum, f) => sum + COST[f.weight] * share(f), 0) / patience));
  const areas = Object.fromEntries(
    AREAS.map((area) => {
      const here = measured.filter((f) => f.area === area);
      return [area, { before: total(here, () => 1, 45), after: total(here, left, 45) }];
    }),
  ) as Score['areas'];
  return { before: total(measured, () => 1, 120), after: total(measured, left, 120), areas };
}

/** A headline only tells what a place is about when it shares a word with the title or the description of the page. */
function headlineTells({ outline }: FirstVisit): boolean {
  const headline = outline.items.find(({ tag }) => tag === 'h1');
  const wordsOf = (text: string): string[] => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
  const about = new Set(wordsOf(`${outline.title} ${outline.description}`));
  const own = wordsOf(headline?.text ?? '');
  return own.length > 2 && own.some((word) => about.has(word));
}

function goodThings(groups: Group[], first: FirstVisit, notes: Notes | null): string[] {
  const found = new Set(groups.map((g) => g.rule));
  if (!headlineTells(first)) found.add('headline-empty');
  const list = [...(notes?.good ?? [])];
  if (first.speed.main <= 2.5) list.push(`The first screen appears in ${first.speed.main.toFixed(1)} seconds.`);
  // One line for each subject, so nobody reads twice that the headline is good.
  const subject = (text: string): string => /headline|button|picture|photo|text|phone/i.exec(text)?.[0].toLowerCase() ?? text;
  const taken = new Set(list.map(subject));
  for (const p of PRAISE) {
    if (p.unless.some((r) => found.has(r)) || taken.has(subject(p.text))) continue;
    taken.add(subject(p.text));
    list.push(p.text);
  }
  return list.slice(0, 4);
}

function fallbackSummary(findings: Finding[]): string {
  const [one, two] = findings;
  if (!one) return 'This page is in good shape. Nothing here gets in the way of a visitor.';
  const lower = (t: string): string => (t.startsWith('Google') ? t : t[0]!.toLowerCase() + t.slice(1));
  if (one.weight === 1) return `This page is in good shape, and what is left is small: ${lower(one.title)}${two ? `, and ${lower(two.title)}` : ''}.`;
  return two
    ? `Two things cost this page the most: ${lower(one.title)}, and ${lower(two.title)}.`
    : `One thing stands out: ${lower(one.title)}.`;
}

const rank = (f: Finding): number => f.weight * 10 + (f.by === 'check' ? 1 : 0) + Math.min(f.count, 9) / 10;

export function assemble(groups: Group[], first: FirstVisit, second: SecondVisit, notes: Notes | null, labels: Record<string, string>) {
  const findings = [...measuredFindings(groups, first, second, labels), ...seenFindings(first, second, labels)]
    .sort((a, b) => rank(b) - rank(a));
  return {
    findings,
    score: scoreOf(findings),
    good: goodThings(groups, first, notes),
    summary: notes?.summary || fallbackSummary(findings),
  };
}

export type { Group, Note };
