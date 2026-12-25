import type { FailReason } from '@site/engine';
import { TABLE_CODE } from '@site/engine/two';
import { answerChat } from './chat';
import type { Desk } from './desk';
import type { Table } from './table';

export { Desk } from './desk';
export { Table } from './table';

export interface Env {
  DESK: DurableObjectNamespace<Desk>;
  /** One for every table for two. */
  TABLE: DurableObjectNamespace<Table>;
  BROWSER: Fetcher;
  AI?: Ai;
  /** The website that may call this server. */
  SITE_ORIGIN: string;
  /** Unlocks the owner's own reviews. Set it as a secret, never in the code. */
  OWNER_KEY?: string;
  /** Opens the numbers of real visitors that Google collects. Without it that part of a report stays away. */
  GOOGLE_KEY?: string;
}

const STATUS: Partial<Record<FailReason, number>> = {
  'bad-link': 400,
  'private-link': 400,
  'visitor-limit': 429,
  'day-limit': 429,
  busy: 503,
};

const PICTURE = /^\/reviews\/([a-f\d]{16})\/((?:(?:phone|desktop|torn|night)-(?:before|after)|outfit-(?:linen|denim|velvet)|earlier)\.webp|label-(?:before|after)\.jpg|film\.gz)$/;
const REVIEW = /^\/reviews\/([a-f\d]{16})$/;
const LIVE = /^\/reviews\/([a-f\d]{16})\/live$/;
const VISITORS = /^\/reviews\/([a-f\d]{16})\/visitors$/;
const EARLIER = /^\/reviews\/([a-f\d]{16})\/earlier$/;

/** True for the website that belongs to this server, and for a copy of it on somebody's own computer. */
function isOurs(request: Request, env: Env): boolean {
  const origin = request.headers.get('origin') ?? '';
  return origin === env.SITE_ORIGIN || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function headersFor(request: Request, env: Env): Headers {
  const headers = new Headers({
    vary: 'origin',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  if (isOurs(request, env)) {
    headers.set('access-control-allow-origin', request.headers.get('origin')!);
    headers.set('access-control-allow-headers', 'content-type, x-owner-key');
    headers.set('access-control-allow-methods', 'GET, POST');
    headers.set('access-control-max-age', '86400');
  }
  return headers;
}

/** Compares two secrets without giving away how much of them matches. */
async function isOwner(request: Request, env: Env): Promise<boolean> {
  const given = request.headers.get('x-owner-key');
  if (!given || !env.OWNER_KEY) return false;
  const digest = (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const [a, b] = await Promise.all([digest(given), digest(env.OWNER_KEY)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export default {
  async fetch(request, env): Promise<Response> {
    const headers = headersFor(request, env);
    const json = (body: unknown, status = 200): Response => {
      headers.set('content-type', 'application/json; charset=utf-8');
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
    };
    const { pathname } = new URL(request.url);
    const desk = env.DESK.getByName('desk');
    if (pathname === '/mcp') return answerChat(request, env, desk);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const address = request.headers.get('cf-connecting-ip') ?? 'local';

    const earlier = EARLIER.exec(pathname);
    if (earlier) {
      const look = request.method === 'POST' ? await desk.askEarlier(earlier[1]!, address, await isOwner(request, env)) : await desk.earlier(earlier[1]!);
      if (!look) return json({ reason: 'not-found' }, 404);
      return json(look, look.state === 'waiting' ? 202 : look.state === 'failed' ? STATUS[look.reason] ?? 200 : 200);
    }

    if (request.method === 'POST' && pathname === '/reviews') {
      const text = await request.text();
      if (text.length > 4000) return json({ reason: 'bad-link' }, 413);
      let body: { url?: unknown; again?: unknown };
      try {
        body = JSON.parse(text) as typeof body;
      } catch {
        return json({ reason: 'bad-link' }, 400);
      }
      if (typeof body.url !== 'string') return json({ reason: 'bad-link' }, 400);
      const ticket = await desk.take(body.url, address, await isOwner(request, env), body.again === true);
      return ticket.ok ? json(ticket, ticket.state === 'done' ? 200 : 202) : json(ticket, STATUS[ticket.reason] ?? 400);
    }

    if (request.method !== 'GET') return json({ reason: 'server' }, 405);

    if (pathname.startsWith('/tables/')) {
      const code = pathname.slice(8);
      if (request.headers.get('upgrade') !== 'websocket' || !TABLE_CODE.test(code)) return json({ reason: 'not-found' }, 404);
      // A page somewhere else must not be able to use this table.
      if (!isOurs(request, env)) return json({ reason: 'server' }, 403);
      if (!(await desk.seat(address))) return json({ reason: 'visitor-limit' }, 429);
      return env.TABLE.getByName(code).fetch(request);
    }

    if (pathname === '/') return json({ name: 'Site', ...(await desk.status()) });
    if (pathname === '/usage') return (await isOwner(request, env)) ? json(await desk.usage()) : json({ reason: 'server' }, 403);

    const picture = PICTURE.exec(pathname);
    if (picture) {
      const file = await desk.picture(picture[1]!, picture[2]!);
      if (!file) return json({ reason: 'not-found' }, 404);
      headers.set('content-type', file.type);
      headers.set('cache-control', 'public, max-age=2592000, immutable');
      return new Response(file.bytes, { headers });
    }

    const live = LIVE.exec(pathname);
    if (live) {
      const stream = await desk.fetch(request);
      if (!stream.ok) return json({ reason: 'not-found' }, 404);
      for (const [name, value] of stream.headers) headers.set(name, value);
      return new Response(stream.body, { headers });
    }

    const visitors = VISITORS.exec(pathname);
    if (visitors) {
      const found = await desk.visitors(visitors[1]!);
      return found ? json(found) : json({ reason: 'not-found' }, 404);
    }

    const one = REVIEW.exec(pathname);
    if (one) {
      const report = await desk.report(one[1]!);
      if (report) return json(report);
      const row = await desk.find(one[1]!);
      return row ? json(row, 202) : json({ reason: 'not-found' }, 404);
    }
    return json({ reason: 'not-found' }, 404);
  },
} satisfies ExportedHandler<Env>;
