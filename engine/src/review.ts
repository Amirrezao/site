import type { Look, Notes } from './agent/critic';
import { leansOn, prove, type TurnedDown } from './agent/proof';
import { compareReports, wordsToFind } from './again';
import { assemble, groupIssues, hasPlace, labelsFor } from './assemble';
import type { KnownCompanies } from './company';
import { labelView, NIGHT_DEPTH, OUTFIT_DEPTH } from './dyes';
import { firstVisit, TORN_HEIGHT, type FirstVisit } from './first';
import type { BrowserLike, Host, PageLike } from './port';
import { RULES } from './rules';
import { secondVisit, type SecondVisit } from './second';
import { placeOf } from './url';
import type { BarView, Errand, FilmView, LiveEvent, NightView, Outfit, Report, Shot, Step, StepKind, StretchView, View } from './types';
import { LAPTOP, OLD_PHONE, PHONE } from './visit';
import type { Change } from './probe/contract';

export interface ReviewOptions {
  id: string;
  /** How many times the model may correct a repair that did not hold. */
  retries?: number;
  /** Loads the page twice more on a slow phone. It takes a few seconds of browser time, so it is off unless somebody asks. */
  oldPhone?: boolean;
  /** An earlier report on the same page. Every pin of it is looked for again. */
  previous?: Report;
  /** Names for the made-up companies of the samples. */
  known?: KnownCompanies;
}

