/**
 * Made-up companies whose scripts the made-up shops carry around, the way real shops do. They are
 * served by the same small server, under names of their own.
 */
import type { KnownCompanies } from '@site/engine';
import type { Made } from '../scripts/local';

/** Words that fill a file up to a size. A real one would be just as long and just as unread. */
function padding(kilobytes: number, seed: number): string {
  let [text, n] = ['', seed];
  while (text.length < kilobytes * 1000) {
    n = (n * 16807) % 2147483647;
    text += `"${n.toString(36)}":${n % 1000},`;
  }
  return `{${text.slice(0, -1)}}`;
}

const script = (kilobytes: number, seed: number, act = ''): Made => ({
  type: 'text/javascript',
  body: `(function(){var words=${padding(kilobytes, seed)};${act}window.__guests=(window.__guests||0)+Object.keys(words).length})();`,
});
const DOT: Made = { type: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), headers: { 'set-cookie': 'visitor=4711; Max-Age=31536000; Path=/' } };
const tell = (url: string): string => `new Image().src='${url}?page='+encodeURIComponent(location.href);`;

const FILES: Record<string, Record<string, Made>> = {
  'nosy-numbers.example': { '/count.js': script(84, 11, tell('http://nosy-numbers.example/hit.gif')), '/hit.gif': DOT },
  'hello-bubble.example': { '/bubble.js': script(236, 23, "var s=document.createElement('script');s.async=true;s.src='http://hello-bubble.example/phrases.js';document.head.append(s);"), '/phrases.js': script(118, 29) },
  'pixel-parrot.example': { '/parrot.js': script(67, 41, `${tell('http://pixel-parrot.example/seen.gif')}${tell('http://pixel-parrot.example/liked.gif')}`), '/seen.gif': DOT, '/liked.gif': DOT },
  'round-map.example': { '/map.js': script(268, 53) },
  'square-feed.example': { '/feed.js': script(312, 61, tell('http://square-feed.example/view.gif')), '/view.gif': DOT },
};

export const known: KnownCompanies = {
  'nosy-numbers.example': { name: 'Nosy Numbers', role: 'counting' },
  'hello-bubble.example': { name: 'Hello Bubble', role: 'chat' },
  'pixel-parrot.example': { name: 'Pixel Parrot', role: 'ads' },
  'round-map.example': { name: 'Round Map', role: 'map' },
  'square-feed.example': { name: 'Square Feed', role: 'social' },
};

export const outside = (host: string, path: string): Made | undefined => FILES[host]?.[path];
