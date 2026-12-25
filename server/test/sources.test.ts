import { describe, expect, it } from 'vitest';
import { ARCHIVE_FILES, findCopy } from '../src/archive';
import { realVisitors } from '../src/google';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const json = (body: unknown, status = 200): Response => Response.json(body, { status });

describe('an old copy of a page', () => {
  it('is the one closest to ten years ago', async () => {
    const asked: string[] = [];
    const copy = await findCopy('https://www.lupo.com/menu/', async (url) => {
      asked.push(url);
      return json([['timestamp', 'original'], ['20160328101112', 'http://lupo.com:80/menu/']]);
    }, NOW);
    expect(copy).toEqual({
      date: '2016-03-28',
      open: 'https://web.archive.org/web/20160328101112if_/http://lupo.com/menu/',
      source: 'https://web.archive.org/web/20160328101112/http://lupo.com/menu/',
    });
    expect(asked).toHaveLength(1);
    const query = new URL(asked[0]!).searchParams;
    expect(query.get('url')).toBe('www.lupo.com/menu/');
    expect(query.get('closest')!.slice(0, 4)).toBe('2016');
  });

  it('asks a second time when the list is empty', async () => {
    const copy = await findCopy('https://lupo.com/', async (url) => (url.includes('/cdx/')
      ? json([])
      : json({ archived_snapshots: { closest: { available: true, status: '200', timestamp: '20180102030405' } } })), NOW);
    expect(copy?.date).toBe('2018-01-02');
  });

  it('is not worth it when it is too young, or when it belongs to somebody else', async () => {
    const answer = (stamp: string, address: string) => findCopy('https://lupo.com/', async () => json([['timestamp', 'original'], [stamp, address]]), NOW);
    expect(await answer('20251101000000', 'https://lupo.com/')).toBeNull();
    expect(await answer('20160101000000', 'https://evil.com/')).toBeNull();
    expect(await answer('2016', 'https://lupo.com/')).toBeNull();
    expect(await findCopy('https://lupo.com/', async () => { throw new Error('offline'); }, NOW)).toBeNull();
  });

  it('is measured without the files of the archive', () => {
    expect(ARCHIVE_FILES.test('https://web.archive.org/_static/js/bundle.js')).toBe(true);
    expect(ARCHIVE_FILES.test('https://web-static.archive.org/_static/css/banner.css')).toBe(true);
    expect(ARCHIVE_FILES.test('https://web.archive.org/web/20160328101112im_/http://lupo.com/table.jpg')).toBe(false);
  });
});

describe('real visitors', () => {
  const crux = (p75: number | string) => ({ histogram: [{ density: 0.6 }, { density: 0.3 }, { density: 0.1 }], percentiles: { p75 } });
  const record = { record: { metrics: { largest_contentful_paint: crux(3120), cumulative_layout_shift: crux('0.04') }, collectionPeriod: { firstDate: { year: 2026, month: 11, day: 4 }, lastDate: { year: 2026, month: 12, day: 1 } } } };
  const lab = { lighthouseResult: { categories: { performance: { score: 0.47 }, accessibility: { score: 1 } }, audits: { 'largest-contentful-paint': { numericValue: 9120 } } } };

  it('come from the whole website when the page has too few', async () => {
    const bodies: string[] = [];
    const found = await realVisitors('https://lupo.com/menu', 'key', async (url, init) => {
      if (url.includes('pagespeed')) return json(lab);
      bodies.push(String(init?.body));
      return bodies.length === 1 ? json({}, 404) : json(record);
    });
    expect(JSON.parse(bodies[0]!)).toMatchObject({ url: 'https://lupo.com/menu', formFactor: 'PHONE' });
    expect(JSON.parse(bodies[1]!)).toMatchObject({ origin: 'https://lupo.com' });
    expect(found).toMatchObject({ state: 'found', scope: 'website', from: '2026-11-04', to: '2026-12-01', main: { value: 3.12, good: 0.6 }, shift: { value: 0.04 }, lab: { speed: 47, access: 100, main: 9.12 } });
    expect(found.answer).toBeUndefined();
  });

  it('may be nobody, and one half may fail without the other', async () => {
    expect(await realVisitors('https://lupo.com/', 'key', async (url) => (url.includes('pagespeed') ? json({}, 500) : json({}, 404)))).toEqual({ state: 'none' });
    expect(await realVisitors('https://lupo.com/', 'key', async (url) => (url.includes('pagespeed') ? json(lab) : json({}, 403)))).toMatchObject({ state: 'none', lab: { speed: 47 } });
    await expect(realVisitors('https://lupo.com/', 'key', async () => json({}, 403))).rejects.toThrow('403');
  });
});
