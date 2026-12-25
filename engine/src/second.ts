import { readNoteCss } from './agent/patch';
import type { Critic, Look, Note, Notes } from './agent/critic';
import { asBefore, dyeForNight, labelFaults, mendAtNight, photographLabel, tryOutfits, type Fitted, type NightAfter } from './dyes';
import { filmRepairs, type Film, type SceneWish } from './film';
import type { FirstVisit, LighterPicture, Torn } from './first';
import { blanksOf, MODEL_DEPTH, TORN_HEIGHT } from './first';
import { onlyPale, readPhotoWords, shadePhotos, type PhotoWords } from './photos';
import type { PageLike } from './port';
import type { AssistantView, Blank, Box, Errand, Piece, Speed, StretchResult } from './types';
import { ask, dress, FAST_4G, fromBase64, LAPTOP, onOldPhone, open, PHONE, shoot, sleep, toBase64, Traffic } from './visit';
import type { Change, LabelWords, RawIssue, Reading, Sleeve } from './probe/contract';
import { lookAgain, wear, worse } from './wear';

export interface TriedNote {
  note: Note;
  /** True when the CSS was tried and nothing else on the page got worse. */
  held: boolean;
  changes: Change[];
  /** Why the last try was turned down. */
  reason: string;
  tries: number;
  /** What a blind comparison of both versions said about it. */
  second?: 'agrees' | 'doubts';
}

export interface SecondVisit {
  css: string;
  speed: Speed;
  assistant: AssistantView;
  errands: Errand[];
  stretch: StretchResult;
  /** The spot that tore on the first visit, under the same pull. */
  torn: Uint8Array | null;
  sleeve: Sleeve;
  pattern: { phone: Piece[]; desktop: Piece[] };
  blanks: { phone: Blank[]; desktop: Blank[] };
  old: number | null;
  issues: RawIssue[];
  photoWords: PhotoWords[];
  kept: Change[];
  dropped: Set<string>;
  notes: TriedNote[];
  readings: Record<string, Reading[]>;
  /** The page while the repairs go on, one after the other. */
  film: Film | null;
  night: NightAfter | null;
  outfits: Fitted[];
  /** The new label for the link. Null when the old one is fine. */
  label: { words: LabelWords; bytes: Uint8Array } | null;
  /** A small copy for the comparison. Empty when there is nothing to compare. */
  forModel: string;
  phone: { bytes: Uint8Array; height: number };
  laptop: { bytes: Uint8Array; height: number };
  boxes: { phone: Record<string, Box | null>; laptop: Record<string, Box | null> };
}

/** Serves the lighter pictures in place of the originals, at the speed a real download would take. */
async function swapPictures(page: PageLike, lighter: LighterPicture[]): Promise<void> {
  if (!lighter.length) return;
  const byUrl = new Map(lighter.map((p) => [p.url, p]));
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const small = byUrl.get(request.url());
    if (!small) {
      void request.continue().catch(() => undefined);
      return;
    }
    const wait = FAST_4G.latency + (small.bytes / FAST_4G.download) * 1000;
    void sleep(wait)
      .then(() =>
        request.respond({
          status: 200,
          contentType: small.type,
          body: fromBase64(small.data),
          headers: { 'access-control-allow-origin': '*', 'cache-control': 'max-age=600' },
        }),
      )
      .catch(() => undefined);
  });
}

/** Sets widths and heights while the page is still being read, before any picture arrives. */
const early = (changes: Change[]): string => {
  const sizes = changes.flatMap((c): { path: string; name?: string; value?: string; loose?: string; shape?: string }[] => {
    if (c.rule !== 'jumps') return [];
    if (c.kind === 'attr') return [{ path: c.path, name: c.name, value: c.value, loose: c.loose }];
    return c.kind === 'css' ? c.paths.map((path) => ({ path, shape: c.decls['aspect-ratio'] })) : [];
  });
  return `(() => {
    const todo = ${JSON.stringify(sizes)};
    const run = () => {
      for (let i = todo.length - 1; i >= 0; i--) {
        const el = document.querySelector(todo[i].path);
        if (!el) continue;
        if (todo[i].shape) Object.assign(el.style, { aspectRatio: todo[i].shape, height: 'auto' });
        else el.setAttribute(todo[i].name, todo[i].value);
        if (todo[i].loose) el.style[todo[i].loose] = 'auto';
        todo.splice(i, 1);
      }
      if (!todo.length) watcher.disconnect();
    };
    const watcher = new MutationObserver(run);
    watcher.observe(document, { childList: true, subtree: true });
  })()`;
};

const touched = (changes: Change[]): string[] => changes.flatMap((c) => (c.kind === 'css' ? c.paths : []));

