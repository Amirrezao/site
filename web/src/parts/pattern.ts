/**
 * The page as a sewing pattern. Every section is a piece with its measured size, a seam where it
 * joins the next one, and the things that lie on it. It is a drawing to print or to hang up.
 */
import type { Piece, Report, View } from '@site/engine/types';
import { h, s } from './dom';
import { count } from './format';
import { saveFile } from './sleeve';

const INK = '#1b2340';
const BLUE = '#2447f0';
const FONT = "Archivo, 'Arial Narrow', Arial, sans-serif";

/** Room around a piece for the seam, the way a tailor leaves it. */
const SEAM = 26;

interface Placed {
  piece: Piece;
  x: number;
  y: number;
}

/** Puts the pieces side by side the way they would be laid out on cloth, so that little of it is wasted. */
function layOut(pieces: Piece[], columns: number, gap: number): { placed: Placed[]; width: number; height: number; full: number } {
  const wide = Math.max(...pieces.map((p) => p.box.w)) + SEAM * 2 + gap;
  const tall = (p: Piece): number => p.box.h + SEAM * 2 + gap;
  const stacks: Piece[][] = Array.from({ length: columns }, () => []);
  const ends = stacks.map(() => 0);
  // The tall pieces find a place first, the small ones fill what is left. Inside a column the order of the page stays.
  for (const piece of [...pieces].sort((a, b) => b.box.h - a.box.h)) {
    const column = ends.indexOf(Math.min(...ends));
    stacks[column]!.push(piece);
    ends[column]! += tall(piece);
  }
  const placed = stacks
    .map((stack) => stack.sort((a, b) => a.box.y - b.box.y))
    .sort((a, b) => a[0]!.box.y - b[0]!.box.y)
    .flatMap((stack, column) => {
      let y = 0;
      return stack.map((piece) => {
        const at = { piece, x: column * wide, y };
        y += tall(piece);
        return at;
      });
    });
  const height = Math.max(...ends);
  return { placed, width: columns * wide - gap, height: height - gap, full: ends.reduce((sum, e) => sum + e, 0) / (height * columns) };
}

/** The line to cut along. The long sides swing a little, like a sleeve or the side of a shirt. */
function cut(w: number, tall: number, turn: number): string {
  const [W, H] = [w + SEAM * 2, tall + SEAM * 2];
  const swing = Math.min(14, H * 0.045);
  const dip = Math.min(9, H * 0.04);
  const r = 14;
  return turn % 2
    ? `M${r} 0Q${W / 2} ${dip} ${W - r} 0Q${W} 0 ${W} ${r}Q${W - swing} ${H / 2} ${W} ${H - r}Q${W} ${H} ${W - r} ${H}Q${W / 2} ${H + dip} ${r} ${H}Q0 ${H} 0 ${H - r}Q${swing} ${H / 2} 0 ${r}Q0 0 ${r} 0Z`
    : `M${r} 0Q${W / 2} ${-dip} ${W - r} 0Q${W} 0 ${W} ${r}Q${W + swing} ${H / 2} ${W} ${H - r}Q${W} ${H} ${W - r} ${H}Q${W / 2} ${H - dip} ${r} ${H}Q0 ${H} 0 ${H - r}Q${-swing} ${H / 2} 0 ${r}Q0 0 ${r} 0Z`;
}

const text = (x: number, y: number, words: string, size: number, more: Record<string, string | number> = {}): SVGElement =>
  s('text', { x, y, 'font-size': size, 'font-family': FONT, 'font-weight': 700, fill: INK, ...more }, words);

/** A small arrow at both ends, as on the grain line of a pattern. */
const arrow = (x1: number, y1: number, x2: number, y2: number): SVGElement =>
  s('path', { d: `M${x1} ${y1}L${x2} ${y2}`, stroke: INK, 'stroke-width': 2.4, fill: 'none', 'marker-start': 'url(#tip)', 'marker-end': 'url(#tip)' });

