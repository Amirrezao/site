import type { LiveEvent } from './types';
import type { Critic } from './agent/critic';

/**
 * The small part of Puppeteer the engine uses. Both `puppeteer-core` (on a laptop)
 * and `@cloudflare/puppeteer` (on the server) fit it, so the engine imports neither.
 */
export interface PageLike {
  goto(url: string, options: { waitUntil: 'load'; timeout: number }): Promise<ResponseLike | null>;
  url(): string;
  evaluate(code: string): Promise<unknown>;
  evaluateOnNewDocument(code: string): Promise<unknown>;
  screenshot(options: ShotOptions): Promise<Uint8Array>;
  setViewport(view: Viewport): Promise<void>;
  setUserAgent(agent: string): Promise<void>;
  setBypassCSP(on: boolean): Promise<void>;
  setRequestInterception(on: boolean): Promise<void>;
  emulateMediaFeatures(features: { name: string; value: string }[]): Promise<void>;
  emulateNetworkConditions(net: { download: number; upload: number; latency: number } | null): Promise<void>;
  waitForNetworkIdle(options: { idleTime: number; timeout: number }): Promise<void>;
  createCDPSession(): Promise<CdpLike>;
  on(event: 'request', handler: (request: RequestLike) => void): unknown;
}

export interface ShotOptions {
  type: 'webp' | 'jpeg' | 'png';
  quality?: number;
  captureBeyondViewport: boolean;
  clip: { x: number; y: number; width: number; height: number; scale?: number };
}

export interface Viewport {
  width: number;
  height: number;
  deviceScaleFactor: number;
  isMobile: boolean;
  hasTouch: boolean;
}

export interface ResponseLike {
  status(): number;
  headers(): Record<string, string>;
}

export interface RequestLike {
  url(): string;
  resourceType(): string;
  continue(): Promise<void>;
  respond(answer: { status: number; contentType: string; body: Uint8Array | string; headers?: Record<string, string> }): Promise<void>;
}

export interface CdpLike {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
  on(event: string, handler: (payload: never) => void): unknown;
}

export interface BrowserLike {
  newPage(): Promise<PageLike>;
  close(): Promise<void>;
}

/** Everything the engine needs from the place it runs in. */
export interface Host {
  launch(): Promise<BrowserLike>;
  /** Keeps a picture and returns the address the web app can load it from. */
  save(name: string, type: string, bytes: Uint8Array): Promise<string>;
  emit?(event: LiveEvent): void;
  critic?: Critic | null;
  /** Address of the folder with the typefaces for the outfits, with a slash at the end. Without it nothing is tried on. */
  letters?: string;
  now?(): number;
}

/** A problem with the page itself, worth telling the visitor about in plain words. */
export class ReviewError extends Error {
  constructor(readonly reason: Extract<LiveEvent, { type: 'failed' }>['reason'], detail = '') {
    super(detail || reason);
    this.name = 'ReviewError';
  }
}