export interface SecondPlan {
  first: FirstVisit;
  notes: Notes | null;
  critic: Critic | null;
  look: Look | null;
  labels: Record<string, string>;
  /** How many times the model may correct itself. */
  retries: number;
  /** Measures the first screen on an old phone as well. */
  old: boolean;
  /** Where the typefaces of the outfits are. Empty when nobody wants to try them on. */
  letters: string;
  /** Every finding that may get a scene in the film. */
  scenes: SceneWish[];
  onStep(kind: 'reload' | 'apply' | 'dropped' | 'tried' | 'retry', data: string): void;
}

/** The same pull at the same spot, now with the repairs. */
async function pullAgain(page: PageLike, { pull, tears, above }: Torn): Promise<Uint8Array | null> {
  await ask(page, 'pullPage', pull);
  const [box] = await ask(page, 'boxes', [[...tears].sort((a, b) => a.box.y - b.box.y)[0]!.path]);
  const bytes = box ? await shoot(page, PHONE.width, TORN_HEIGHT, { top: Math.max(0, Math.round(box.y - above)) }) : null;
  await ask(page, 'pullPage', {});
  return bytes;
}

/** Browser time is short: after this many milliseconds the second visit leaves out what isn't needed. */
const PATIENCE = 45_000;

/** The bar stays at the bottom of every screen. On one long picture it would lie in the middle of the page. */
const stowBar = (page: PageLike): Promise<unknown> =>
  page.evaluate("document.querySelector('.quick-contact')?.style.setProperty('visibility', 'hidden')");

