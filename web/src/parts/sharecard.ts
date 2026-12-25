/** A picture of the report for a feed or a chat: one honest line, the page with a seam down the middle, and the two scores. */
import type { Finding, Report } from '@site/engine/types';
import { asset, site } from '../config';
import { h, say } from './dom';
import { numberWord, show } from './format';

const W = 1080;
const H = 1350;
const INK = '#1b2340';
const RED = '#dc2430';
const BLUE = '#2447f0';
/** Where the page lies. The cloth is a picture of 470 by 710, and its edge is 55 wide. */
const PAGE = { x: 220, y: 392, w: 640, k: 640 / 360 };

/** What a friend would say about it. Every line belongs to something that was measured. */
const LINES: Record<string, (was: number) => string> = {
  'contrast-photo': () => 'The headline was hiding in the photo.',
  contrast: () => 'The text was trying to leave quietly.',
  'heavy-pictures': () => 'Most of this page was luggage.',
  'slow-main': () => 'This page liked to make an entrance.',
  'phone-far': () => 'The phone number was a day trip away.',
  'phone-plain': () => 'A phone number to look at, not to touch.',
  sideways: () => 'This page did a little dance on every phone.',
  'tap-small': () => 'The buttons were made for very small fingers.',
  'tap-tiny': () => 'The links were made for very small fingers.',
  'text-tiny': () => 'Bring a magnifying glass, it said.',
  jumps: () => 'This page couldn’t sit still.',
  'no-viewport': () => 'This page had never heard of phones.',
  'text-grows': () => 'One size larger, and it fell apart.',
  stretch: () => 'One long word, and it tore.',
  'many-fonts': (was) => `${numberWord(was)} typefaces walk into a page.`,
  'input-zoom': () => 'Fill in the form, and the screen jumped at you.',
};
/** The ones that make people smile come first, and speed says more than weight. */
const ORDER = Object.keys(LINES);

export interface Line {
  text: string;
  label: string;
  before: string;
  after: string;
}

export function linesFor(report: Report): Line[] {
  const found = report.findings
    .filter((f): f is Finding & { measure: { after: number } } => f.by === 'check' && f.state !== 'advice' && f.measure?.after !== undefined && f.rule in LINES)
    .sort((a, b) => b.weight - a.weight || ORDER.indexOf(a.rule) - ORDER.indexOf(b.rule));
  return found.slice(0, 5).map((f) => ({
    text: LINES[f.rule]!(f.measure.before), label: f.measure.label, before: show(f.measure.before, f.measure.unit), after: show(f.measure.after, f.measure.unit),
  }));
}

async function load(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  await image.decode();
  return image;
}

/** Breaks a line where it fits, and makes the letters smaller until three rows are enough. */
function rowsOf(pen: OffscreenCanvasRenderingContext2D, text: string, width: number): { rows: string[]; size: number } {
  for (let size = 124; ; size -= 4) {
    pen.font = `condensed 800 ${size}px Archivo`;
    const rows: string[] = [''];
    for (const word of text.split(' ')) {
      const longer = `${rows.at(-1)} ${word}`.trim();
      if (pen.measureText(longer).width > width && rows.at(-1)) rows.push(word);
      else rows[rows.length - 1] = longer;
    }
    if ((rows.length <= 2 && rows.every((r) => pen.measureText(r).width <= width)) || size <= 72) return { rows, size };
  }
}

