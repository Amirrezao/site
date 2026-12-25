import { readFileSync } from 'node:fs';
import type { Report } from '@site/engine/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerChat } from '../src/chat';

const NOW = '2026-07-28';
const HOME = 'https://amirrezao.github.io/site/';
const ID = '0123456789abcdef';
const report = JSON.parse(readFileSync(new URL('../../web/public/samples/fern/report.json', import.meta.url), 'utf8')) as Report;
const mine = JSON.stringify({ ...report, id: ID, sample: false, shots: { ...report.shots, phone: { before: { ...report.shots.phone.before, src: `reviews/${ID}/phone-before.webp` }, after: { ...report.shots.phone.after, src: `reviews/${ID}/phone-after.webp` } } } });

const taken: unknown[][] = [];
const desk = {
  take: (...given: unknown[]) => { taken.push(given); return Promise.resolve(given[0] === 'full.example' ? { ok: false, reason: 'visitor-limit' } : { ok: true, id: ID, state: 'waiting', ahead: 0 }); },
  report: (id: string) => Promise.resolve(id === ID ? mine : null),
  find: () => Promise.resolve(null),
};

async function ask(method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}, init: RequestInit = {}) {
  const name = method === 'tools/call' ? params.name : params.uri;
  const response = await answerChat(new Request('https://site.example.workers.dev/mcp', {
    method: 'POST',
    headers: { 'mcp-protocol-version': NOW, 'mcp-method': method, ...(name ? { 'mcp-name': String(name) } : {}), ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': NOW } } }),
    ...init,
  }), { SITE_ORIGIN: 'https://amirrezao.github.io' } as never, desk as never);
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}

describe('the report in a chat', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says what it can do, with names and shapes that clients accept', async () => {
    const { status, body } = await ask('tools/list');
    expect(status).toBe(200);
    expect(body.result).toMatchObject({ resultType: 'complete', cacheScope: 'public' });
    for (const tool of body.result.tools) {
      expect(tool.name).toMatch(/^[a-z_]{1,64}$/);
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
    expect((await ask('server/discover')).body.result.supportedVersions[0]).toBe(NOW);
  });

  it('greets older clients the way they know', async () => {
    const { status, body } = await ask('x', {}, {}, {
      headers: {}, body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } }),
    });
    expect(status).toBe(200);
    expect(body.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'site' } });
    expect(body.result.resultType).toBeUndefined();
  });

  it('refuses messages whose headers say something else', async () => {
    expect((await ask('tools/list', {}, { 'mcp-method': 'tools/call' })).body.error.code).toBe(-32020);
    expect((await ask('tools/list', {}, { 'mcp-protocol-version': '2025-11-25' })).status).toBe(400);
    expect((await ask('tools/call', { name: 'get_review', arguments: { id: ID } }, { 'mcp-name': 'review_page' })).body.error.code).toBe(-32020);
    expect((await ask('tools/list', {}, { origin: 'http://somewhere.example' })).status).toBe(403);
    expect((await ask('tools/list', {}, {}, { method: 'GET', body: undefined })).status).toBe(405);
  });

  it('starts a review from the share that belongs to chats', async () => {
    const { body } = await ask('tools/call', { name: 'review_page', arguments: { url: 'lupo.example' } });
    expect(taken.at(-1)).toEqual(['lupo.example', 'chat', false, false, 5]);
    expect(body.result.structuredContent).toMatchObject({ state: 'done', id: ID });
    const full = await ask('tools/call', { name: 'review_page', arguments: { url: 'full.example' } });
    expect(full.body.result.isError).toBe(true);
    expect(full.body.result.content[0].text).toContain('used up for today');
  });

  it('hands over the pictures, the numbers and the repairs', async () => {
    const { result } = (await ask('tools/call', { name: 'get_review', arguments: { id: ID } })).body;
    expect(result.structuredContent.report).toMatchObject({
      whole: `${HOME}#r-${ID}`, score: { before: report.score.before, after: report.score.after }, pictures: { before: `https://site.example.workers.dev/reviews/${ID}/phone-before.webp` },
    });
    expect(JSON.stringify(result)).not.toMatch(/undefined|NaN/);
    const repairs = (await ask('tools/call', { name: 'get_repairs', arguments: { id: ID } })).body.result;
    expect(repairs.content[0].text).toContain(report.css);
    expect((await ask('tools/call', { name: 'get_repairs', arguments: { id: 'ffffffffffffffff' } })).body.result.isError).toBe(true);
  });

  it('shows a sample without a review', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => { asked.push(url); return Promise.resolve(Response.json(report)); });
    const { result } = (await ask('tools/call', { name: 'show_sample', arguments: { shop: 'fern' } })).body;
    expect(asked).toEqual([`${HOME}samples/fern/report.json`]);
    expect(result.structuredContent.report.whole).toBe(`${HOME}#sample-fern`);
    expect(result.structuredContent.report.pictures.after).toBe(`${HOME}samples/fern/phone-after.webp`);
  });

  it('brings a view that may only load pictures from the two places it needs', async () => {
    const [view] = (await ask('resources/read', { uri: 'ui://site/report.html' })).body.result.contents;
    expect(view.mimeType).toBe('text/html;profile=mcp-app');
    expect(view.text).toContain(`${HOME}fonts/archivo.woff2`);
    expect(view.text).not.toContain('{{');
    expect(view._meta.ui.csp).toEqual({ resourceDomains: ['https://amirrezao.github.io', 'https://site.example.workers.dev'], connectDomains: [] });
  });
});