function drawPiece({ piece, x, y }: Placed, index: number): SVGElement {
  const { box, parts, name } = piece;
  const g = s('g', { transform: `translate(${x} ${y})` });
  g.append(s('path', { d: cut(box.w, box.h, index), fill: '#fff', stroke: INK, 'stroke-width': 4.5, 'stroke-linejoin': 'round' }));
  g.append(s('rect', { x: SEAM, y: SEAM, width: box.w, height: box.h, fill: 'none', stroke: BLUE, 'stroke-width': 3, 'stroke-dasharray': '13 9', 'stroke-linecap': 'round' }));
  for (const part of parts) {
    const [px, py] = [part.box.x - box.x + SEAM, part.box.y - box.y + SEAM];
    const { w, h: tall } = part.box;
    if (part.kind === 'picture') {
      g.append(s('rect', { x: px, y: py, width: w, height: tall, rx: 8, fill: 'none', stroke: INK, 'stroke-width': 2, opacity: 0.55 }));
      g.append(s('path', { d: `M${px} ${py}l${w} ${tall}M${px + w} ${py}l${-w} ${tall}`, stroke: INK, 'stroke-width': 1.2, opacity: 0.28 }));
    } else if (part.kind === 'words') {
      const lines = Math.max(1, Math.min(12, Math.round(tall / 25)));
      for (let i = 0; i < lines; i++) {
        const line = py + (tall / lines) * (i + 0.5);
        g.append(s('path', { d: `M${px + 2} ${line}h${Math.max(6, (i === lines - 1 && lines > 1 ? w * 0.62 : w) - 4)}`, stroke: INK, 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.17 }));
      }
    } else {
      g.append(s('rect', { x: px, y: py, width: w, height: tall, rx: Math.min(tall / 2, 16), fill: part.kind === 'button' ? '#ffd21f' : 'none', stroke: INK, 'stroke-width': 2.4 }));
    }
  }
  // Notches show which edges belong together.
  if (index) g.append(s('path', { d: `M${SEAM + box.w * 0.3} ${SEAM - 9}v18m9 -18v18`, stroke: INK, 'stroke-width': 3.4, 'stroke-linecap': 'round' }));
  g.append(s('path', { d: `M${SEAM + box.w * 0.3} ${SEAM + box.h - 9}v18m9 -18v18`, stroke: INK, 'stroke-width': 3.4, 'stroke-linecap': 'round' }));
  const label = `${index + 1}  ${name.split(/\s*[|·•]\s*/)[0]!.replace(/…$/, '').trim()}`;
  const size = `${box.w} × ${box.h}`;
  const roomy = box.h > 118;
  const words = roomy ? label : `${label}   ${size}`;
  // A long name is set smaller, so it stays on its piece.
  const letter = Math.min(roomy ? 25 : 19, (box.w - 70) / words.length / 0.6);
  const wide = Math.min(box.w - 16, Math.max(words.length * letter * 0.56, roomy ? size.length * 12 : 0) + 30);
  const top = SEAM + box.h / 2 - (roomy ? 34 : 17);
  g.append(s('rect', { x: SEAM + (box.w - wide) / 2, y: top, width: wide, height: roomy ? 68 : 34, rx: 10, fill: '#fff', opacity: 0.92 }));
  g.append(text(SEAM + box.w / 2, top + (roomy ? 28 : 24), words, letter, { 'text-anchor': 'middle' }));
  if (roomy) {
    g.append(text(SEAM + box.w / 2, top + 54, size, 21, { 'text-anchor': 'middle', fill: BLUE }));
    if (box.h > 230) g.append(arrow(SEAM + box.w - 22, SEAM + 40, SEAM + box.w - 22, SEAM + box.h - 40));
  }
  return g;
}

