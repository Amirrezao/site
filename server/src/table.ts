import { DurableObject } from 'cloudflare:workers';
import { readWord, type TableNews } from '@site/engine/two';
import type { Env } from './index';
import { LIMITS } from './limits';

/** More than this many words in a second is not a person. */
const PACE = 40;

/**
 * A table for two. It passes on where the other one points, keeps nothing, and is cleared away
 * after half an hour. While nobody moves, it sleeps and costs nothing.
 */
export class Table extends DurableObject<Env> {
  private readonly pace = new WeakMap<WebSocket, { second: number; words: number }>();

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(): Promise<Response> {
    const others = this.seated();
    if (others.length >= 2) return new Response(null, { status: 409 });
    let over = await this.ctx.storage.get<number>('over');
    if (!over) {
      over = Date.now() + LIMITS.tableMs;
      await this.ctx.storage.put('over', over);
      await this.ctx.storage.setAlarm(over);
    }
    const [theirs, ours] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(ours);
    this.tell(ours, { t: 'seat', ms: over - Date.now(), both: others.length > 0 });
    for (const other of others) this.tell(other, { t: 'came' });
    return new Response(null, { status: 101, webSocket: theirs });
  }

  private seated(): WebSocket[] {
    return this.ctx.getWebSockets().filter((s) => s.readyState === WebSocket.OPEN);
  }

  private tell(socket: WebSocket, news: TableNews): void {
    try {
      socket.send(JSON.stringify(news));
    } catch {
      // Somebody left at the same moment.
    }
  }

  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const second = Math.floor(Date.now() / 1000);
    const mine = this.pace.get(socket);
    if (mine?.second === second) {
      if (++mine.words > PACE) return;
    } else this.pace.set(socket, { second, words: 1 });
    const word = typeof message === 'string' ? readWord(message) : null;
    if (!word) return;
    const text = JSON.stringify(word);
    for (const other of this.seated()) if (other !== socket) other.send(text);
  }

  override webSocketClose(socket: WebSocket): void {
    for (const other of this.seated()) if (other !== socket) this.tell(other, { t: 'left' });
  }

  override webSocketError(socket: WebSocket): void {
    this.webSocketClose(socket);
  }

  /** The half hour is over. */
  override async alarm(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      this.tell(socket, { t: 'over' });
      socket.close(1000, 'over');
    }
    await this.ctx.storage.deleteAll();
  }
}
