import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

const PLACES = [
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

/** Any Chrome on this computer. Set CHROME to use another one. */
export const CHROME = process.env.CHROME ?? PLACES.find((place) => existsSync(place)) ?? 'google-chrome';

/** Something the small server makes up on the spot instead of reading it from a file. */
export interface Made {
  type: string;
  body: string | Uint8Array;
  headers?: Record<string, string>;
}

/** A small web server for this computer only. `rootFor` picks the folder for a visit, `make` answers for addresses without one. */
export async function serve(
  rootFor: (host: string) => string | undefined,
  make: (host: string, path: string) => Made | undefined = () => undefined,
): Promise<{ port: number; close: () => void }> {
  const fileFor = (request: IncomingMessage): string | null => {
    const root = rootFor(request.headers.host?.split(':')[0] ?? '');
    const path = normalize(decodeURIComponent((request.url ?? '/').split('?')[0]!)).replace(/^(\.\.[/\\])+/, '');
    if (!root) return null;
    const file = join(root, /[/\\]$/.test(path) ? `${path}index.html` : path);
    return existsSync(file) && statSync(file).isFile() ? file : null;
  };
  const server = createServer((request, response) => {
    const made = make(request.headers.host?.split(':')[0] ?? '', (request.url ?? '/').split('?')[0]!);
    if (made) {
      response.writeHead(200, { 'content-type': made.type, 'content-length': Buffer.byteLength(made.body), ...made.headers });
      response.end(made.body);
      return;
    }
    const file = fileFor(request);
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    // Letters are only lent to other addresses that ask for them by name.
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'access-control-allow-origin': '*' });
    createReadStream(file).pipe(response);
  }).listen(0, '127.0.0.1');
  await new Promise((ready) => server.once('listening', ready));
  return { port: (server.address() as AddressInfo).port, close: () => server.close() };
}

/** Chrome settings that send every address ending in .example to the small server above. */
export const chromeArgs = (port: number): string[] => [
  '--no-sandbox', '--no-proxy-server', '--hide-scrollbars', '--disable-background-networking',
  `--host-resolver-rules=MAP *.example 127.0.0.1:${port}`,
];