export function patternSheet(report: Report, view: View, name: string): SVGElement {
  const pieces = report.pattern![view];
  const [edge, head] = [70, 210];
  // As many columns as it takes to come close to a sheet of paper lying on its side, with little of it left empty.
  const shape = (n: number): number => {
    const { width, height, full } = layOut(pieces, n, 34);
    return Math.abs(Math.log((width + edge * 2) / (height + head + edge) / Math.SQRT2)) / 2 + (1 - full);
  };
  const columns = Array.from({ length: Math.min(8, pieces.length) }, (_, i) => i + 1).reduce((best, n) => (shape(n) < shape(best) ? n : best));
  const { placed, width, height } = layOut(pieces, columns, 34);
  const [W, H] = [width + edge * 2, height + head + edge];
  const svg = s('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `The pieces of ${name}, with their sizes in pixels` });
  svg.append(s('defs', {}, s('marker', { id: 'tip', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, s('path', { d: 'M1 1 9 5 1 9', fill: 'none', stroke: INK, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
    s('pattern', { id: 'paper', width: 56, height: 56, patternUnits: 'userSpaceOnUse' }, s('path', { d: 'M11 14h6M14 11v6M39 42h6M42 39v6', stroke: '#c9d7f0', 'stroke-width': 1.4, 'stroke-linecap': 'round' }))));
  svg.append(s('rect', { width: W, height: H, fill: '#f6f9ff' }), s('rect', { width: W, height: H, fill: 'url(#paper)' }));
  svg.append(text(edge, 100, name, Math.min(84, (W - edge * 2 - 260) / name.length / 0.4), { 'font-weight': 800, 'font-stretch': '72%' }));
  svg.append(text(edge, 146, `${view === 'phone' ? 'Phone' : 'Laptop'}, ${count(pieces.length, 'piece')}. Sizes in pixels. Cut along the solid line, sew along the blue one.`, 22, { 'font-weight': 500 }));
  // A ruler, so the drawing keeps its measure however large it is printed.
  const ruler = s('g', { transform: `translate(${W - edge - 200} 62)` }, s('rect', { width: 200, height: 40, fill: '#ffd21f', rx: 4 }));
  for (let i = 0; i <= 20; i++) ruler.append(s('path', { d: `M${i * 10} 40v${i % 10 === 0 ? -22 : i % 5 === 0 ? -15 : -9}`, stroke: INK, 'stroke-width': 1.6 }));
  ruler.append(text(100, 62, '200 px', 20, { 'text-anchor': 'middle' }));
  svg.append(ruler);
  const sheet = s('g', { transform: `translate(${edge} ${head})` });
  for (const p of placed) sheet.append(drawPiece(p, pieces.indexOf(p.piece)));
  svg.append(sheet);
  return svg;
}

/** The pattern in a room of its own, to look at, save or print. */
export function patternRoom(report: Report, name: string): void {
  let view: View = 'phone';
  const holder = h('div', { class: 'pattern-sheet', tabindex: 0 });
  const draw = (): void => holder.replaceChildren(patternSheet(report, view, name));
  const keep = h('button', { type: 'button', class: 'button' }, 'Save as SVG');
  keep.addEventListener('click', () => saveFile(`pattern-${report.host.replace(/[^\w.-]+/g, '-')}-${view}.svg`, new Blob([new XMLSerializer().serializeToString(holder.firstElementChild!)], { type: 'image/svg+xml' })));
  const print = h('button', { type: 'button', class: 'button quiet' }, 'Print it');
  print.addEventListener('click', () => {
    document.documentElement.classList.add('prints-pattern');
    addEventListener('afterprint', () => document.documentElement.classList.remove('prints-pattern'), { once: true });
    window.print();
  });
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Back to the report');
  const tab = (value: View, label: string): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'pattern', value, checked: value === view });
    input.addEventListener('change', () => {
      view = value;
      draw();
    });
    return h('label', {}, input, h('span', {}, label));
  };
  const dialog = h('dialog', { class: 'pattern-room', 'aria-labelledby': 'pattern-title' },
    h('div', { class: 'pattern-head' }, h('h2', { id: 'pattern-title', tabindex: -1 }, 'The pattern of this page'),
      h('fieldset', { class: 'switch' }, h('legend', { class: 'hidden' }, 'Screen'), tab('phone', 'Phone'), tab('desktop', 'Laptop')),
      h('div', { class: 'row' }, keep, print, close)), holder);
  draw();
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('h2')!.focus();
}
