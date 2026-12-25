/** The plain loom: the same weaving drawn by hand, for browsers that can't reach the graphics chip. */
import type { Loom, LoomPlan } from './loom';
import { hold, slid } from './travel';

const LAY = 0.32;
const PIECES = 26;

/** One colour for every piece of every row. */
function dye(picture: ImageBitmap, rows: number): string[][] {
  const small = new OffscreenCanvas(PIECES, rows).getContext('2d', { willReadFrequently: true })!;
  small.imageSmoothingQuality = 'high';
  small.drawImage(picture, 0, 0, PIECES, rows);
  const { data } = small.getImageData(0, 0, PIECES, rows);
  return Array.from({ length: rows }, (_, j) => Array.from({ length: PIECES }, (_, i) => `rgb(${data.slice((j * PIECES + i) * 4, (j * PIECES + i) * 4 + 3).join(' ')})`));
}

/** Two threads over and two under, as a tile that is laid over the picture. */
function weaveTile(pen: CanvasRenderingContext2D, wide: number, high: number): CanvasPattern {
  const tile = new OffscreenCanvas(32, 32);
  const ink = tile.getContext('2d')!;
  for (const [x, y, along] of [[0, 0, true], [16, 16, true], [16, 0, false], [0, 16, false]] as const) {
    const round = along ? ink.createLinearGradient(0, y, 0, y + 16) : ink.createLinearGradient(x, 0, x + 16, 0);
    round.addColorStop(0, 'rgb(20 20 30 / 0.24)');
    round.addColorStop(0.35, 'rgb(255 255 255 / 0.14)');
    round.addColorStop(0.7, 'rgb(20 20 30 / 0.03)');
    round.addColorStop(1, 'rgb(20 20 30 / 0.3)');
    ink.fillStyle = round;
    ink.fillRect(x, y, 16, 16);
  }
  const pattern = pen.createPattern(tile, 'repeat')!;
  pattern.setTransform(new DOMMatrix().scale(wide / 16, high / 16));
  return pattern;
}

