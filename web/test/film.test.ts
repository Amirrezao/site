import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unpack } from '../src/parts/reel';

const film = readFileSync(new URL('../public/samples/lupo/film.gz', import.meta.url));

/** What the page gets when it asks for the film. */
const answer = (body: Uint8Array, status = 200) => vi.stubGlobal('fetch', async () => new Response(new Uint8Array(body), { status }));

describe('the film of the repairs', () => {
  beforeEach(() => void vi.stubGlobal('document', { baseURI: 'https://example.com/site/' }));
  afterEach(() => void vi.unstubAllGlobals());

  it.each([
    ['packed, as it lies on the disk', film],
    ['unpacked by the server on its way', gunzipSync(film)],
  ])('is read when it arrives %s', async (_, body) => {
    answer(body);
    const events = await unpack('samples/lupo/film.gz');
    expect(events.length).toBeGreaterThan(10);
    const text = JSON.stringify(events);
    expect(text).toContain('https://example.com/site/samples/lupo/page/');
    expect(text).not.toContain('http://sample.page/');
  });

  it('says so when the film is gone', async () => {
    answer(new Uint8Array(), 404);
    await expect(unpack('samples/lupo/film.gz')).rejects.toThrow('not there any more');
  });
});