const megabytes = (bytes: number): string =>
  bytes > 950_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`;

async function withPage<T>(host: Host, work: (page: PageLike) => Promise<T>): Promise<T> {
  const browser: BrowserLike = await host.launch();
  try {
    return await work(await browser.newPage());
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** Words from the model turned into changes the page can wear. */
function wordChanges(first: FirstVisit, notes: Notes): Change[] {
  const changes: Change[] = [];
  const nameless = new Set(first.issues.filter((i) => i.rule === 'image-alt').flatMap((i) => i.nodes.map((n) => n.path)));
  for (const p of notes.pictures) {
    const item = first.outline.items.find((i) => i.id === p.id);
    if (item && nameless.has(item.path) && p.text) {
      changes.push({ kind: 'attr', rule: 'image-alt', path: item.path, selector: item.selector, name: 'alt', value: p.text });
    }
  }
  const empty = first.issues.find((i) => i.rule === 'headline-empty')?.nodes[0]?.path;
  for (const w of notes.words.slice(0, 3)) {
    const item = first.outline.items.find((i) => i.id === w.id);
    if (!item || !/^(h[1-3]|button|link)$/.test(item.tag) || !w.text || w.text.length > 70 || item.look.startsWith('an icon')) continue;
    if (w.text.trim().toLowerCase() === item.text.trim().toLowerCase()) continue;
    const rule = item.path === empty ? 'headline-empty' : 'words';
    changes.push({ kind: 'text', rule, path: item.path, selector: item.selector, value: w.text });
  }
  return changes;
}

/** What the page can say about itself when its link is sent. The words come from the page, or from the model. */
function labelChanges(first: FirstVisit, notes: Notes | null): Change[] {
  const has = (rule: string): boolean => first.issues.some((i) => i.rule === rule);
  const text = (notes?.description || first.label?.words.text || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return [
    ...(has('no-description') && text.length >= 40 ? [{ kind: 'head' as const, rule: 'no-description', html: `<meta name="description" content="${text}">` }] : []),
    ...(has('no-share-picture') && first.label ? [{ kind: 'head' as const, rule: 'no-share-picture', html: `<meta property="og:image" content="${new URL(first.finalUrl).origin}/share.jpg">` }] : []),
  ];
}

/** Where the same elements sit before and after, from top to bottom. */
function anchorsFor(first: FirstVisit, second: SecondVisit, view: View): [number, number][] {
  const pairs: [number, number][] = [[0, 0]];
  const rows = first.outline.items
    .map((item) => {
      const before = view === 'phone' ? item.box : first.laptopBoxes[item.path];
      const after = view === 'phone' ? second.boxes.phone[item.path] : second.boxes.laptop[item.path];
      return before && after ? ([Math.round(before.y), Math.round(after.y)] as [number, number]) : null;
    })
    .filter((p) => p !== null)
    .sort((a, b) => a[0] - b[0]);
  for (const [before, after] of rows) {
    const last = pairs.at(-1)!;
    if (before - last[0] > 24 && after >= last[1]) pairs.push([before, after]);
  }
  const end = view === 'phone' ? [first.phone.height, second.phone.height] : [first.laptop.height, second.laptop.height];
  pairs.push([end[0]!, end[1]!]);
  return pairs;
}

const ERRANDS = { call: 'call', hours: 'see when it is open', address: 'find the place' } as const;

/** One errand in a sentence: what somebody has to do. */
export function walked({ found, screens, taps, byHand }: Errand): string {
  if (found === 'nowhere') return 'not on this page';
  const steps = [
    ...(screens ? [`${screens} ${screens === 1 ? 'screen' : 'screens'} down`] : []),
    ...(taps ? [`${taps} ${taps === 1 ? 'tap' : 'taps'}`] : []),
    ...(found === 'elsewhere' ? ['then another page'] : byHand && !screens ? ['in view'] : []),
  ];
  return steps.join(', ') || 'in view';
}

const far = (list: Errand[]): Errand | undefined => [...list].filter((e) => e.found === 'here').sort((a, b) => b.screens - a.screens)[0];

/** The page at the moment it tore, next to the same spot after the repairs. */
async function tornView(first: FirstVisit, second: SecondVisit, host: Host): Promise<StretchView['torn']> {
  const { torn } = first;
  if (!torn || !second.torn) return undefined;
  const at = { width: PHONE.width, height: TORN_HEIGHT };
  const main = [...torn.tears].sort((a, b) => a.box.y - b.box.y)[0]!;
  return {
    pull: torn.pull,
    before: { ...at, src: await host.save('torn-before.webp', 'image/webp', torn.bytes) },
    after: { ...at, src: await host.save('torn-after.webp', 'image/webp', second.torn) },
    boxes: torn.tears.map(({ box }) => ({ ...box, y: Math.round(box.y - torn.top) })).filter((b) => b.y < TORN_HEIGHT && b.y + b.h > 0),
    kind: main.kind,
    text: main.text,
  };
}

/** The page as it is at night, and as it could be. */
async function nightView(first: FirstVisit, second: SecondVisit, host: Host, day: { before: Shot; after: Shot }): Promise<NightView | null> {
  if (!first.night || !second.night) return null;
  const { state, reading, bytes } = first.night;
  const [word] = reading.worst;
  // Nobody shows the pictures of a night in which everything can be read.
  const fine = state === 'own' && !reading.weak;
  const kept = async (name: string, file: Uint8Array | null, height: number, else_: Shot): Promise<Shot> =>
    file && !fine ? { src: await host.save(name, 'image/webp', file), width: PHONE.width, height: Math.min(height, NIGHT_DEPTH) } : else_;
  return {
    state,
    says: reading.says,
    before: { lowest: reading.lowest, weak: reading.weak },
    after: { lowest: second.night.lowest, weak: second.night.weak },
    shots: { before: await kept('night-before.webp', bytes, first.phone.height, day.before), after: await kept('night-after.webp', second.night.bytes, second.phone.height, day.after) },
    ...(word ? { worst: { box: word.box, text: word.text, value: word.value } } : {}),
    css: second.night.css,
  };
}

/** The form with the words an assistant needs, ready to paste. */
function formCode(second: SecondVisit): string {
  const own = second.kept.filter((c) => c.kind === 'attr' && c.rule === 'sleeve');
  const lines = new Map<string, string[]>();
  for (const c of own) if (c.kind === 'attr') lines.set(c.selector, [...(lines.get(c.selector) ?? []), `${c.name}="${c.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`]);
  return [...lines].map(([selector, attributes], i) => `<!-- ${selector} -->\n${i ? '<input' : '<form'} ${attributes.join('\n      ')}>`).join('\n\n');
}

/** Goes up when the checks change. Then nobody gets an older report as the answer to a new question. */
export const EDITION = 7;

