import type { Finding, Report } from '@site/engine/types';
import { asset, site } from '../config';
import { h, say } from './dom';
import { show } from './format';

/** The shape that fills most of a phone screen in a feed. */
const W = 1080;
const H = 1350;
const FPS = 30;
const LENGTH = 10;

/** The part of the page that lies on the cloth, in pixels of the page, and where it lies in the picture. */
const PAGE = { w: 390, h: 650 };
const K = 1.52;
const AT = { x: 300, y: 184, w: 360 * K, h: 600 * K };

const INK = '#1b2340';
const RED = '#a50f1c';
const BLUE = '#1733c4';

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const part = (t: number, from: number, to: number): number => clamp((t - from) / (to - from));
const out = (t: number): number => 1 - (1 - t) ** 3;
const both = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

interface Spot {
  x: number;
  y: number;
  before: string;
  after: string;
}

async function load(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  await image.decode();
  return image;
}

/** The three measured things that say the most and can be seen on the first screen. */
function spots(report: Report): Spot[] {
  const placed = report.findings
    .filter((f): f is Finding & { measure: { after: number } } => f.by === 'check' && f.state !== 'advice' && f.measure?.after !== undefined && f.measure.unit !== 'count')
    .flatMap((f) => {
      const mark = f.marks.find((m) => m.view === 'phone' && m.before.w > 1 && m.before.y < PAGE.h - 60);
      return mark ? [{ x: Math.min(330, mark.before.x + Math.min(mark.before.w, 240)), y: mark.before.y + 14, before: show(f.measure.before, f.measure.unit), after: show(f.measure.after, f.measure.unit) }] : [];
    });
  const chosen: Spot[] = [];
  for (const p of placed) {
    if (chosen.length === 3) break;
    if (chosen.every((c) => Math.abs(c.y - p.y) > 74)) chosen.push(p);
  }
  return chosen.sort((a, b) => a.y - b.y);
}

type Paint = (time: number) => void;