/** The second visit: load the page again with every repair in place, and measure what changed. */
export async function secondVisit(page: PageLike, plan: SecondPlan): Promise<SecondVisit> {
  const { first, labels } = plan;
  const start = Date.now();
  await dress(page);
  const traffic = await Traffic.attach(page);
  await swapPictures(page, first.lighter);
  await page.evaluateOnNewDocument(early(first.changes));
  await open(page, first.finalUrl, 24_000);
  const vitals = await ask(page, 'vitals');
  const totals = traffic.totals();
  for (const p of first.lighter) {
    const file = traffic.find(p.url);
    totals.bytes += p.bytes - (file?.bytes ?? 0);
    if (!file) totals.requests += 1;
  }
  const speed: Speed = { main: vitals.main / 1000, shift: vitals.shift, ...totals };
  await page.emulateNetworkConditions(null);
  plan.onStep('reload', '');

  await ask(page, 'setAsideBanners');
  await ask(page, 'wake', first.phone.height + 1200);
  const worn = await wear((name, ...args) => ask(page, name, ...args), first.changes, labels, await ask(page, 'health'), (rule) => plan.onStep('dropped', rule));
  const { dropped, base } = worn;
  let { kept } = worn;
  plan.onStep('apply', String(kept.length));

  // A soft shade is prettier than a flat one, but only if the words can really be read on it.
  if (kept.some((c) => c.rule === 'contrast-photo')) {
    const again = await readPhotoWords(page, first.phone.height);
    if (again.some((w) => w.value < w.need)) {
      kept = kept.filter((c) => c.rule !== 'contrast-photo');
      // The first shade comes off before the second one is made, or the photo would wear both.
      await ask(page, 'apply', kept, labels);
      kept.push(...(await shadePhotos(page, first.photoWords, true)));
      await ask(page, 'apply', kept, labels);
      plan.onStep('retry', 'The shade on the photo was too light.');
    }
  }

  kept = await lookAgain((name, ...args) => ask(page, name, ...args), kept, labels, base, (issue) => onlyPale(page, issue, first.phone.height));

  const tried: TriedNote[] = [];
  let retries = plan.retries;
  for (const [index, note] of (plan.notes?.problems ?? []).entries()) {
    const rule = `eye-${index}`;
    let css = note.css;
    let result: TriedNote = { note, held: false, changes: [], reason: 'This one needs words or a decision, not CSS.', tries: 0 };
    while (css) {
      const changes = readNoteCss(css, rule, first.outline.items);
      if (!changes.length) {
        result = { ...result, reason: 'The suggested CSS was not usable.', tries: result.tries + 1 };
      } else {
        await ask(page, 'apply', [...kept, ...changes], labels);
        await sleep(40);
        let reason = worse(await ask(page, 'health'), base);
        if (!reason) {
          const pairs = await ask(page, 'readAgain', 'contrast', touched(changes));
          const weak = pairs.find((p) => p.value !== null && p.value < p.need);
          if (weak) reason = `The new colours reach a contrast of ${weak.value!.toFixed(1)}. They need ${weak.need}.`;
        }
        result = { note, held: !reason, changes: reason ? [] : changes, reason, tries: result.tries + 1 };
        if (!reason) {
          kept = [...kept, ...changes];
          plan.onStep('tried', note.advice);
          break;
        }
      }
      if (retries <= 0 || !plan.critic || !plan.look) break;
      retries--;
      plan.onStep('retry', result.reason);
      css = (await plan.critic.repair(note, css, result.reason, plan.look).catch(() => null)) ?? '';
    }
    tried.push(result);
  }
  const css = await ask(page, 'apply', kept, labels);
  await sleep(80);

  const issues = await ask(page, 'runChecks', 'phone');
  const assistant = await ask(page, 'assistantView');
  const readings: SecondVisit['readings'] = {};
  const phoneIssues = first.issues.filter((i) => i.rule !== 'lines-long');
  for (const issue of phoneIssues) readings[issue.rule] = await ask(page, 'readAgain', issue.rule, issue.nodes.map((n) => n.path));
  const errands = await ask(page, 'errands');
  const sleeve = await ask(page, 'sleeve', speed.shift);
  const stretch = await ask(page, 'stretch');
  const torn = first.torn ? await pullAgain(page, first.torn) : null;
  const pattern = { phone: await ask(page, 'pieces'), desktop: [] as Piece[] };
  await stowBar(page);
  const total = await ask(page, 'size');
  const height = Math.min(total.height, Math.round(first.phone.height * 1.12));
  const photoWords = await readPhotoWords(page, height);
  const phoneBytes = await shoot(page, PHONE.width, height);
  const small = plan.critic?.judge && tried.some((t) => t.held)
    ? toBase64(await shoot(page, PHONE.width, Math.min(height, MODEL_DEPTH), { type: 'jpeg', quality: 62, scale: 0.6 }))
    : '';
  const paths = Object.keys(first.laptopBoxes);
  const phoneBoxes = await ask(page, 'boxes', paths);
  const film = await filmRepairs(page, kept, labels, [...plan.scenes, ...tried.map(({ note, changes }, i) => ({ id: `eye-${i}`, weight: note.weight, path: touched(changes)[0] ?? '' }))]);

  // The film has put the repairs on again, and the bar with them.
  await stowBar(page);
  let night = first.night && !first.night.door ? await dyeForNight(page, first.night, height).catch(() => null) : null;
  // The outfits are an extra. A page that has needed this long already gets its report without them.
  const outfits = plan.letters && Date.now() - start < PATIENCE ? await tryOutfits(page, height, plan.letters).catch(() => []) : [];

  await ask(page, 'asLaptop');
  await page.setViewport(LAPTOP);
  await sleep(350);
  await ask(page, 'wake', first.laptop.height);
  issues.push(...(await ask(page, 'runChecks', 'desktop')));
  const long = first.issues.find((i) => i.rule === 'lines-long');
  if (long) readings['lines-long'] = await ask(page, 'readAgain', 'lines-long', long.nodes.map((n) => n.path));
  const wide = await ask(page, 'size');
  const laptopHeight = Math.min(wide.height, Math.round(first.laptop.height * 1.12));
  const laptopBytes = await shoot(page, LAPTOP.width, laptopHeight);
  const laptopBoxes = await ask(page, 'boxes', paths);
  pattern.desktop = await ask(page, 'pieces');
  let label: SecondVisit['label'] = null;
  if (first.label && labelFaults(first.label.now).length) label = { words: await ask(page, 'sewLabel', plan.notes?.description || first.label.words.text), bytes: await photographLabel(page) };
  if (first.night?.door) {
    // Colours that were chosen by day may be the wrong ones for the night of the page.
    const coloured = kept.some((c) => c.kind === 'css' && ('color' in c.decls || 'background-color' in c.decls));
    night = first.night.reading.weak || coloured
      ? await mendAtNight(page, first.night, first.finalUrl, height, () => ask(page, 'apply', kept, labels))
      : asBefore(first.night.reading);
  }
  const old = plan.old ? await onOldPhone(page, traffic.cdp, first.finalUrl) : null;

  return {
    css,
    speed,
    // The file on the server is still the same one.
    assistant: { ...assistant, ready: first.assistant.ready, readers: first.assistant.readers },
    errands,
    stretch,
    torn,
    sleeve,
    pattern,
    blanks: { phone: blanksOf(pattern.phone), desktop: blanksOf(pattern.desktop) },
    old,
    issues,
    photoWords,
    kept,
    dropped,
    notes: tried,
    readings,
    film,
    night,
    outfits,
    label,
    forModel: small,
    phone: { bytes: phoneBytes, height },
    laptop: { bytes: laptopBytes, height: laptopHeight },
    boxes: {
      phone: Object.fromEntries(paths.map((p, i) => [p, phoneBoxes[i] ?? null])),
      laptop: Object.fromEntries(paths.map((p, i) => [p, laptopBoxes[i] ?? null])),
    },
  };
}
