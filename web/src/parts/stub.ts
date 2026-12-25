import { site } from '../config';
import { h, say } from './dom';
import { day } from './format';
import { qr, qrPath } from './qr';

export const address = site.address.replace(/^https?:\/\//, '').replace(/\/$/, '');
/** Whoever sees a ticket can point a phone at it and have a go. */
export const code = qr(site.address);

/** What is written on a ticket that people take home. */
export interface Stub {
  /** Large words beside the ticket, up to three short lines. */
  shout: string[];
  title: string;
  line: string;
  rows: [name: string, before: string, after: string][];
  facts: string[];
  file: string;
}

/** A button that saves the ticket, or passes it on where a phone knows how to do that. */
export function stubButton(stub: Stub, text: string): HTMLButtonElement {
  const button = h('button', { type: 'button', class: 'button' }, 'Save it as a picture');
  let made: Promise<File> | null = null;
  const make = (): Promise<File> => (made ??= drawStub(stub));
  void make().then((file) => {
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) button.textContent = 'Share it';
  });
  button.addEventListener('click', () => {
    void make().then(async (file) => {
      if (button.textContent === 'Share it') return navigator.share({ files: [file], text }).catch(() => undefined);
      const link = h('a', { href: URL.createObjectURL(file), download: file.name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      say('The picture was saved.');
    });
  });
  return button;
}

const load = async (src: string): Promise<HTMLImageElement> => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

/** A ticket as a picture of 1080 by 1350 pixels, the shape that fills a phone screen in a feed. */
export async function drawStub({ shout, title, line, rows, facts, file }: Stub): Promise<File> {
  const [card, spool, tape, pin, shade] = await Promise.all(
    ['ticket', 'spool', 'tape', 'pin', 'pin-shade'].map((n) => load(`./table/${n}.webp`)),
  );
  const canvas = new OffscreenCanvas(1080, 1350);
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#ffd21f';
  pen.fillRect(0, 0, 1080, 1350);
  const glow = pen.createRadialGradient(180, 80, 40, 180, 80, 1200);
  glow.addColorStop(0, 'rgb(255 240 150 / 0.8)');
  glow.addColorStop(1, 'rgb(236 176 0 / 0.35)');
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 1080, 1350);
  pen.drawImage(tape!, -330, 1090, 1180, 326);
  pen.drawImage(spool!, 770, 1070, 330, 273);

  const ink = '#1b2340';
  pen.fillStyle = ink;
  pen.font = 'extra-condensed 800 112px Archivo';
  for (const [i, words] of shout.entries()) pen.fillText(words, 64, 132 + i * 98);

  pen.save();
  pen.translate(560, 764);
  pen.rotate(-0.03);
  const w = 760;
  const k = w / 740;
  pen.drawImage(card!, -370 * k, -700 * k, w, 1260 * k);
  const left = -278 * k;
  const right = 236 * k;
  let y = -222 * k;
  pen.fillStyle = ink;
  pen.font = 'condensed 800 72px Archivo';
  pen.fillText(title, left, y);
  pen.font = '400 28px Atkinson';
  pen.fillText(line, left, (y += 44));
  y += 26;
  for (const [name, before, after] of rows) {
    pen.strokeStyle = '#b9c6de';
    pen.lineWidth = 2;
    pen.setLineDash([3, 6]);
    pen.beginPath();
    pen.moveTo(left, y);
    pen.lineTo(right, y);
    pen.stroke();
    y += 51;
    pen.setLineDash([]);
    pen.fillStyle = ink;
    pen.font = '400 29px Atkinson';
    pen.fillText(name, left, y);
    pen.font = 'condensed 800 42px Archivo';
    const wide = pen.measureText(after).width;
    pen.fillStyle = '#2447f0';
    pen.fillText(after, right - wide, y);
    pen.strokeStyle = '#2447f0';
    pen.lineWidth = 4;
    pen.setLineDash([9, 6]);
    pen.beginPath();
    pen.moveTo(right - wide - 58, y - 12);
    pen.lineTo(right - wide - 18, y - 12);
    pen.stroke();
    pen.setLineDash([]);
    pen.fillStyle = '#dc2430';
    pen.fillText(before, right - wide - 72 - pen.measureText(before).width, y);
    y += 21;
  }
  pen.fillStyle = ink;
  if (code) {
    const unit = 6;
    const side = code.length * unit;
    pen.save();
    pen.translate(right - side, y + 34);
    pen.scale(unit, unit);
    pen.fill(new Path2D(qrPath(code)));
    pen.restore();
  }
  pen.font = '400 27px Atkinson';
  y += 22;
  for (const fact of facts) pen.fillText(fact, left, (y += 36));
  pen.font = '700 27px Atkinson';
  pen.fillText(day(new Date().toISOString()), left, (y += 46));
  pen.fillText(address, left, y + 35);
  pen.save();
  pen.translate(right - 66, -216 * k);
  pen.rotate(-0.17);
  pen.strokeStyle = pen.fillStyle = '#2447f0';
  pen.lineWidth = 5;
  pen.beginPath();
  pen.roundRect(-88, -50, 176, 98, 14);
  pen.stroke();
  pen.font = 'condensed 800 38px Archivo';
  pen.textAlign = 'center';
  pen.fillText('Measured', 0, -8);
  pen.fillText('twice', 0, 30);
  pen.restore();
  pen.restore();
  pen.drawImage(shade!, 850, 120, 200, 157);
  pen.drawImage(pin!, 850, 120, 200, 157);

  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new File([blob], file, { type: 'image/png' });
}


