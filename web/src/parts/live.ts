import type { EarlierView, FailReason, LiveEvent, Report } from '@site/engine/types';
import { server } from '../config';

const KEY = 'site-owner-key';

export const ownerKey = {
  get: (): string => {
    try {
      return localStorage.getItem(KEY) ?? '';
    } catch {
      return '';
    }
  },
  set: (value: string): void => {
    try {
      if (value) localStorage.setItem(KEY, value);
      else localStorage.removeItem(KEY);
    } catch {
      // Private windows may refuse. The key then has to be typed again next time.
    }
  },
};

/** What went wrong, and what to do about it. */
export const REASONS: Record<FailReason, string> = {
  'bad-link': 'That doesn’t look like a web address. Try something like yourshop.com.',
  'private-link': 'That page isn’t public, so the agent can’t open it.',
  'not-found': 'Nothing answered at that address. Check the spelling, or try the page in your browser first.',
  'bad-certificate': 'The security certificate of this website doesn’t work, so browsers show a warning instead of the page. Fix that first.',
  blocked: 'This website turns automatic visitors away, so the agent never got to see the page.',
  'not-a-page': 'That link leads to a file, not to a web page.',
  'too-slow': 'The page took more than 24 seconds to load, and the agent gave up. That is worth fixing first.',
  empty: 'The page opened, but there was almost nothing on it. It may be waiting for a sign-in.',
  'visitor-limit': 'You have used your two reviews for today. You can do two more tomorrow.',
  'day-limit': 'All of today’s free reviews are taken. New ones open at midnight UTC.',
  busy: 'The browser is busy right now. Try again in a minute.',
  server: 'Something broke on our side. Try again in a minute.',
};

export const reason = (code: unknown): string => REASONS[code as FailReason] ?? REASONS.server;

export interface Ticket {
  id: string;
  state: 'waiting' | 'running' | 'done' | 'failed';
  ahead: number;
  reviewedAt?: number;
}

export async function askForReview(url: string, again = false): Promise<Ticket> {
  const key = ownerKey.get();
  let answer: Response;
  try {
    answer = await fetch(`${server}/reviews`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key ? { 'x-owner-key': key } : {}) },
      body: JSON.stringify({ url, again }),
    });
  } catch {
    throw new Error('The review server can’t be reached. Check your connection and try again.');
  }
  const body = (await answer.json().catch(() => ({}))) as Ticket & { reason?: string };
  if (!answer.ok) throw new Error(reason(body.reason));
  return body;
}

export async function placesLeft(): Promise<number | null> {
  try {
    const answer = await fetch(`${server}/`, { signal: AbortSignal.timeout(6000) });
    return answer.ok ? ((await answer.json()) as { left: number }).left : null;
  } catch {
    return null;
  }
}

export async function getReport(id: string): Promise<Report | null> {
  const answer = await fetch(`${server}/reviews/${encodeURIComponent(id)}`);
  return answer.status === 200 ? ((await answer.json()) as Report) : null;
}

type Look = { state: 'waiting' | 'none' } | { state: 'failed'; reason: string } | { state: 'done'; view: EarlierView };

/** Asks for an old copy of the page from the archive and waits until it was measured. Null means that there is none. */
export async function askEarlier(id: string, onWait: (seconds: number) => void): Promise<EarlierView | null> {
  const key = ownerKey.get();
  const address = `${server}/reviews/${encodeURIComponent(id)}/earlier`;
  const start = Date.now();
  let answer = await fetch(address, { method: 'POST', headers: key ? { 'x-owner-key': key } : {} });
  for (;;) {
    const look = (await answer.json().catch(() => ({ state: 'failed', reason: 'server' }))) as Look;
    if (look.state === 'done') return look.view;
    if (look.state === 'none') return null;
    if (look.state === 'failed' || Date.now() - start > 6 * 60_000) throw new Error(look.state === 'failed' ? reason(look.reason) : reason('busy'));
    onWait(Math.round((Date.now() - start) / 1000));
    await new Promise((done) => setTimeout(done, 4000));
    answer = await fetch(address);
  }
}

/** Follows a running review. Returns a function that stops listening. */
export function follow(id: string, onEvent: (event: LiveEvent) => void): () => void {
  let source: EventSource | null = null;
  let seen = 0;
  let over = false;
  let failures = 0;
  const open = (): void => {
    // After a dropped connection the server repeats the story from the start: skip what was shown.
    let index = 0;
    source = new EventSource(`${server}/reviews/${encodeURIComponent(id)}/live`);
    source.onmessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as LiveEvent;
      failures = 0;
      if (event.type === 'queued') return onEvent(event);
      if (index++ < seen) return;
      seen = index;
      if (event.type === 'done' || event.type === 'failed') stop();
      onEvent(event);
    };
    source.onerror = () => {
      source?.close();
      if (over) return;
      if (++failures > 5) {
        stop();
        onEvent({ type: 'failed', reason: 'server' });
      } else setTimeout(open, 1200 * failures);
    };
  };
  const stop = (): void => {
    over = true;
    source?.close();
  };
  open();
  return stop;
}