async function scene(report: Report, name: string, canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Paint> {
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  const [before, after, cloth, needle, stitch, pin, shade] = await Promise.all([
    load(asset(report.shots.phone.before.src)), load(asset(report.shots.phone.after.src)),
    ...['cloth', 'needle', 'blue', 'pin', 'pin-shade'].map((n) => load(`./table/${n}.webp`)),
  ]) as [HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement];
  await Promise.all(['condensed 800 60px Archivo', '700 30px Atkinson'].map((f) => document.fonts.load(f)));
  const marks = spots(report);
  const scale = AT.w / PAGE.w;
  const address = site.address.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const table = (): void => {
    pen.fillStyle = '#ffd21f';
    pen.fillRect(0, 0, W, H);
    const light = pen.createRadialGradient(150, 60, 40, 150, 60, 1500);
    light.addColorStop(0, 'rgb(255 241 160 / 0.85)');
    light.addColorStop(1, 'rgb(232 170 0 / 0.38)');
    pen.fillStyle = light;
    pen.fillRect(0, 0, W, H);
  };

  /** The ruler at the lower edge: the score as it was found, and the way it went up. */
  const ruler = (t: number): void => {
    const x = (v: number): number => 90 + v * 9;
    pen.fillStyle = INK;
    for (let v = 0; v <= 100; v += 2) pen.fillRect(x(v) - 1.5, H - (v % 10 ? 26 : 44), 3, v % 10 ? 26 : 44);
    pen.font = 'condensed 800 30px Archivo';
    pen.textAlign = 'center';
    for (let v = 20; v < 100; v += 20) pen.fillText(String(v), x(v), H - 56);
    const { before: was, after: is } = report.score;
    const gone = both(part(t, 6.7, 8));
    const now = was + (is - was) * gone;
    if (gone > 0) {
      pen.strokeStyle = BLUE;
      pen.lineWidth = 7;
      pen.lineCap = 'round';
      pen.setLineDash([16, 13]);
      pen.beginPath();
      pen.moveTo(x(was), H - 104);
      pen.lineTo(x(now), H - 104);
      pen.stroke();
      pen.setLineDash([]);
    }
    const head = (v: number, color: string, words: string, alpha: number): void => {
      pen.globalAlpha = alpha;
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x(v), H - 104, 17, 0, 7);
      pen.fill();
      pen.fillStyle = 'rgb(255 255 255 / 0.85)';
      pen.beginPath();
      pen.ellipse(x(v) - 4, H - 110, 6, 3.6, -0.5, 0, 7);
      pen.fill();
      pen.fillStyle = color;
      pen.font = 'condensed 800 62px Archivo';
      pen.textAlign = v > 80 ? 'right' : 'left';
      pen.fillText(words, x(v) + (v > 80 ? 20 : -16), H - 136);
      pen.globalAlpha = 1;
    };
    head(was, '#dc2430', String(was), 1);
    if (gone > 0.02) head(now, '#2447f0', String(Math.round(now)), clamp(gone * 6));
  };

  const reading = (s: Spot, t: number, start: number, seam: number): void => {
    const k = part(t, start, start + 0.25);
    if (k <= 0) return;
    const leave = part(t, 7, 7.4);
    const x = AT.x + s.x * scale;
    const y = AT.y + s.y * scale;
    const drop = 1 - k ** 2;
    const size = 1.72;
    pen.globalAlpha = clamp(k * 2) * (1 - leave);
    pen.drawImage(shade, x - 30 * size + drop * 90, y - 59 * size + drop * 40, 140 * size, 110 * size);
    pen.drawImage(pin, x - 30 * size + drop * 40 + leave * 60, y - 59 * size - drop * 80 - leave * 90, 140 * size, 110 * size);
    pen.globalAlpha = 1;
    pen.strokeStyle = 'rgb(27 35 64 / 0.75)';
    pen.lineWidth = 2.5;
    pen.setLineDash([5, 6]);
    pen.globalAlpha = clamp(k * 3 - 1.6) * (1 - leave);
    pen.beginPath();
    pen.moveTo(AT.x + 22, y);
    pen.lineTo(x - 6, y);
    pen.stroke();
    pen.setLineDash([]);
    pen.globalAlpha = 1;
    const sewn = seam < x;
    const words = sewn ? s.after : s.before;
    const show_ = out(part(t, start + 0.2, start + 0.45));
    if (show_ <= 0) return;
    // The value hangs at the edge of the cloth, so it never covers what it talks about.
    pen.save();
    pen.translate(AT.x + 26, y + 6);
    pen.rotate(-0.045);
    pen.scale(sewn ? 1 + 0.16 * Math.sin(Math.PI * clamp((x - seam) / 90)) : 1, 1);
    pen.font = 'condensed 800 54px Archivo';
    pen.textAlign = 'left';
    const w = pen.measureText(words).width + 40;
    pen.beginPath();
    pen.rect(-w - 10, -60, (w + 30) * show_, 100);
    pen.clip();
    pen.shadowColor = 'rgb(60 40 0 / 0.45)';
    pen.shadowBlur = 16;
    pen.shadowOffsetX = 5;
    pen.shadowOffsetY = 8;
    pen.fillStyle = '#ffd21f';
    pen.beginPath();
    pen.roundRect(-w, -50, w, 76, 5);
    pen.fill();
    pen.shadowColor = 'transparent';
    pen.fillStyle = INK;
    for (let i = 12; i < w - 6; i += 13) pen.fillRect(-w + i, -50, 2.4, 12);
    pen.fillStyle = sewn ? BLUE : RED;
    pen.fillText(words, -w + 20, 14);
    pen.restore();
  };

  return (t) => {
    table();
    // The first frame is what a feed shows before anybody presses play, so the page is there from the start.
    pen.save();
    pen.drawImage(cloth, AT.x - 55 * K, AT.y - 55 * K, 470 * K, 710 * K);
    const seam = AT.x + AT.w * (1 - both(part(t, 3.9, 6.5)));
    pen.globalCompositeOperation = 'multiply';
    pen.drawImage(before, 0, 0, before.naturalWidth, before.naturalWidth * (PAGE.h / PAGE.w), AT.x, AT.y, AT.w, AT.h);
    pen.globalCompositeOperation = 'source-over';
    if (seam < AT.x + AT.w) {
      pen.save();
      pen.beginPath();
      pen.rect(seam, AT.y - 70, AT.x + AT.w + 60 - seam, AT.h + 140);
      pen.clip();
      table();
      pen.drawImage(cloth, AT.x - 55 * K, AT.y - 55 * K, 470 * K, 710 * K);
      pen.globalCompositeOperation = 'multiply';
      pen.drawImage(after, 0, 0, after.naturalWidth, after.naturalWidth * (PAGE.h / PAGE.w), AT.x, AT.y, AT.w, AT.h);
      pen.restore();
      if (seam > AT.x + 1) {
        const hollow = pen.createLinearGradient(seam - 26, 0, seam + 26, 0);
        hollow.addColorStop(0, 'rgb(40 30 10 / 0)');
        hollow.addColorStop(0.5, 'rgb(40 30 10 / 0.3)');
        hollow.addColorStop(1, 'rgb(40 30 10 / 0)');
        pen.fillStyle = hollow;
        pen.fillRect(seam - 26, AT.y - 18, 52, AT.h + 36);
        for (let y = AT.y - 6; y < AT.y + AT.h + 6; y += 44) {
          pen.save();
          pen.translate(seam, y + 16);
          pen.rotate(Math.PI / 2 + Math.sin(y) * 0.06);
          pen.drawImage(stitch, -29, -15, 58, 31);
          pen.restore();
        }
        pen.save();
        pen.translate(seam - 96, AT.y + AT.h - 70 + Math.sin(t * 9) * 16);
        pen.rotate(2.5);
        pen.drawImage(needle, -190, -38, 380, 76);
        pen.restore();
      }
    }
    pen.restore();
    for (const [i, s] of marks.entries()) reading(s, t, 0.8 + i * 0.85, seam);

    pen.fillStyle = INK;
    pen.textAlign = 'left';
    pen.font = `condensed 800 ${name.length > 20 ? 62 : 84}px Archivo`;
    pen.fillText(name, 70, 112);
    pen.textAlign = 'right';
    pen.font = '700 30px Atkinson';
    const end = part(t, 8.1, 8.5);
    pen.globalAlpha = 1 - end;
    pen.fillText(t < 3.9 ? 'as it was found' : 'being repaired', W - 70, 108);
    pen.globalAlpha = end;
    pen.fillText('measured twice', W - 70, 82);
    pen.fillText(address, W - 70, 122);
    pen.globalAlpha = 1;
    ruler(t);
  };
}