export function plainLoom({ canvas, width, height, cloth, before, after, seconds }: LoomPlan): Loom {
  const dense = Math.min(2, Math.max(1, devicePixelRatio));
  canvas.width = Math.round(width * dense);
  canvas.height = Math.round(height * dense);
  const pen = canvas.getContext('2d')!;
  const rows = Math.round(Math.min(170, Math.max(60, cloth.h / 4.2)));
  const high = cloth.h / rows;
  const tints = dye(before, rows);
  const pattern = weaveTile(pen, high, high);
  const gone = new Array<number>(rows).fill(Infinity);
  const laid = new Array<number>(rows).fill(Infinity);
  const edge = cloth.x + cloth.w;
  let [time, clock, running, quietAt, out] = [0, 0, 0, 0, 0];
  let hand = { x: edge + 150, y: cloth.y + cloth.h };
  let endsAt = Infinity;
  let ended: (() => void) | null = null;
  let resting = false;

  /** Where a piece is that has slid so far past the edge: first on its way to the hand, then falling. */
  const past = (far: number, y: number, seed: number): [number, number] => {
    const [dx, dy] = [hand.x - edge, hand.y - y];
    const way = Math.hypot(dx, dy) || 1;
    if (far < way) {
      const t = far / way;
      return [edge + dx * t, y + dy * t * t + Math.sin(t * Math.PI) * 14 * Math.sin(seed)];
    }
    const fall = far - way;
    return [hand.x + fall * 0.42 * (0.6 + 0.4 * Math.sin(seed * 3)) + Math.sin(fall / 40 + seed) * 7, hand.y + fall * 0.8 + (fall * fall) / 900];
  };

  const paint = (): void => {
    pen.setTransform(dense, 0, 0, dense, 0, 0);
    pen.clearRect(0, 0, width, height);
    // The threads that stay, for as long as nothing covers them.
    pen.fillStyle = '#ddd8cc';
    for (let x = cloth.x + 1; x < edge; x += high) pen.fillRect(x, cloth.y - 6, high * 0.52, cloth.h + 12);
    let cover = [0, 0];
    for (let j = 0; j < rows; j++) {
      const y = cloth.y + j * high;
      const age = time - laid[j]!;
      const old = time < gone[j]!;
      if (age > 0) {
        const share = Math.min(1, age / LAY);
        const right = j % 2 === 1;
        const cut = after.width * share;
        const x = right ? edge - cloth.w * share : cloth.x;
        const low = 11 * Math.exp(-age * 9) * Math.cos(age * 32);
        pen.drawImage(after, right ? after.width - cut : 0, (j / rows) * after.height, cut, after.height / rows, x, y + low, cloth.w * share, high + 0.5);
        const wet = 1 - Math.min(1, age / 0.5);
        if (wet > 0) {
          pen.globalAlpha = wet;
          pen.fillStyle = '#2447f0';
          pen.fillRect(x, y + low, cloth.w * share, high * 0.94);
          pen.globalAlpha = 1;
        }
      } else if (old) pen.drawImage(before, 0, (j / rows) * before.height, before.width, before.height / rows, cloth.x, y, cloth.w, high + 0.5);
      if (old || age > LAY) cover = [cover[1] ? cover[0]! : j, j + 1];
    }
    pen.fillStyle = pattern;
    pen.save();
    pen.translate(cloth.x, cloth.y);
    pen.fillRect(0, cover[0]! * high, cloth.w, (cover[1]! - cover[0]!) * high);
    pen.restore();
    // Rows that are out, piece by piece.
    pen.lineWidth = high * 0.86;
    for (let j = 0; j < rows; j++) {
      const since = time - gone[j]!;
      if (!(since > 0) || since > 1.4) continue;
      const far = slid(since);
      const y = cloth.y + (j + 0.5) * high;
      const at = (i: number): [number, number] => {
        const x = cloth.x + (cloth.w * i) / PIECES + far;
        return x < edge ? [x, y] : past(x - edge, y, j * 1.7);
      };
      let from = at(0);
      for (let i = 0; i < PIECES; i++) {
        const to = at(i + 1);
        pen.strokeStyle = tints[j]![i]!;
        pen.beginPath();
        pen.moveTo(...from);
        pen.lineTo(...to);
        pen.stroke();
        from = to;
      }
    }
  };
  const frame = (now: number): void => {
    time += Math.min(0.05, (now - clock) / 1000);
    clock = now;
    if (resting) hold(gone, rows - out, rows, time, (j) => Math.hypot(hand.x - edge, hand.y - cloth.y - (j + 0.5) * high));
    paint();
    if (time >= endsAt) {
      endsAt = Infinity;
      ended?.();
    }
    running = time < quietAt ? requestAnimationFrame(frame) : 0;
  };
  const wake = (more: number): void => {
    quietAt = Math.max(quietAt, time + more);
    if (running) return;
    clock = performance.now();
    running = requestAnimationFrame(frame);
  };
  const reset = (): void => {
    gone.fill(Infinity);
    laid.fill(Infinity);
    out = 0;
    resting = false;
    endsAt = Infinity;
    paint();
  };
  pen.lineCap = 'round';
  reset();
  return {
    settle: 0.7,
    unravel(share, at) {
      if (at) hand = at;
      resting = at !== null && share < 1;
      const want = Math.min(rows, Math.round(share * rows));
      const gap = Math.min(0.02, 0.05 / Math.max(1, want - out));
      for (let i = out; i < want; i++) gone[rows - 1 - i] = time + (i - out) * gap;
      out = Math.max(out, want);
      wake(1.6);
    },
    weave() {
      for (let j = 0; j < rows; j++) laid[j] = time + (seconds * j) / rows;
      endsAt = time + seconds + LAY + 0.5;
      wake(seconds + 1.4);
      return new Promise((done) => (ended = done));
    },
    reset,
    destroy() {
      cancelAnimationFrame(running);
      ended?.();
    },
  };
}
