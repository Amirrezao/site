import { DurableObject } from 'cloudflare:workers';
import puppeteer from '@cloudflare/puppeteer';
import {
  EDITION, gemma, linkKey, lookBack, readLink, review, ReviewError,
  type BrowserLike, type EarlierView, type FailReason, type LiveEvent, type Report, type VisitorsView,
} from '@site/engine';
import { ARCHIVE_FILES, findCopy } from './archive';
import { homeOf } from './home';
import { realVisitors } from './google';
import type { Env } from './index';
import { LIMITS, MODEL, NEURONS } from './limits';

type State = 'waiting' | 'running' | 'done' | 'failed';

interface Row {
  id: string;
  key: string;
  url: string;
  state: State;
  reason: FailReason | null;
  visitor: string;
  owner: number;
  tries: number;
  created: number;
  finished: number | null;
  [column: string]: SqlStorageValue;
}

export type Ticket =
  | { ok: true; id: string; state: State; ahead: number; reviewedAt?: number }
  | { ok: false; reason: FailReason };

/** What became of the look at an old copy: still in the queue, nothing in the archive, or the copy itself. */
export type Earlier = { state: 'waiting' } | { state: 'none' } | { state: 'failed'; reason: FailReason } | { state: 'done'; view: EarlierView };

const today = (): string => new Date().toISOString().slice(0, 10);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const hex = (bytes: ArrayBuffer): string => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * The desk takes links, queues them, runs one review at a time and keeps the reports.
 * There is only one, so every limit is counted in a single place.
 */
