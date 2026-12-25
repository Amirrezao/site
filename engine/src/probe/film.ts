/**
 * The film of the repairs. While they are put on one after the other, this writes down what changes
 * in the page itself, not how it looks. So the film is small, and it can be stopped at any repair.
 */
import { record } from '@rrweb/record';
import type { Box } from '../types';
import { boxOf, find, isSeen, viewWidth } from './dom';
import type { Cut } from './contract';

interface Entry {
  type: number;
  timestamp: number;
  data?: { source?: number };
}

const entries: Entry[] = [];
const cuts: number[] = [];
let stop: (() => void) | undefined;

/** Longer films are not worth the wait. */
const MOST = 5_000_000;
/** All letters of the page together, in bytes. */
const MOST_LETTERS = 340_000;

/**
 * Letters only load on the website they belong to, so the film brings along the ones this page has
 * really used. Pictures can be shown anywhere, and stay where they are.
 */
async function withLetters(text: string): Promise<string> {
  const used = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\.(woff2?|ttf|otf)([?#]|$)/i.test(n) && text.includes(n));
  let left = MOST_LETTERS;
  for (const url of new Set(used)) {
    const file = await fetch(url, { cache: 'force-cache', signal: AbortSignal.timeout(900) }).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    if (!file || file.size > left) continue;
    left -= file.size;
    const data = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.readAsDataURL(new Blob([file], { type: 'font/woff2' }));
    });
    text = text.replaceAll(url, data);
  }
  return text;
}

const api = {
  start(): void {
    entries.length = 0;
    cuts.length = 0;
    stop = record({
      emit: (entry) => void entries.push(entry as Entry),
      slimDOMOptions: 'all',
      sampling: { mousemove: false, mouseInteraction: false, scroll: 0, media: 0, input: 'last' },
      recordCanvas: false,
      collectFonts: false,
    }) as (() => void) | undefined;
  },
  /** Everything up to here belongs to the repair that was just made. */
  cut(path = ''): Cut {
    cuts.push(entries.length);
    const el = path ? find(path) : null;
    return { box: el && isSeen(el) ? boxOf(el) : null, wide: viewWidth() };
  },
  /** The film, packed. An empty text means that there is none. */
  async end(): Promise<string> {
    stop?.();
    stop = undefined;
    // The clock of the film: one second for every repair, however long it took in the page.
    let step = 0;
    entries.forEach((entry, i) => {
      while (step < cuts.length && i >= cuts[step]!) step++;
      entry.timestamp = step * 1000 + Math.min(900, i - (step ? cuts[step - 1]! : 0));
    });
    // Changes of the window are kept with the cuts. The player would take them for a larger phone.
    const plain = JSON.stringify(entries.filter((e) => !(e.type === 3 && e.data?.source === 4)));
    if (!entries.length || plain.length > MOST) return '';
    const text = await withLetters(plain);
    const packed = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    let letters = '';
    for (let i = 0; i < packed.length; i += 32_768) letters += String.fromCharCode(...packed.subarray(i, i + 32_768));
    return btoa(letters);
  },
};

(window as unknown as { __film: typeof api }).__film = api;
