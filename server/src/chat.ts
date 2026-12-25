/**
 * The report inside a chat. Assistants that speak the Model Context Protocol ask here for a review, and
 * show it in a small view that comes from here as well. Nothing is remembered between two calls: the id
 * of a review is all that anybody needs. Older clients begin with a handshake, and they get one.
 */
import type { FailReason } from '@site/engine';
import { isReady, measured, order } from '@site/engine/order';
import type { Report } from '@site/engine/types';
import { show } from '@site/engine/units';
import view from './chat-view.html';
import type { Desk } from './desk';
import { homeOf } from './home';
import type { Env } from './index';
import { LIMITS } from './limits';

const MODERN = '2026-07-28';
const OLDER = ['2025-11-25', '2025-06-18', '2025-03-26'];
const META = 'io.modelcontextprotocol/';
const INFO = { name: 'site', title: 'Site, a website review agent', version: '1.0.0' };
const VIEW = 'ui://site/report.html';
const SAMPLES = ['lupo', 'fern', 'northside'];
const HELP = 'Reviews web pages. Start with review_page, or with show_sample to see what comes out. Then use get_repairs to bring the repairs into the source code.';

const CODE = { parse: -32700, request: -32600, method: -32601, params: -32602, headers: -32020, version: -32022 } as const;

const ID = { type: 'string', description: 'The id that review_page or show_sample gave you.', pattern: '^([a-f0-9]{16}|lupo|fern|northside)$' };
const looksOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const ui = { ui: { resourceUri: VIEW } };
/** Always in the same order, so that clients can keep the list. */
const TOOLS = [
  {
    name: 'review_page', title: 'Review a web page',
    description: 'Opens a public web page in a real browser the way a phone shows it, measures what gets in the way of visitors (contrast, sizes, speed, missing details), tries repairs on the page and measures again. Takes about a minute and answers at once with an id. Ask get_review for the result.',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'The address of the page, for example https://example.com/' } }, required: ['url'], additionalProperties: false },
    annotations: { title: 'Review a web page', ...looksOnly, openWorldHint: true }, _meta: ui,
  },
  {
    name: 'get_review', title: 'Get a review',
    description: 'The state of a review, or its result once it is done: the scores before and after, every measured problem with its numbers, and pictures of both versions. Waits up to 20 seconds, so call it again while the state is "waiting" or "running".',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: { title: 'Get a review', ...looksOnly, openWorldHint: false }, _meta: ui,
  },
  {
    name: 'get_repairs', title: 'Get the repairs for the source code',
    description: 'Everything somebody needs to bring the repairs of a finished review into the source code: each problem with the number to reach, the elements it is about, and the CSS that was tried on the page.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: { title: 'Get the repairs', ...looksOnly, openWorldHint: false },
  },
  {
    name: 'show_sample', title: 'Show a sample review',
    description: 'A finished review of a made-up shop. It costs nothing and shows what a review looks like.',
    inputSchema: { type: 'object', properties: { shop: { type: 'string', enum: SAMPLES, description: 'lupo is a restaurant, fern sells flowers, northside repairs bikes.' } }, additionalProperties: false },
    annotations: { title: 'Show a sample review', ...looksOnly, openWorldHint: false }, _meta: ui,
  },
];

const WHY: Record<FailReason, string> = {
  'bad-link': 'That doesn’t look like a web address.',
  'private-link': 'That page isn’t public, so the agent can’t open it.',
  'not-found': 'Nothing answered at that address. Check the spelling.',
  'bad-certificate': 'The security certificate of this website doesn’t work, so browsers show a warning instead of the page. That has to be fixed first.',
  blocked: 'This website turns automatic visitors away, so the agent never got to see the page.',
  'not-a-page': 'That link leads to a file, not to a web page.',
  'too-slow': 'The page took more than 24 seconds to load, and the agent gave up. That is worth fixing first.',
  empty: 'The page opened, but there was almost nothing on it. It may be waiting for a sign-in.',
  'visitor-limit': 'The free reviews for chats are used up for today.',
  'day-limit': 'All of today’s free reviews are taken. New ones open at midnight UTC.',
  busy: 'The browser is busy right now. Try again in a minute.',
  server: 'Something broke on our side. Try again in a minute.',
};

/** What the assistant and the view get to know about a review. */
type Told =
  | { state: 'waiting' | 'running'; id: string; ahead: number }
  | { state: 'failed'; id: string; reason: string }
  | { state: 'done'; id: string; report: ReturnType<typeof brief> };

/** The parts of a report that fit into a chat. */
function brief(report: Report, home: string, server: string) {
  const at = (src: string): string => (src.startsWith('reviews/') ? `${server}/${src}` : `${home}${src}`);
  const { before, after } = report.shots.phone;
  return {
    host: report.host, page: report.url, whole: `${home}#${report.sample ? 'sample' : 'r'}-${report.id}`, madeUp: report.sample === true,
    summary: report.summary, score: { before: report.score.before, after: report.score.after },
    pictures: { before: at(before.src), after: at(after.src), width: before.width, heights: [before.height, after.height] },
    things: measured(report).map((f) => ({
      title: f.title, repaired: isReady(f), label: f.measure?.label ?? '',
      before: f.measure ? show(f.measure.before, f.measure.unit) : '',
      after: isReady(f) && f.measure?.after !== undefined ? show(f.measure.after, f.measure.unit) : '',
      note: f.fix.note,
    })),
    good: report.good,
  };
}