async function encode(paint: Paint, canvas: OffscreenCanvas, onPart: (share: number) => void): Promise<Blob | null> {
  if (!('VideoEncoder' in window)) return null;
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, WebMOutputFormat } = await import('mediabunny');
  const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H });
  if (!codec) return null;
  const target = new BufferTarget();
  const output = new Output({ format: codec === 'avc' ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const source = new CanvasSource(canvas, { codec, bitrate: 6_000_000 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  for (let i = 0; i < LENGTH * FPS; i++) {
    paint(i / FPS);
    await source.add(i / FPS, 1 / FPS);
    if (i % 15 === 0) onPart(i / (LENGTH * FPS));
  }
  await output.finalize();
  return new Blob([target.buffer!], { type: codec === 'avc' ? 'video/mp4' : 'video/webm' });
}

/** For browsers without an encoder of their own: the film is played once and recorded. */
async function record(report: Report, name: string, onPart: (share: number) => void): Promise<Blob> {
  const canvas = h('canvas', { width: W, height: H });
  const paint = await scene(report, name, canvas);
  const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  const recorder = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const pieces: Blob[] = [];
  recorder.ondataavailable = (event) => pieces.push(event.data);
  const done = new Promise<void>((r) => (recorder.onstop = () => r()));
  recorder.start();
  const begin = performance.now();
  await new Promise<void>((finish) => {
    const step = (): void => {
      const t = (performance.now() - begin) / 1000;
      paint(Math.min(LENGTH, t));
      onPart(t / LENGTH);
      if (t < LENGTH) requestAnimationFrame(step);
      else finish();
    };
    step();
  });
  recorder.stop();
  await done;
  return new Blob(pieces, { type: type.split(';')[0]! });
}

/** Makes ten seconds of film from a report, on the visitor's own device. Nothing is sent anywhere. */
export async function makeFilm(report: Report, name: string, onPart: (share: number) => void): Promise<File> {
  const canvas = new OffscreenCanvas(W, H);
  const paint = await scene(report, name, canvas);
  const film = (await encode(paint, canvas, onPart)) ?? (await record(report, name, onPart));
  const ending = film.type.includes('mp4') ? 'mp4' : 'webm';
  return new File([film], `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-before-after.${ending}`, { type: film.type });
}

/** Shows the finished film, with a way to keep it. */
export function showFilm(film: File): void {
  const url = URL.createObjectURL(film);
  const share = navigator.canShare?.({ files: [film] }) && matchMedia('(pointer: coarse)').matches;
  const keep = h('button', { type: 'button', class: 'button' }, share ? 'Share it' : 'Save the film');
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Close');
  const dialog = h('dialog', { class: 'ticket-room film-room', 'aria-label': 'Your film' },
    h('video', { src: url, autoplay: true, loop: true, muted: true, playsinline: true, controls: true, width: W, height: H }),
    h('div', { class: 'ticket-buttons' }, keep, close));
  keep.addEventListener('click', () => {
    if (share) return void navigator.share({ files: [film] }).catch(() => undefined);
    h('a', { href: url, download: film.name }).click();
    say('The film was saved.');
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    URL.revokeObjectURL(url);
  });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('video')!.muted = true;
}