export async function drawCard(report: Report, line: Line | null, name: string): Promise<File> {
  const [before, after, cloth, stitch, pinRed, shade] = await Promise.all([
    load(asset(report.shots.phone.before.src)), load(asset(report.shots.phone.after.src)), ...['cloth', 'blue', 'pin', 'pin-shade'].map((n) => load(`./table/${n}.webp`)),
  ]) as [HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement];
  await Promise.all(['condensed 800 60px Archivo', '400 30px Atkinson', '700 30px Atkinson'].map((f) => document.fonts.load(f)));
  const canvas = new OffscreenCanvas(W, H);
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#ffd21f';
  pen.fillRect(0, 0, W, H);
  const light = pen.createRadialGradient(150, 60, 40, 150, 60, 1500);
  light.addColorStop(0, 'rgb(255 241 160 / 0.85)');
  light.addColorStop(1, 'rgb(232 170 0 / 0.38)');
  pen.fillStyle = light;
  pen.fillRect(0, 0, W, H);

  pen.fillStyle = INK;
  const { rows, size } = rowsOf(pen, line?.text ?? (report.score.before > 90 ? 'It fits.' : 'Before and after.'), W - 128);
  // Two rows stand on the same line as one, right above the cloth.
  rows.forEach((row, i) => pen.fillText(row, 62, 318 - (rows.length - 1 - i) * size * 0.93));
  if (name) {
    pen.font = '700 32px Atkinson';
    pen.fillText(name, 66, 74);
  }

  const { x, y, w, k } = PAGE;
  const tall = H - y + 20;
  const middle = x + w / 2;
  pen.drawImage(cloth, x - 55 * k, y - 55 * k, 470 * k, 710 * k);
  pen.globalCompositeOperation = 'multiply';
  for (const [picture, from, to] of [[before, 0, 0.5], [after, 0.5, 1]] as const) {
    const share = picture.naturalWidth / w;
    pen.drawImage(picture, picture.naturalWidth * from, 0, picture.naturalWidth * (to - from), tall * share, x + w * from, y, w * (to - from), tall);
  }
  pen.globalCompositeOperation = 'source-over';
  const hollow = pen.createLinearGradient(middle - 26, 0, middle + 26, 0);
  hollow.addColorStop(0, 'rgb(40 30 10 / 0)');
  hollow.addColorStop(0.5, 'rgb(40 30 10 / 0.32)');
  hollow.addColorStop(1, 'rgb(40 30 10 / 0)');
  pen.fillStyle = hollow;
  pen.fillRect(middle - 26, y - 20, 52, tall + 40);
  for (let at = y - 8; at < H; at += 46) {
    pen.save();
    pen.translate(middle, at + 16);
    pen.rotate(Math.PI / 2 + Math.sin(at) * 0.06);
    pen.drawImage(stitch, -31, -16, 62, 33);
    pen.restore();
  }

  // The scores, each one held by a pin.
  const score = (value: number, words: string, colour: string, at: number): void => {
    pen.textAlign = 'center';
    pen.fillStyle = colour;
    pen.font = `extra-condensed 800 ${report.score.after > 99 ? 148 : 172}px Archivo`;
    pen.fillText(String(value), at, 720);
    pen.fillStyle = INK;
    pen.font = '700 27px Atkinson';
    pen.fillText(words, at, 764);
    pen.textAlign = 'left';
  };
  score(report.score.before, 'as found', RED, 98);
  score(report.score.after, 'repaired', BLUE, W - 96);

  // A strip of paper with the number the line is about.
  pen.save();
  pen.translate(W / 2, 1194);
  pen.rotate(-0.026);
  pen.font = 'condensed 800 84px Archivo';
  const pairWidth = line ? pen.measureText(line.before).width + 128 + pen.measureText(line.after).width : 0;
  pen.font = '400 31px Atkinson';
  const home = site.address.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const wide = Math.max(pairWidth, pen.measureText(line?.label ?? '').width, pen.measureText(`Measured at ${home}`).width) + 96;
  const high = line ? 222 : 92;
  pen.shadowColor = 'rgb(60 40 0 / 0.42)';
  pen.shadowBlur = 34;
  pen.shadowOffsetX = 12;
  pen.shadowOffsetY = 18;
  pen.fillStyle = '#fff';
  pen.beginPath();
  pen.roundRect(-wide / 2, -high / 2, wide, high, 10);
  pen.fill();
  pen.shadowColor = 'transparent';
  pen.textAlign = 'center';
  pen.fillStyle = INK;
  if (line) {
    pen.fillText(line.label, 0, -60);
    pen.textAlign = 'left';
    pen.font = 'condensed 800 84px Archivo';
    let at = -pairWidth / 2;
    pen.fillStyle = RED;
    pen.fillText(line.before, at, 26);
    at += pen.measureText(line.before).width + 24;
    pen.strokeStyle = BLUE;
    pen.lineWidth = 6;
    pen.lineCap = 'round';
    pen.setLineDash([14, 11]);
    pen.beginPath();
    pen.moveTo(at, -3);
    pen.lineTo(at + 74, -3);
    pen.stroke();
    pen.setLineDash([]);
    pen.beginPath();
    pen.moveTo(at + 62, -17);
    pen.lineTo(at + 78, -3);
    pen.lineTo(at + 62, 11);
    pen.stroke();
    pen.fillStyle = BLUE;
    pen.fillText(line.after, at + 104, 26);
    pen.textAlign = 'center';
  }
  pen.fillStyle = '#4c5574';
  pen.font = '400 27px Atkinson';
  pen.fillText(`Measured at ${home}`, 0, line ? 80 : 10);
  pen.restore();
  // The pin holds a corner of the strip, away from the words.
  const corner = W / 2 - wide / 2 - 28;
  const top = 1194 - high / 2 - 58 + wide * 0.013;
  pen.drawImage(shade, corner, top, 200, 157);
  pen.drawImage(pinRed, corner, top, 200, 157);

  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new File([blob], 'before-and-after.png', { type: 'image/png' });
}