const inWords = (told: Told): string => {
  if (told.state === 'failed') return `The review did not work out. ${told.reason}`;
  if (told.state !== 'done') return `The review with the id ${told.id} is ${told.state === 'running' ? 'running' : told.ahead ? `waiting, with ${told.ahead} before it` : 'about to start'}. Ask get_review for it in a moment.`;
  const { report } = told;
  return [
    `${report.host}${report.madeUp ? ' (a made-up shop)' : ''} scores ${report.score.before} of 100 as it is, and ${report.score.after} with the repairs that were tried on the page.`,
    report.summary, '',
    ...report.things.map((t, i) => `${i + 1}. ${t.title}.${t.before ? ` ${t.label}: ${t.before}${t.after ? `, repaired: ${t.after}` : ''}.` : ''}${t.repaired ? '' : ' This one needs the owner.'} ${t.note}`),
    '', `Good as it is: ${report.good.join(' ')}`, '',
    `The whole report: ${report.whole}`, `For the source code, call get_repairs with the id ${told.id}.`,
  ].join('\n');
};

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** True for web pages in general. Pages that somebody opened from a plain file or an odd place stay outside. */
const isWelcome = (origin: string | null): boolean => !origin || /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || origin === 'null';

/** Header values that hold more than plain letters arrive wrapped up. */
function unwrap(value: string | null): string | null {
  const inside = /^=\?base64\?(.*)\?=$/.exec(value ?? '')?.[1];
  if (inside === undefined) return value;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(inside), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

class Refusal extends Error {
  constructor(readonly code: number, message: string, readonly status = 400, readonly data?: unknown) {
    super(message);
  }
}

interface Call {
  jsonrpc?: unknown;
  id?: string | number;
  method?: unknown;
  params?: (Record<string, unknown> & { _meta?: Record<string, unknown> }) | null;
}

export async function answerChat(request: Request, env: Env, desk: DurableObjectStub<Desk>): Promise<Response> {
  const origin = request.headers.get('origin');
  const headers = new Headers({
    'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400',
    'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id', 'x-content-type-options': 'nosniff',
  });
  if (!isWelcome(origin)) return new Response(null, { status: 403 });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') {
    headers.set('allow', 'POST');
    return new Response(null, { status: 405, headers });
  }
  const send = (body: unknown, status = 200): Response => {
    headers.set('content-type', 'application/json');
    return new Response(JSON.stringify(body), { status, headers });
  };

  let call: Call = {};
  let modern = false;
  try {
    const text = await request.text();
    if (text.length > 50_000) throw new Refusal(CODE.request, 'That is too much at once.', 413);
    try {
      call = JSON.parse(text) as Call;
    } catch {
      throw new Refusal(CODE.parse, 'That is not JSON.');
    }
    if (call === null || typeof call !== 'object' || Array.isArray(call) || call.jsonrpc !== '2.0' || typeof call.method !== 'string') throw new Refusal(CODE.request, 'One JSON-RPC request at a time, please.');
    const method = call.method as string;
    const params = call.params ?? {};
    if (typeof params !== 'object') throw new Refusal(CODE.params, 'The params have to be an object.');
    const asked = params._meta?.[`${META}protocolVersion`];
    const header = request.headers.get('mcp-protocol-version');
    modern = typeof asked === 'string' || (header !== null && header > OLDER[0]!);
    if (modern) check(request, method, params, header, asked);
    if (call.id === undefined) return new Response(null, { status: 202, headers });
    const result = await answer(method, params, modern, { env, desk, home: homeOf(env), server: new URL(request.url).origin });
    return send({ jsonrpc: '2.0', id: call.id, result: modern ? { resultType: 'complete', ...result, _meta: { [`${META}serverInfo`]: INFO } } : result });
  } catch (error) {
    const refusal = error instanceof Refusal ? error : new Refusal(-32603, 'Something went wrong here.', 500);
    if (!(error instanceof Refusal)) console.error('chat failed', error);
    // Older clients take anything but 200 for a broken connection.
    const status = modern || refusal.code === CODE.parse || refusal.code === CODE.request ? refusal.status : 200;
    return send({ jsonrpc: '2.0', id: call?.id ?? null, error: { code: refusal.code, message: refusal.message, ...(refusal.data ? { data: refusal.data } : {}) } }, status);
  }
}

/** What the headers say has to be what the message says. */
function check(request: Request, method: string, params: NonNullable<Call['params']>, header: string | null, asked: unknown): void {
  if (header !== asked) throw new Refusal(CODE.headers, 'The header MCP-Protocol-Version does not match the message.');
  if (asked !== MODERN) throw new Refusal(CODE.version, `Unsupported protocol version: ${String(asked)}`, 400, { supported: [MODERN, ...OLDER], requested: String(asked) });
  if (request.headers.get('mcp-method') !== method) throw new Refusal(CODE.headers, 'The header Mcp-Method does not match the message.');
  const name = method === 'tools/call' ? params.name : method === 'resources/read' ? params.uri : undefined;
  if (name !== undefined && unwrap(request.headers.get('mcp-name')) !== name) throw new Refusal(CODE.headers, 'The header Mcp-Name does not match the message.');
}