export class Desk extends DurableObject<Env> {
  private readonly rooms = new Map<string, { past: LiveEvent[]; listeners: Set<(event: LiveEvent) => void> }>();
  private lastLaunch = 0;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    const sql = state.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY, key TEXT NOT NULL, url TEXT NOT NULL, state TEXT NOT NULL, reason TEXT,
      visitor TEXT NOT NULL, owner INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL, finished INTEGER, report TEXT)`);
    sql.exec('CREATE INDEX IF NOT EXISTS by_key ON reviews (key, state, finished)');
    sql.exec('CREATE TABLE IF NOT EXISTS pictures (id TEXT, name TEXT, type TEXT, bytes BLOB, PRIMARY KEY (id, name))');
    sql.exec('CREATE TABLE IF NOT EXISTS visits (day TEXT, visitor TEXT, used INTEGER, PRIMARY KEY (day, visitor))');
    sql.exec(`CREATE TABLE IF NOT EXISTS days (
      day TEXT PRIMARY KEY, salt TEXT NOT NULL, visitors INTEGER NOT NULL DEFAULT 0, owner INTEGER NOT NULL DEFAULT 0,
      browser_ms INTEGER NOT NULL DEFAULT 0, neurons REAL NOT NULL DEFAULT 0)`);
    sql.exec('CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, found TEXT NOT NULL)');
    sql.exec(`CREATE TABLE IF NOT EXISTS looks (
      id TEXT PRIMARY KEY, state TEXT NOT NULL, reason TEXT, visitor TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL)`);
    sql.exec('CREATE TABLE IF NOT EXISTS seats (day TEXT, visitor TEXT, used INTEGER, PRIMARY KEY (day, visitor))');
    // Work that was cut off by a restart goes back into the queue.
    sql.exec("UPDATE reviews SET state = 'waiting' WHERE state = 'running'");
    sql.exec("UPDATE looks SET state = 'waiting' WHERE state = 'running'");
  }

  private day(): { day: string; salt: string; visitors: number; owner: number; browser_ms: number; neurons: number } {
    const day = today();
    const sql = this.ctx.storage.sql;
    sql.exec('INSERT OR IGNORE INTO days (day, salt) VALUES (?, ?)', day, crypto.randomUUID());
    return sql.exec('SELECT * FROM days WHERE day = ?', day).one() as ReturnType<Desk['day']>;
  }

  /** A visitor is counted by a hash that changes every day. The address itself is never stored. */
  private async nameless(address: string): Promise<string> {
    const { salt } = this.day();
    const near = address.includes(':') ? address.split(':').slice(0, 4).join(':') : address;
    return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt} ${near}`))).slice(0, 24);
  }

  /** Reviews still open to visitors today. */
  status(): { left: number; perVisitor: number } {
    const { visitors, browser_ms } = this.day();
    const left = browser_ms > LIMITS.browserMs ? 0 : Math.max(0, LIMITS.visitors - visitors);
    return { left, perVisitor: LIMITS.perVisitor };
  }

  async take(link: string, address: string, owner: boolean, again: boolean, most: number = LIMITS.perVisitor): Promise<Ticket> {
    let url: URL;
    try {
      url = readLink(link);
    } catch (error) {
      return { ok: false, reason: error instanceof ReviewError ? error.reason : 'bad-link' };
    }
    const sql = this.ctx.storage.sql;
    const key = linkKey(url);
    const now = Date.now();

    const open = sql.exec<Row>("SELECT * FROM reviews WHERE key = ? AND state IN ('waiting', 'running')", key).toArray()[0];
    if (open) return { ok: true, id: open.id, state: open.state, ahead: this.ahead(open) };

    const known = sql
      .exec<Row>("SELECT * FROM reviews WHERE key = ? AND state = 'done' AND json_extract(report, '$.version') = ? ORDER BY finished DESC LIMIT 1", key, EDITION)
      .toArray()[0];
    if (known?.finished) {
      const age = now - known.finished;
      if (age < (again ? LIMITS.againMs : LIMITS.freshMs)) {
        return { ok: true, id: known.id, state: 'done', ahead: 0, reviewedAt: known.finished };
      }
    }

    const visitor = await this.nameless(address);
    const refused = this.charge(visitor, owner, most);
    if (refused) return { ok: false, reason: refused };

    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    sql.exec(
      "INSERT INTO reviews (id, key, url, state, visitor, owner, created) VALUES (?, ?, ?, 'waiting', ?, ?, ?)",
      id, key, url.href, visitor, owner ? 1 : 0, now,
    );
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(now + 10);
    const row = sql.exec<Row>('SELECT * FROM reviews WHERE id = ?', id).one();
    return { ok: true, id, state: 'waiting', ahead: this.ahead(row) };
  }

  /** Counts one more visit of the browser, or says why there is none left. */
  private charge(visitor: string, owner: boolean, most: number = LIMITS.perVisitor): FailReason | null {
    const sql = this.ctx.storage.sql;
    const day = this.day();
    if (day.browser_ms > LIMITS.browserMs) return 'day-limit';
    if (owner) {
      if (day.owner >= LIMITS.owner) return 'day-limit';
      sql.exec('UPDATE days SET owner = owner + 1 WHERE day = ?', day.day);
      return null;
    }
    const used = sql.exec<{ used: number }>('SELECT used FROM visits WHERE day = ? AND visitor = ?', day.day, visitor).toArray()[0]?.used ?? 0;
    if (used >= most) return 'visitor-limit';
    if (day.visitors >= LIMITS.visitors) return 'day-limit';
    sql.exec('INSERT INTO visits VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET used = used + 1', day.day, visitor);
    sql.exec('UPDATE days SET visitors = visitors + 1 WHERE day = ?', day.day);
    return null;
  }

  /** What did not work out is given back. */
  private refund({ created, owner, visitor }: { created: number; owner: number; visitor: string }): void {
    const sql = this.ctx.storage.sql;
    const day = new Date(created).toISOString().slice(0, 10);
    if (owner) sql.exec('UPDATE days SET owner = MAX(0, owner - 1) WHERE day = ?', day);
    else {
      sql.exec('UPDATE days SET visitors = MAX(0, visitors - 1) WHERE day = ?', day);
      sql.exec('UPDATE visits SET used = MAX(0, used - 1) WHERE day = ? AND visitor = ?', day, visitor);
    }
  }

  private ahead(row: Row): number {
    if (row.state !== 'waiting') return 0;
    return this.ctx.storage.sql
      .exec<{ n: number }>(
        "SELECT COUNT(*) AS n FROM reviews WHERE state = 'running' OR (state = 'waiting' AND (owner > ?1 OR (owner = ?1 AND created < ?2)))",
        row.owner, row.created,
      )
      .one().n;
  }

  find(id: string): { state: State; reason: FailReason | null; ahead: number } | null {
    const row = this.ctx.storage.sql.exec<Row>('SELECT * FROM reviews WHERE id = ?', id).toArray()[0];
    return row ? { state: row.state, reason: row.reason, ahead: this.ahead(row) } : null;
  }

  report(id: string): string | null {
    const row = this.ctx.storage.sql.exec<{ report: string | null }>('SELECT report FROM reviews WHERE id = ?', id).toArray()[0];
    return row?.report ?? null;
  }

  picture(id: string, name: string): { type: string; bytes: ArrayBuffer } | null {
    return this.ctx.storage.sql
      .exec<{ type: string; bytes: ArrayBuffer }>('SELECT type, bytes FROM pictures WHERE id = ? AND name = ?', id, name)
      .toArray()[0] ?? null;
  }

  /** Streams what the agent is doing, from the first step, as server-sent events. */
  override fetch(request: Request): Response {
    const id = new URL(request.url).pathname.split('/')[2] ?? '';
    const row = this.find(id);
    if (!row) return new Response(null, { status: 404 });
    const encoder = new TextEncoder();
    let listener: ((event: LiveEvent) => void) | null = null;
    let pulse: ReturnType<typeof setInterval> | undefined;
    const leave = (): void => {
      clearInterval(pulse);
      if (listener) this.rooms.get(id)?.listeners.delete(listener);
    };
    const body = new ReadableStream<Uint8Array>({
      start: (stream) => {
        const send = (event: LiveEvent): void => {
          try {
            stream.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            if (event.type === 'done' || event.type === 'failed') {
              leave();
              stream.close();
            }
          } catch {
            leave();
          }
        };
        if (row.state === 'done') return send({ type: 'done', id });
        if (row.state === 'failed') return send({ type: 'failed', reason: row.reason ?? 'server' });
        if (row.state === 'waiting') send({ type: 'queued', ahead: row.ahead });
        const room = this.room(id);
        for (const event of room.past) send(event);
        listener = send;
        room.listeners.add(send);
        pulse = setInterval(() => {
          try {
            stream.enqueue(encoder.encode(': still here\n\n'));
          } catch {
            leave();
          }
        }, 12_000);
      },
      cancel: leave,
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  }

  private room(id: string) {
    let room = this.rooms.get(id);
    if (!room) {
      room = { past: [], listeners: new Set() };
      this.rooms.set(id, room);
    }
    return room;
  }

  private tell(id: string, event: LiveEvent): void {
    const room = this.room(id);
    room.past.push(event);
    for (const listener of [...room.listeners]) listener(event);
  }

  /** One review per alarm. The next one starts when this one has finished. */
  override async alarm(): Promise<void> {
    const sql = this.ctx.storage.sql;
    this.sweep();
    const next = (): Row | undefined =>
      sql.exec<Row>("SELECT * FROM reviews WHERE state = 'waiting' ORDER BY owner DESC, created LIMIT 1").toArray()[0];
    const row = next();
    // Old copies are nice to have, so they wait until nobody is in the queue for a review.
    if (!row) return this.lookAtOldCopy();
    for (const waiting of sql.exec<Row>("SELECT * FROM reviews WHERE state = 'waiting'").toArray()) {
      if (waiting.id !== row.id) this.tell(waiting.id, { type: 'queued', ahead: this.ahead(waiting) });
    }
    await this.run(row);
    if (next() || this.nextLook()) await this.ctx.storage.setAlarm(Date.now() + 200);
  }

  private async run(row: Row): Promise<void> {
    const sql = this.ctx.storage.sql;
    if (row.tries >= 2) return this.fail(row, 'server');
    sql.exec("UPDATE reviews SET state = 'running', tries = tries + 1 WHERE id = ?", row.id);
    const open = new Set<BrowserLike>();
    // A page that was here before comes back for a second fitting.
    const last = sql.exec<{ report: string }>("SELECT report FROM reviews WHERE key = ? AND state = 'done' AND id <> ? ORDER BY finished DESC LIMIT 1", row.key, row.id).toArray()[0];
    try {
      const report = await this.within(LIMITS.reviewMs, review(row.url, {
        launch: () => this.launch(open),
        save: this.shelf(row.id),
        emit: (event) => this.tell(row.id, event),
        critic: this.env.AI ? gemma((input) => this.askModel(input)) : null,
        letters: `${homeOf(this.env)}fonts/`,
      }, { id: row.id, oldPhone: row.owner === 1, ...(last ? { previous: JSON.parse(last.report) as Report } : {}) }));
      this.finish(row, report);
    } catch (error) {
      const reason = error instanceof ReviewError ? error.reason : 'server';
      if (reason === 'server') console.error('review failed', row.url, error);
      this.fail(row, reason);
    } finally {
      for (const browser of open) await browser.close().catch(() => undefined);
    }
  }

  private shelf(id: string) {
    return (name: string, type: string, bytes: Uint8Array): Promise<string> => {
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO pictures VALUES (?, ?, ?, ?)', id, name, type, bytes.slice().buffer);
      return Promise.resolve(`reviews/${id}/${name}`);
    };
  }

  // ---- the same address in another year ----

  /** Puts a look at an old copy into the queue. It keeps the browser busy, so it counts like a review. */
  async askEarlier(id: string, address: string, owner: boolean): Promise<Earlier | null> {
    if (!this.report(id)) return null;
    const known = this.earlier(id);
    if (known && known.state !== 'failed') return known;
    const visitor = await this.nameless(address);
    const refused = this.charge(visitor, owner);
    if (refused) return { state: 'failed', reason: refused };
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO looks VALUES (?, 'waiting', NULL, ?, ?, ?)", id, visitor, owner ? 1 : 0, Date.now());
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + 10);
    return { state: 'waiting' };
  }

  earlier(id: string): Earlier | null {
    const look = this.ctx.storage.sql.exec<{ state: string; reason: FailReason | null }>('SELECT state, reason FROM looks WHERE id = ?', id).toArray()[0];
    const text = look && this.report(id);
    if (!text) return null;
    if (look.state === 'failed') return { state: 'failed', reason: look.reason ?? 'server' };
    if (look.state === 'none') return { state: 'none' };
    const view = (JSON.parse(text) as Report).earlier;
    return look.state === 'done' && view ? { state: 'done', view } : { state: 'waiting' };
  }

  private nextLook(): { id: string; created: number; owner: number; visitor: string } | undefined {
    return this.ctx.storage.sql
      .exec<{ id: string; created: number; owner: number; visitor: string }>("SELECT * FROM looks WHERE state = 'waiting' ORDER BY owner DESC, created LIMIT 1")
      .toArray()[0];
  }

  private async lookAtOldCopy(): Promise<void> {
    const sql = this.ctx.storage.sql;
    const look = this.nextLook();
    if (!look) return;
    const settle = (state: string, reason: FailReason | null = null): void => {
      sql.exec('UPDATE looks SET state = ?, reason = ? WHERE id = ?', state, reason, look.id);
      if (state !== 'done') this.refund(look);
    };
    const open = new Set<BrowserLike>();
    try {
      sql.exec("UPDATE looks SET state = 'running' WHERE id = ?", look.id);
      const report = JSON.parse(this.report(look.id) ?? 'null') as Report | null;
      const copy = report && (await findCopy(report.url));
      if (!copy) settle('none');
      else {
        report.earlier = await this.within(LIMITS.earlierMs, lookBack(copy.open, { launch: () => this.launch(open), save: this.shelf(look.id), critic: null }, { date: copy.date, source: copy.source, foreign: ARCHIVE_FILES, patience: 40_000 }));
        sql.exec('UPDATE reviews SET report = ? WHERE id = ?', JSON.stringify(report), look.id);
        settle('done');
      }
    } catch (error) {
      const reason = error instanceof ReviewError ? error.reason : 'server';
      if (reason === 'server') console.error('old copy failed', look.id, error);
      settle('failed', reason);
    } finally {
      for (const browser of open) await browser.close().catch(() => undefined);
    }
    const waiting = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM reviews WHERE state = 'waiting'").one().n;
    if (waiting || this.nextLook()) await this.ctx.storage.setAlarm(Date.now() + 200);
  }

  // ---- what real visitors get ----

  private readonly asking = new Map<string, Promise<VisitorsView>>();

  /** Asked once for every report. The numbers of four weeks don't change in an hour. */
  async visitors(id: string): Promise<VisitorsView | null> {
    const text = this.report(id);
    if (!text) return null;
    if (!this.env.GOOGLE_KEY) return { state: 'off' };
    const sql = this.ctx.storage.sql;
    const known = sql.exec<{ found: string }>('SELECT found FROM visitors WHERE id = ?', id).toArray()[0];
    if (known) return JSON.parse(known.found) as VisitorsView;
    let work = this.asking.get(id);
    if (!work) {
      work = realVisitors((JSON.parse(text) as Report).url, this.env.GOOGLE_KEY)
        .then((found) => {
          sql.exec('INSERT OR REPLACE INTO visitors VALUES (?, ?)', id, JSON.stringify(found));
          return found;
        })
        .finally(() => this.asking.delete(id));
      this.asking.set(id, work);
    }
    return work.catch((error: unknown) => {
      console.error('no numbers from Google', String(error));
      return { state: 'off' } as const;
    });
  }

  /** One more table for two, or none when somebody has had enough of them today. */
  async seat(address: string): Promise<boolean> {
    const sql = this.ctx.storage.sql;
    const visitor = await this.nameless(address);
    const day = today();
    const used = sql.exec<{ used: number }>('SELECT used FROM seats WHERE day = ? AND visitor = ?', day, visitor).toArray()[0]?.used ?? 0;
    if (used >= LIMITS.tables) return false;
    sql.exec('INSERT INTO seats VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET used = used + 1', day, visitor);
    return true;
  }

  private finish(row: Row, report: Report): void {
    this.ctx.storage.sql.exec(
      "UPDATE reviews SET state = 'done', finished = ?, report = ? WHERE id = ?",
      Date.now(), JSON.stringify(report), row.id,
    );
    this.tell(row.id, { type: 'done', id: row.id });
    this.rooms.delete(row.id);
  }

  /** A review that did not work out is given back to the visitor. */
  private fail(row: Row, reason: FailReason): void {
    const sql = this.ctx.storage.sql;
    sql.exec("UPDATE reviews SET state = 'failed', reason = ?, finished = ? WHERE id = ?", reason, Date.now(), row.id);
    sql.exec('DELETE FROM pictures WHERE id = ?', row.id);
    this.refund(row);
    this.tell(row.id, { type: 'failed', reason });
    this.rooms.delete(row.id);
  }

  /** Opens a browser at the pace the free plan allows, and keeps count of the time it is open. */
  private async launch(open: Set<BrowserLike>): Promise<BrowserLike> {
    for (let attempt = 1; ; attempt++) {
      const wait = this.lastLaunch + LIMITS.launchGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastLaunch = Date.now();
      try {
        const browser = (await puppeteer.launch(this.env.BROWSER as never)) as unknown as BrowserLike;
        const started = Date.now();
        const counted: BrowserLike = {
          newPage: () => browser.newPage(),
          close: async () => {
            if (!open.delete(counted)) return;
            await browser.close();
            this.ctx.storage.sql.exec('UPDATE days SET browser_ms = browser_ms + ? WHERE day = ?', Date.now() - started, this.day().day);
          },
        };
        open.add(counted);
        return counted;
      } catch (error) {
        const message = String((error as Error).message ?? error);
        if (/time limit exceeded/i.test(message)) {
          this.ctx.storage.sql.exec('UPDATE days SET browser_ms = ? WHERE day = ?', LIMITS.browserMs + 1, this.day().day);
          throw new ReviewError('day-limit', message);
        }
        if (attempt >= 3) throw new ReviewError('busy', message);
        await sleep(3000);
      }
    }
  }

  private async askModel(input: Record<string, unknown>): Promise<unknown> {
    const run = this.env.AI!.run.bind(this.env.AI) as (model: string, input: unknown) => Promise<unknown>;
    let answer: unknown;
    try {
      answer = await this.within(LIMITS.answerMs, run(MODEL, input));
    } catch (error) {
      // 3040 means the model was busy for a moment. Anything else will not get better by asking again.
      if (!/3040|capacity/i.test(String(error))) throw error;
      await sleep(2500);
      answer = await this.within(LIMITS.answerMs, run(MODEL, input));
    }
    const usage = (answer as { usage?: { prompt_tokens?: number; completion_tokens?: number } } | null)?.usage;
    const neurons = ((usage?.prompt_tokens ?? 0) * NEURONS.input + (usage?.completion_tokens ?? 0) * NEURONS.output) / 1_000_000;
    this.ctx.storage.sql.exec('UPDATE days SET neurons = neurons + ? WHERE day = ?', neurons, this.day().day);
    return answer;
  }

  private async within<T>(ms: number, work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ReviewError('too-slow')), ms);
    });
    try {
      return await Promise.race([work, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Old reports, old counts and forgotten rooms are cleared before each review. */
  private sweep(): void {
    const sql = this.ctx.storage.sql;
    const old = Date.now() - LIMITS.keepMs;
    sql.exec('DELETE FROM pictures WHERE id IN (SELECT id FROM reviews WHERE created < ?)', old);
    for (const table of ['visitors', 'looks']) sql.exec(`DELETE FROM ${table} WHERE id IN (SELECT id FROM reviews WHERE created < ?)`, old);
    sql.exec('DELETE FROM reviews WHERE created < ?', old);
    const lastWeek = new Date(Date.now() - 7 * 24 * 3_600_000).toISOString().slice(0, 10);
    for (const table of ['visits', 'seats']) sql.exec(`DELETE FROM ${table} WHERE day < ?`, today());
    sql.exec('DELETE FROM days WHERE day < ?', lastWeek);
  }

  /** Numbers for the owner: how much of today's free allowance is gone. */
  usage(): Record<string, number> {
    const { visitors, owner, browser_ms, neurons } = this.day();
    return { visitors, owner, browserMinutes: Math.round(browser_ms / 6000) / 10, neurons: Math.round(neurons) };
  }
}