/** The room where people choose the line. The address of a real page stays off the picture until somebody wants it there. */
export function shareRoom(report: Report, name: string): void {
  const lines = linesFor(report);
  let [picked, withName] = [0, Boolean(report.sample)];
  let file: File | null = null;
  let url = '';
  const picture = h('img', { class: 'share-picture', width: W, height: H, alt: '' });
  const canShare = (f: File): boolean => Boolean(navigator.canShare?.({ files: [f] })) && matchMedia('(pointer: coarse)').matches;
  const keep = h('button', { type: 'button', class: 'button' }, 'Save it as a picture');
  const copy = h('button', { type: 'button', class: 'button quiet' }, 'Copy the picture');
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Close');
  let turn = 0;
  const draw = async (): Promise<void> => {
    const mine = ++turn;
    const line = lines[picked] ?? null;
    const made = await drawCard(report, line, withName ? name : '');
    if (mine !== turn) return;
    file = made;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(made);
    picture.src = url;
    picture.alt = `${line ? `${line.text} ${line.label}: ${line.before} before, ${line.after} after. ` : ''}Score ${report.score.before} as found, ${report.score.after} repaired.`;
    keep.textContent = canShare(made) ? 'Share it' : 'Save it as a picture';
    copy.hidden = !('ClipboardItem' in window) || canShare(made);
  };
  const choice = lines.length > 1
    ? h('fieldset', { class: 'share-lines' }, h('legend', {}, 'Which line?'), ...lines.map((line, i) => {
      const input = h('input', { type: 'radio', name: 'line', checked: i === 0 });
      input.addEventListener('change', () => {
        picked = i;
        void draw();
      });
      return h('label', {}, input, h('span', {}, line.text));
    }))
    : null;
  const tick = h('input', { type: 'checkbox', checked: withName });
  tick.addEventListener('change', () => {
    withName = tick.checked;
    void draw();
  });
  const dialog = h('dialog', { class: 'share-room', 'aria-labelledby': 'share-title' },
    h('div', { class: 'share-in' },
      picture,
      h('div', { class: 'share-side' },
        h('h2', { id: 'share-title', tabindex: -1 }, 'A picture to show around'),
        h('p', {}, 'It is made on your device. Nobody gets it unless you send it.'),
        choice,
        h('label', { class: 'share-name' }, tick, h('span', {}, `Write “${name}” on it`)),
        h('div', { class: 'row' }, keep, copy, close))));
  keep.addEventListener('click', () => {
    if (!file) return;
    if (canShare(file)) return void navigator.share({ files: [file] }).catch(() => undefined);
    h('a', { href: url, download: file.name }).click();
    say('The picture was saved.');
  });
  copy.addEventListener('click', () => {
    if (file) void navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]).then(() => (copy.textContent = 'Copied'), () => (copy.textContent = 'Save it instead'));
    setTimeout(() => (copy.textContent = 'Copy the picture'), 2400);
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    URL.revokeObjectURL(url);
  });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true });
  void draw();
}