/** Reviews one page from start to finish. */
export async function review(url: string, host: Host, options: ReviewOptions): Promise<Report> {
  const now = host.now ?? Date.now;
  const start = now();
  const steps: Step[] = [];
  const emit = (event: LiveEvent): void => host.emit?.(event);
  const step = (kind: StepKind, text: string, more: Partial<Step> = {}): void => {
    const entry: Step = { at: now() - start, kind, text, ...more };
    steps.push(entry);
    emit({ type: 'step', step: entry });
  };
  const keep = async (view: View, when: 'before' | 'after', bytes: Uint8Array, height: number): Promise<Shot> => {
    const width = view === 'phone' ? PHONE.width : LAPTOP.width;
    const shot = { src: await host.save(`${view}-${when}.webp`, 'image/webp', bytes), width, height };
    emit({ type: 'shot', view, when, shot });
    return shot;
  };

  const site = new URL(url).hostname.replace(/^www\./, '');
  step('open', `Opening ${placeOf(url)} on a phone, over a 4G connection.`);
  let phoneBefore: Shot | null = null;
  const first = await withPage(host, (page) =>
    firstVisit(page, url, async (what, seen) => {
      if (what === 'measure' && seen.speed) {
        step('measure', `The first screen was ready after ${seen.speed.main.toFixed(1)} seconds. The page weighs ${megabytes(seen.speed.bytes)}.`, {
          value: { before: seen.speed.main, unit: 's' },
        });
      }
      if (what === 'phone' && seen.phone) phoneBefore = await keep('phone', 'before', seen.phone.bytes, seen.phone.height);
    }, options.oldPhone, options.previous ? wordsToFind(options.previous) : [], options.known),
  );
  const laptopBefore = await keep('desktop', 'before', first.laptop.bytes, first.laptop.height);

  const errand = far(first.errands);
  if (errand && errand.screens > 0.5) {
    step('measure', `Went through the page like a customer. To ${ERRANDS[errand.name]}, the way is ${errand.screens} ${errand.screens === 1 ? 'screen' : 'screens'} long.`, { value: { before: errand.screens, unit: 'screens' } });
  }
  const tears = (side: { steps: { at: number; tears: number }[] }): number | undefined => side.steps.find((s) => s.tears)?.at;
  const [long, large] = [tears(first.stretch.words), tears(first.stretch.size)];
  if (long) step('measure', `Pulled at the words. The page tore when they were ${long}% longer.`);
  else if (large) step('measure', `Made the letters larger. The page tore at ${large}%.`);
  if (first.night) {
    const { state, reading } = first.night;
    const told = {
      day: 'The page stays as bright as before.',
      torn: 'Parts of the page can no longer be read.',
      own: reading.weak ? 'The page turns dark as well, but some of its words are too pale.' : 'The page turns dark as well, and every word can be read.',
      dark: '',
    }[state];
    if (told) step('measure', `Switched the phone to dark. ${told}`);
  }
  const guests = first.company.list;
  if (guests.length) step('measure', `Counted who comes along: ${guests.length === 1 ? 'one other company' : `${guests.length} other companies`}, ${megabytes(guests.reduce((sum, g) => sum + g.bytes, 0))}.`);

  const groups = groupIssues(first).sort(
    (a, b) => RULES[b.rule]!.weight(b.nodes.length, 0) - RULES[a.rule]!.weight(a.nodes.length, 0),
  );
  for (const group of groups) {
    const rule = RULES[group.rule]!;
    const values = group.nodes.map((n) => n.value).filter((v): v is number => v !== undefined);
    const value = rule.measure && rule.measure.unit !== 'count' && values.length
      ? { before: rule.measure.better === 'higher' ? Math.min(...values) : Math.max(...values), unit: rule.measure.unit }
      : undefined;
    step('pin', rule.title(group.nodes.length), { finding: group.rule, ...(value ? { value } : {}) });
  }
  emit({
    type: 'pins',
    findings: groups.map((g) => ({
      id: g.rule,
      title: RULES[g.rule]!.title(g.nodes.length),
      area: RULES[g.rule]!.area,
      weight: RULES[g.rule]!.weight(g.nodes.length, 0),
      marks: g.nodes.filter(hasPlace).slice(0, 8).map((n) => ({ view: 'phone' as const, before: n.box })),
    })),
  });

  let notes: Notes | null = null;
  let turnedDown: TurnedDown[] = [];
  const look: Look = {
    host: site,
    title: first.outline.title,
    description: first.outline.description,
    language: first.outline.language,
    items: first.outline.items,
    found: groups.map((g) => RULES[g.rule]!.title(g.nodes.length)),
    facts: first.assistant.facts,
    loadSeconds: first.speed.main,
    phone: first.forModel.phone,
    marked: first.forModel.marked,
    laptop: first.forModel.laptop,
  };
  if (host.critic) {
    step('think', 'Looking at the page the way a designer would.');
    notes = await host.critic.look(look).catch((error: unknown) => {
      console.error('No notes from the model.', error);
      return null;
    });
    if (notes) {
      const proven = prove(notes.problems, look);
      if (leansOn(notes.summary, notes.problems.filter((n) => !proven.held.includes(n)))) notes.summary = '';
      notes.problems = proven.held;
      turnedDown = proven.turnedDown;
    }
    if (notes?.problems.length) {
      step('think', `Wrote down ${notes.problems.length} more ${notes.problems.length === 1 ? 'thing' : 'things'} that no ruler can measure.`);
    }
    if (turnedDown.length) {
      step('think', `Turned down ${turnedDown.length === 1 ? 'one of its own notes' : `${turnedDown.length} of its own notes`}, because the page says otherwise.`);
    }
  }
  if (notes) first.changes.push(...wordChanges(first, notes));
  first.changes.push(...labelChanges(first, notes));

  const labels = labelsFor(groups, notes);
  const second = await withPage(host, (page) =>
    secondVisit(page, {
      first,
      notes,
      critic: host.critic ?? null,
      look: host.critic ? look : null,
      labels,
      retries: options.retries ?? 2,
      old: options.oldPhone ?? false,
      letters: host.letters ?? '',
      scenes: groups.map((g) => ({ id: g.rule, weight: RULES[g.rule]!.weight(g.nodes.length, g.nodes[0]?.value ?? 0), path: g.nodes[0]?.path ?? '' })),
      onStep: (kind, data) => {
        if (kind === 'reload') {
          const saved = first.lighter.reduce((sum, p) => sum + p.before - p.bytes, 0);
          step('fix', saved > 60_000
            ? `Opened the page again with lighter pictures. They save ${megabytes(saved)}.`
            : 'Opened the page again, ready to try the repairs.');
        } else if (kind === 'apply') step('fix', 'Put the repairs on the page, all at once.');
        else if (kind === 'dropped') step('fix', `Took one repair back, because it broke something else: ${RULES[data]?.title(1).toLowerCase() ?? data}.`);
        else if (kind === 'tried') step('fix', `Tried on the page, and it holds: ${data[0]!.toLowerCase()}${data.slice(1)}`);
        else step('think', `A repair did not hold. ${data} Trying another way.`);
      },
    }),
  );
  const phoneAfter = await keep('phone', 'after', second.phone.bytes, second.phone.height);
  const laptopAfter = await keep('desktop', 'after', second.laptop.bytes, second.laptop.height);
  step('check', 'Measured everything a second time.');
  if (second.night?.css) step('fix', first.night?.state === 'own' ? 'Repaired the colours for the night.' : 'Dyed the page for the night, and measured it in the dark.');
  if (second.label) step('fix', 'Sewed a new label, for everybody who gets the link.');

  // Repairs that can't be measured get a second look: both versions side by side, without saying which one is new.
  const tried = second.notes.filter((n) => n.held);
  if (host.critic?.judge && second.forModel && tried.length) {
    const newFirst = [...options.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 2 === 0;
    const pair = newFirst ? [second.forModel, first.forModel.phone] : [first.forModel.phone, second.forModel];
    const verdicts = await host.critic.judge(pair[0]!, pair[1]!, tried.map((n) => n.note)).catch(() => null);
    if (verdicts?.length === tried.length) {
      for (const [i, n] of tried.entries()) n.second = verdicts[i] === (newFirst ? 'first' : 'second') ? 'agrees' : 'doubts';
      const sure = tried.filter((n) => n.second === 'agrees').length;
      step('check', sure === tried.length
        ? 'Compared both versions without knowing which one was new, and picked the new one.'
        : `Compared both versions without knowing which one was new. ${sure ? `The new one won in ${sure} of ${tried.length} points.` : 'There was no clear winner.'}`);
    }
  }

  const result = assemble(groups, first, second, notes, labels);
  for (const f of result.findings) {
    if (f.state === 'advice') continue;
    const m = f.measure;
    step('check', m?.label ?? 'Repaired', {
      finding: f.id,
      ...(m?.after === undefined ? {} : { value: { before: m.before, after: m.after, unit: m.unit } }),
    });
  }
  const repaired = result.findings.filter((f) => f.state !== 'advice').length;
  const open = result.findings.length - repaired;
  step('done', open
    ? `${repaired} of ${result.findings.length} are repaired. The rest needs a decision from the owner.`
    : 'Everything that was found is repaired.');

  const bar = second.kept.find((c) => c.kind === 'bar');
  const drawn: BarView | null = bar ? { items: bar.items.map(({ text, href }) => ({ text, href })), ...bar.look } : null;
  const torn = await tornView(first, second, host);
  const round = <T extends { box: { x: number; y: number; w: number; h: number } }>(list: T[]): T[] =>
    list.map((x) => ({ ...x, box: { x: Math.round(x.box.x), y: Math.round(x.box.y), w: Math.round(x.box.w), h: Math.round(x.box.h) } }));

  const film: FilmView | null = second.film && { src: await host.save('film.gz', 'application/gzip', second.film.bytes), ids: second.film.ids,
    boxes: second.film.boxes.map((b) => b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }),
    ...(second.film.wide.some((w) => w !== PHONE.width) ? { wide: second.film.wide } : {}),
  };

  const night = await nightView(first, second, host, { before: phoneBefore!, after: phoneAfter });
  const outfits: Outfit[] = [];
  for (const { bytes, ...outfit } of second.outfits) {
    outfits.push({ ...outfit, shot: { src: await host.save(`outfit-${outfit.name}.webp`, 'image/webp', bytes), width: PHONE.width, height: Math.min(second.phone.height, OUTFIT_DEPTH) } });
  }
  const label = first.label && labelView(first.label.now, second.label?.words ?? first.label.words, first.finalUrl, {
    before: first.label.bytes ? await host.save('label-before.jpg', 'image/jpeg', first.label.bytes) : '',
    after: second.label ? await host.save('label-after.jpg', 'image/jpeg', second.label.bytes) : '',
  });

  const speed: Report['speed'] = {
    before: first.speed,
    after: second.speed,
    pictures: first.lighter.map((p) => ({
      name: p.name,
      before: p.before,
      after: p.bytes,
      natural: p.natural,
      shown: p.shown,
    })),
    ...(first.old !== null && second.old !== null ? { old: { times: OLD_PHONE, before: first.old, after: second.old } } : {}),
  };
  // Two things that nobody praises, because nobody notices them.
  const fineNight = night?.state === 'own' && !night.before.weak;
  const quiet = [
    ...(night?.state === 'dark' ? ['It is dark at any hour, so it dazzles nobody at night.'] : []),
    ...(fineNight ? ['It has a version for the night, and every word in it can be read.'] : []),
    ...(first.company.list.length ? [] : ['No other company gets to know who visits it.']),
  ];
  const fitting = options.previous ? compareReports(options.previous, { ...result, speed }, first.still) : null;

  return {
    version: EDITION,
    id: options.id,
    url: first.finalUrl,
    host: placeOf(first.finalUrl),
    title: first.outline.title || site,
    createdAt: new Date(start).toISOString(),
    tookMs: now() - start,
    summary: result.summary,
    score: result.score,
    speed,
    shots: {
      phone: { before: phoneBefore!, after: phoneAfter, anchors: anchorsFor(first, second, 'phone') },
      desktop: { before: laptopBefore, after: laptopAfter, anchors: anchorsFor(first, second, 'desktop') },
    },
    assistant: { before: first.assistant, after: second.assistant },
    ...(first.errands.length ? { errands: { before: first.errands, after: second.errands } } : {}),
    ...(drawn ? { bar: drawn } : {}),
    stretch: { before: first.stretch, after: second.stretch, ...(torn ? { torn } : {}) },
    sleeve: { before: first.sleeve.checks, after: second.sleeve.checks, form: formCode(second), guide: second.sleeve.guide },
    eyes: {
      pairs: first.pairs,
      blanks: {
        phone: { before: round(first.blanks.phone), after: round(second.blanks.phone) },
        desktop: { before: round(first.blanks.desktop), after: round(second.blanks.desktop) },
      },
    },
    pattern: {
      phone: round(second.pattern.phone).map((p) => ({ ...p, parts: round(p.parts) })),
      desktop: round(second.pattern.desktop).map((p) => ({ ...p, parts: round(p.parts) })),
    },
    glance: first.glance,
    ...(night ? { night } : {}),
    ...(outfits.length ? { outfits } : {}),
    company: first.company,
    ...(label ? { label } : {}),
    ...(first.chip ? { chip: first.chip } : {}),
    ...(film ? { film } : {}),
    ...(fitting ? { fitting } : {}),
    findings: result.findings,
    good: [...result.good.slice(0, 4 - quiet.length), ...quiet],
    // A night that was fine stays fine, so what it needs next to the repairs belongs to them.
    css: fineNight && night?.css ? `${second.css}\n\n/* ${second.css ? 'So that the repairs can be read at night as well' : 'At night'} */\n${night.css}` : second.css,
    steps,
    model: notes ? host.critic!.name : null,
    ...(turnedDown.length ? { turnedDown } : {}),
  };
}
