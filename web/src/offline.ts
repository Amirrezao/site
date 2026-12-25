/**
 * For people who put the site on their phone: the start page and everything they have opened also work
 * without a network. Nobody else gets this file. The build writes the names of the files in here.
 */
declare const __VERSION__: string;
declare const __FILES__: string[];

interface Extendable extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface Fetching extends Extendable {
  readonly request: Request;
  respondWith(answer: Promise<Response>): void;
}
const worker = self as unknown as {
  addEventListener(type: 'install' | 'activate', listener: (event: Extendable) => void): void;
  addEventListener(type: 'fetch', listener: (event: Fetching) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
};
const START = new URL('./', location.href).href;

worker.addEventListener('install', (event) => event.waitUntil(
  caches.open(__VERSION__).then((box) => box.addAll(__FILES__)).then(() => worker.skipWaiting())));

worker.addEventListener('activate', (event) => event.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((name) => name !== __VERSION__).map((name) => caches.delete(name)))).then(() => worker.clients.claim())));

/** The page itself always comes from the network when there is one, so nobody is stuck with an old version. */
async function fresh(request: Request): Promise<Response> {
  const key = request.url.split(/[?#]/)[0]!;
  try {
    const answer = await fetch(request);
    if (answer.ok) await (await caches.open(__VERSION__)).put(key, answer.clone());
    return answer;
  } catch {
    return (await caches.match(key)) ?? (await caches.match(START)) ?? Response.error();
  }
}

/** Everything else only changes together with the version. */
async function kept(request: Request): Promise<Response> {
  const old = await caches.match(request);
  if (old) return old;
  const answer = await fetch(request);
  if (answer.ok && answer.status === 200) await (await caches.open(__VERSION__)).put(request, answer.clone());
  return answer;
}

worker.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(START) || request.headers.has('range')) return;
  event.respondWith(request.mode === 'navigate' ? fresh(request) : kept(request));
});