interface Place {
  env: Env;
  desk: DurableObjectStub<Desk>;
  home: string;
  server: string;
}

async function answer(method: string, params: NonNullable<Call['params']>, modern: boolean, place: Place): Promise<Record<string, unknown>> {
  const capabilities = { tools: {}, resources: {}, extensions: { [`${META}ui`]: { mimeTypes: ['text/html;profile=mcp-app'] } } };
  /** The same for everybody, and it only changes when the server does. */
  const keep = modern ? { ttlMs: 3_600_000, cacheScope: 'public' } : {};
  const sources = [...new Set([new URL(place.home).origin, place.server])];
  const resource = { uri: VIEW, name: 'report', title: 'A review of a web page', mimeType: 'text/html;profile=mcp-app' };
  switch (method) {
    case 'server/discover':
      return { supportedVersions: [MODERN, ...OLDER], capabilities, instructions: HELP, ...keep };
    case 'initialize': {
      const wanted = String(params.protocolVersion);
      return { protocolVersion: OLDER.includes(wanted) ? wanted : OLDER[0], capabilities, serverInfo: INFO, instructions: HELP };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS, ...keep };
    case 'resources/list':
      return { resources: [resource], ...keep };
    case 'resources/templates/list':
      return { resourceTemplates: [], ...keep };
    case 'resources/read': {
      if (params.uri !== VIEW) throw new Refusal(CODE.params, 'There is no such resource.');
      const text = view.replaceAll('{{home}}', place.home).replaceAll('{{server}}', place.server);
      return { contents: [{ uri: VIEW, mimeType: resource.mimeType, text, _meta: { ui: { csp: { resourceDomains: sources, connectDomains: [] }, prefersBorder: true } } }], ...keep };
    }
    case 'tools/call':
      return use(String(params.name), (params.arguments ?? {}) as Record<string, unknown>, place);
    default:
      throw new Refusal(CODE.method, `Method not found: ${method}`, 404);
  }
}

async function use(name: string, given: Record<string, unknown>, place: Place): Promise<Record<string, unknown>> {
  const tell = (told: Told): Record<string, unknown> => ({ content: [{ type: 'text', text: inWords(told) }], structuredContent: told, ...(told.state === 'failed' ? { isError: true } : {}) });
  const failed = (reason: FailReason, id = ''): Record<string, unknown> => tell({ state: 'failed', id, reason: `${WHY[reason]}${reason.endsWith('-limit') ? ` More can be started on ${place.home}, and show_sample always works.` : ''}` });
  const id = typeof given.id === 'string' ? given.id : '';
  if (name === 'review_page') {
    if (typeof given.url !== 'string') throw new Refusal(CODE.params, 'review_page needs a url.');
    const ticket = await place.desk.take(given.url, 'chat', false, false, LIMITS.chat);
    return ticket.ok ? look(ticket.id, place, 0).then((told) => tell(told!)) : failed(ticket.reason);
  }
  if (name === 'get_review' || name === 'show_sample') {
    const told = name === 'show_sample' ? await look(SAMPLES.includes(String(given.shop)) ? String(given.shop) : 'lupo', place, 0) : await look(id, place, 20_000);
    return told ? tell(told) : tell({ state: 'failed', id, reason: `There is no review with this id. Reviews are kept for ${LIMITS.keepMs / 86_400_000} days.` });
  }
  if (name === 'get_repairs') {
    const report = await load(id, place);
    return { content: [{ type: 'text', text: report ? order(report) : 'There is no finished review with this id.' }], ...(report ? {} : { isError: true }) };
  }
  throw new Refusal(CODE.params, `There is no tool called ${name}.`);
}

async function load(id: string, { desk, home }: Place): Promise<Report | null> {
  if (SAMPLES.includes(id)) {
    const file = await fetch(`${home}samples/${id}/report.json`, { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit);
    return file.ok ? ((await file.json()) as Report) : null;
  }
  const text = /^[a-f\d]{16}$/.test(id) ? await desk.report(id) : null;
  return text ? (JSON.parse(text) as Report) : null;
}

/** Looks at a review, and waits a little for it when it is not done yet. */
async function look(id: string, place: Place, patience: number): Promise<Told | null> {
  const until = Date.now() + patience;
  for (;;) {
    const report = await load(id, place);
    if (report) return { state: 'done', id, report: brief(report, place.home, place.server) };
    const row = /^[a-f\d]{16}$/.test(id) ? await place.desk.find(id) : null;
    if (!row) return null;
    if (row.state === 'failed') return { state: 'failed', id, reason: WHY[row.reason ?? 'server'] };
    if (Date.now() >= until) return { state: row.state === 'running' ? 'running' : 'waiting', id, ahead: row.ahead };
    await sleep(1500);
  }
}
