import type { Box } from '@site/engine/types';
import { calm } from '../config';

/** A picture of a tool and the size it has on the page, in pixels of the shop. */
interface Tool {
  image: HTMLImageElement;
  w: number;
  h: number;
}

interface Stitch {
  x: number;
  y: number;
  angle: number;
  /** 0 while there is none, 1 when it lies there. */
  white: number;
  blue: number;
  /** Set when the seam is torn open: where the thread flies to. */
  dx: number;
  dy: number;
  turn: number;
}

interface Seam {
  stitches: Stitch[];
  torn: number;
}

interface Point {
  x: number;
  y: number;
}

/** A measuring tape that is pulled out down the page, from the edge of the first screen. */
interface Pulled {
  from: number;
  to: number;
}

const TAPE = { x: 318, width: 32 };
/** One screen of the shop, so the tape can count in screens. */
const SCREEN = 600;

const PITCH = 23;
const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Points and directions along a box with round corners, one for every stitch. */
function around({ x, y, w, h }: Box): Stitch[] {
  const r = Math.min(11, w / 2, h / 2);
  const sides = [w - 2 * r, h - 2 * r];
  const bend = (Math.PI * r) / 2;
  const length = 2 * (sides[0]! + sides[1]!) + 4 * bend;
  const total = Math.max(8, Math.round(length / PITCH));
  const at = (d: number): { x: number; y: number; angle: number } => {
    const parts: [number, (k: number) => { x: number; y: number; angle: number }][] = [
      [sides[0]!, (k) => ({ x: x + r + k, y, angle: 0 })],
      [bend, (k) => { const a = k / r; return { x: x + w - r + Math.sin(a) * r, y: y + r - Math.cos(a) * r, angle: a }; }],
      [sides[1]!, (k) => ({ x: x + w, y: y + r + k, angle: Math.PI / 2 })],
      [bend, (k) => { const a = k / r; return { x: x + w - r + Math.cos(a) * r, y: y + h - r + Math.sin(a) * r, angle: Math.PI / 2 + a }; }],
      [sides[0]!, (k) => ({ x: x + w - r - k, y: y + h, angle: Math.PI })],
      [bend, (k) => { const a = k / r; return { x: x + r - Math.sin(a) * r, y: y + h - r + Math.cos(a) * r, angle: Math.PI + a }; }],
      [sides[1]!, (k) => ({ x, y: y + h - r - k, angle: Math.PI * 1.5 })],
      [bend, (k) => { const a = k / r; return { x: x + r - Math.cos(a) * r, y: y + r - Math.sin(a) * r, angle: Math.PI * 1.5 + a }; }],
    ];
    let left = d;
    for (const [size, place] of parts) {
      if (left <= size) return place(left);
      left -= size;
    }
    return parts[0]![1](0);
  };
  return Array.from({ length: total }, (_, i) => {
    const p = at(((i + 0.5) / total) * length);
    // Nobody sews perfectly straight.
    const lean = Math.sin(i * 12.9898) * 43758.5453 % 1;
    return { ...p, angle: p.angle + lean * 0.09, white: 0, blue: 0, dx: 0, dy: 0, turn: 0 };
  });
}

/**
 * Draws what the needle does: white basting stitches for a repair that is being tried,
 * blue ones for a repair that was measured again. Everything is in pixels of the shop.
 */
export class Needlework {
  private readonly pen: CanvasRenderingContext2D;
  private readonly seams = new Map<string, Seam>();
  private tools: Record<'needle' | 'blue' | 'white', Tool> | null = null;
  private needle = { x: 0, y: 0, angle: 0, lift: 0 };
  private rope: (Point & { px: number; py: number })[] = [];
  private tie: Point = { x: 0, y: 0 };
  private scale = 1;
  private busy = 0;
  private frame = 0;
  private last = 0;
  private tape: Pulled | null = null;
  /** How far the page on the cloth has been scrolled. The seams belong to the page and go with it. */
  private scroll = 0;
  /** Called while the needle works in the cloth, with the spot where the thread goes in. */
  onStitch: (x: number, y: number) => void = () => undefined;
  private rest = { x: 0, y: 0, angle: 0 };

  /** The canvas is larger than the cloth, so the needle can lie beside it. `margin` tells by how much. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly margin: { x: number; y: number }) {
    this.pen = canvas.getContext('2d')!;
  }

  async load(base: string): Promise<void> {
    const get = async (name: string, w: number, h: number): Promise<Tool> => {
      const image = new Image();
      image.src = `${base}${name}.webp`;
      await image.decode();
      return { image, w, h };
    };
    const [needle, blue, white] = await Promise.all([get('needle', 200, 40), get('blue', 30, 16), get('white', 30, 16)]);
    this.tools = { needle, blue, white };
    this.draw();
  }

  /** Where the needle lies when there is nothing to do, and where its thread comes from. */
  lay(rest: { x: number; y: number; angle: number }, tie: Point): void {
    this.rest = rest;
    this.needle = { ...rest, lift: 0 };
    this.tie = tie;
    const eye = this.eye();
    this.rope = Array.from({ length: 18 }, (_, i) => {
      const t = i / 17;
      const x = mix(eye.x, tie.x, t) + Math.sin(t * Math.PI * 2) * 16;
      const y = mix(eye.y, tie.y, t) + Math.sin(t * Math.PI) * 26;
      return { x, y, px: x, py: y };
    });
    this.draw();
  }

  resize(scale: number): void {
    const dense = Math.min(2, devicePixelRatio || 1);
    this.scale = scale * dense;
    const { width, height } = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(width * dense);
    this.canvas.height = Math.round(height * dense);
    this.draw();
  }

  has(id: string): boolean {
    return this.seams.has(id);
  }

  /** Quick white stitches around something that is being repaired. */
  baste(id: string, box: Box, ms: number): Promise<void> {
    const seam: Seam = { stitches: around(box), torn: 0 };
    this.seams.set(id, seam);
    const n = seam.stitches.length;
    return this.run(ms, (t) => {
      for (const [i, s] of seam.stitches.entries()) s.white = Math.min(1, Math.max(0, t * n * 1.15 - i) );
    });
  }

  /** The needle goes round once more and leaves the thread that stays. */
  async sew(id: string, box: Box, ms: number): Promise<void> {
    const old = this.seams.get(id);
    const seam: Seam = { stitches: around(box), torn: 0 };
    if (old) for (const s of seam.stitches) s.white = 1;
    this.seams.set(id, seam);
    const list = seam.stitches;
    const n = list.length;
    const from = { ...this.needle };
    const start = this.before(list[0]!);
    const way = Math.min(260, ms * 0.32);
    await this.run(way, (t) => {
      const k = ease(t);
      this.needle = { x: mix(from.x, start.x, k), y: mix(from.y, start.y, k), angle: mix(from.angle, nearest(from.angle, start.angle), k), lift: Math.sin(Math.PI * t) * 14 };
    });
    await this.run(ms, (t) => {
      const at = Math.min(n - 0.001, t * n);
      const i = Math.floor(at);
      const f = at - i;
      const a = list[i]!;
      const b = list[(i + 1) % n]!;
      const p = this.before({ x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), angle: mix(a.angle, nearest(a.angle, b.angle), f) });
      this.needle = { ...p, lift: 2 + Math.abs(Math.sin(at * Math.PI)) * 5 };
      this.tie = { x: a.x, y: a.y };
      for (let j = 0; j <= i; j++) {
        list[j]!.white = 0;
        list[j]!.blue = j < i ? 1 : f;
      }
    });
    for (const s of list) { s.white = 0; s.blue = 1; }
    this.tie = this.home;
    const end = { ...this.needle };
    void this.run(420, (t) => {
      const k = ease(t);
      this.needle = { x: mix(end.x, this.rest.x, k), y: mix(end.y, this.rest.y, k), angle: mix(end.angle, nearest(end.angle, this.rest.angle), k), lift: Math.sin(Math.PI * t) * 16 };
    });
  }

  home: Point = { x: 0, y: 0 };

  /** Pulls the tape down the page to `to`, while the page moves up by `scroll`. */
  async measure(to: number, scroll: number, ms: number, onMove: (scroll: number, share: number) => void): Promise<void> {
    const tape: Pulled = { from: SCREEN, to: SCREEN };
    this.tape = tape;
    await this.run(ms, (t) => {
      const k = t < 1 ? 1 - (1 - t) ** 2.4 * (1 + 0.6 * t) : 1;
      this.scroll = scroll * k;
      tape.to = mix(SCREEN, to, k);
      onMove(this.scroll, k);
    });
  }

  /** Lets go of the tape. It runs back to where it came from and takes the page with it. */
  async letGo(ms: number, onMove: (scroll: number) => void): Promise<void> {
    const { tape, scroll } = this;
    if (!tape) return;
    const { to } = tape;
    await this.run(ms, (t) => {
      const k = 1 - t ** 1.8;
      this.scroll = scroll * k;
      tape.to = mix(SCREEN, to, k);
      onMove(this.scroll);
    });
    this.tape = null;
    this.scroll = 0;
    this.draw();
  }

  /** Somebody broke it again: the thread snaps and flies off. */
  tear(id: string): void {
    const seam = this.seams.get(id);
    if (!seam || seam.torn) return;
    seam.torn = 0.001;
    for (const s of seam.stitches) {
      const a = Math.random() * Math.PI * 2;
      const force = 14 + Math.random() * 34;
      s.dx = Math.cos(a) * force;
      s.dy = Math.sin(a) * force - 8;
      s.turn = (Math.random() - 0.5) * 5;
    }
    void this.run(calm.matches ? 1 : 340, (t) => {
      seam.torn = Math.max(0.001, t);
      if (t === 1 && this.seams.get(id) === seam) this.seams.delete(id);
    });
  }

  clear(): void {
    this.seams.clear();
    this.draw();
  }

  /** The needle's place when its point is a little ahead of a stitch. */
  private before(p: { x: number; y: number; angle: number }): { x: number; y: number; angle: number } {
    const ahead = 62;
    return { x: p.x + Math.cos(p.angle) * ahead, y: p.y + Math.sin(p.angle) * ahead, angle: p.angle };
  }

  private eye(): Point {
    const back = 82;
    return { x: this.needle.x - Math.cos(this.needle.angle) * back, y: this.needle.y - Math.sin(this.needle.angle) * back - this.needle.lift * 0.4 };
  }

  private run(ms: number, change: (t: number) => void): Promise<void> {
    if (calm.matches || ms <= 1) {
      change(1);
      this.draw();
      return Promise.resolve();
    }
    this.busy++;
    return new Promise((done) => {
      const begin = performance.now();
      const step = (time: number): void => {
        const t = Math.min(1, Math.max(0, (time - begin) / ms));
        change(t);
        if (t < 1) return void requestAnimationFrame(step);
        this.busy--;
        done();
      };
      requestAnimationFrame(step);
      this.wake();
    });
  }

  private wake(): void {
    if (this.frame) return;
    this.last = performance.now();
    let quiet = 0;
    const loop = (time: number): void => {
      const moved = this.pull(Math.min(32, time - this.last));
      this.last = time;
      this.draw();
      const { x, y, angle, lift } = this.needle;
      if (this.busy && lift < 5) this.onStitch(x - Math.cos(angle) * 62, y - Math.sin(angle) * 62);
      // The thread needs a moment to come to rest after the needle has stopped.
      quiet = this.busy || moved > 0.05 ? 0 : quiet + 1;
      this.frame = quiet > 6 ? 0 : requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** The loose end between needle and cloth. It lies on a table, so it drags instead of falling. */
  private pull(ms: number): number {
    const rope = this.rope;
    if (!rope.length) return 0;
    const eye = this.eye();
    const link = 11;
    let moved = 0;
    for (const p of rope) {
      const vx = (p.x - p.px) * 0.86;
      const vy = (p.y - p.py) * 0.86;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy;
      moved = Math.max(moved, Math.abs(vx) + Math.abs(vy));
    }
    for (let round = 0; round < (ms > 20 ? 14 : 9); round++) {
      rope[0]!.x = eye.x;
      rope[0]!.y = eye.y;
      const end = rope[rope.length - 1]!;
      end.x = this.tie.x;
      end.y = this.tie.y;
      for (let i = 1; i < rope.length; i++) {
        const a = rope[i - 1]!;
        const b = rope[i]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d <= link) continue;
        const k = ((d - link) / d) / 2;
        a.x += dx * k;
        a.y += dy * k;
        b.x -= dx * k;
        b.y -= dy * k;
      }
    }
    return moved;
  }

  private stamp(tool: Tool, x: number, y: number, angle: number, size = 1): void {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.rotate(angle);
    pen.drawImage(tool.image, (-tool.w / 2) * size, (-tool.h / 2) * size, tool.w * size, tool.h * size);
    pen.restore();
  }

  private shade(x: number, y: number, angle: number, length: number, width: number, alpha: number): void {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.rotate(angle);
    pen.globalAlpha = alpha;
    pen.strokeStyle = '#2a1c06';
    pen.lineCap = 'round';
    pen.lineWidth = width;
    pen.beginPath();
    pen.moveTo(-length / 2, 0);
    pen.lineTo(length / 2, 0);
    pen.stroke();
    pen.restore();
  }

  private line(points: Point[], dx: number, dy: number): void {
    const { pen } = this;
    pen.beginPath();
    pen.moveTo(points[0]!.x + dx, points[0]!.y + dy);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      pen.quadraticCurveTo(a.x + dx, a.y + dy, (a.x + b.x) / 2 + dx, (a.y + b.y) / 2 + dy);
    }
    const end = points[points.length - 1]!;
    pen.lineTo(end.x + dx, end.y + dy);
  }

  /** The printed side of the tape: a mark every hundredth of a screen, a number every fifth. */
  private drawTape({ from, to }: Pulled): void {
    const { pen } = this;
    const { x, width } = TAPE;
    const top = Math.max(from, this.scroll - 20);
    const bottom = Math.min(to, this.scroll + SCREEN + 20);
    if (bottom - top < 1) return;
    pen.fillStyle = 'rgb(42 28 6 / 0.2)';
    pen.fillRect(x + 3, top + 3, width + 1, bottom - top + 3);
    const shine = pen.createLinearGradient(x, 0, x + width, 0);
    shine.addColorStop(0, '#ffe46b');
    shine.addColorStop(0.4, '#ffd21f');
    shine.addColorStop(1, '#eeb800');
    pen.fillStyle = shine;
    pen.fillRect(x, top, width, bottom - top);
    pen.fillStyle = '#1b2340';
    const step = SCREEN / 100;
    for (let n = Math.ceil((top - from) / step); from + n * step < bottom - 13; n++) {
      const long = n % 20 === 0 ? 11 : n % 10 === 0 ? 11 : n % 5 === 0 ? 8 : 5;
      const at = from + n * step - 0.5;
      pen.fillRect(x, at, long, 1);
      pen.fillRect(x + width - long, at, long, 1);
      if (n === 0 || n % 10) continue;
      const whole = n % 100 === 0;
      pen.font = `condensed 800 ${whole ? 24 : 14}px Archivo, sans-serif`;
      pen.textAlign = 'center';
      pen.fillText(whole ? String(n / 100) : (n / 100).toFixed(1), x + width / 2, at - 4);
    }
    pen.textAlign = 'start';
    // The metal at the end.
    if (to <= this.scroll + SCREEN + 20) {
      const steel = pen.createLinearGradient(x, 0, x + width, 0);
      steel.addColorStop(0, '#f4f6fa');
      steel.addColorStop(0.5, '#c3c9d4');
      steel.addColorStop(1, '#99a1b0');
      pen.fillStyle = steel;
      pen.beginPath();
      pen.roundRect(x - 1, to - 12, width + 2, 12, 2);
      pen.fill();
      pen.fillStyle = 'rgb(27 35 64 / 0.55)';
      pen.beginPath();
      pen.arc(x + width / 2, to - 6, 2, 0, Math.PI * 2);
      pen.fill();
    }
  }

  private draw(): void {
    const { pen, tools } = this;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!tools) return;
    pen.setTransform(this.scale, 0, 0, this.scale, this.margin.x * this.scale, this.margin.y * this.scale);
    const away = this.scroll > 0 || this.tape !== null;
    if (away) {
      pen.save();
      pen.beginPath();
      pen.rect(-9, -9, 378, SCREEN + 18);
      pen.clip();
      pen.translate(0, -this.scroll);
    }
    for (const { stitches, torn } of this.seams.values()) {
      const gone = torn ? 1 - torn : 1;
      for (const s of stitches) {
        const size = Math.max(s.white, s.blue);
        if (size <= 0.02) continue;
        const x = s.x + s.dx * torn;
        const y = s.y + s.dy * torn;
        const angle = s.angle + s.turn * torn;
        this.shade(x + 1 + 5 * torn, y + 1.6 + 7 * torn, angle, 15 * size, 3.4, 0.26 * gone);
        pen.globalAlpha = gone;
        if (s.white > 0.02 && s.blue < 0.98) this.stamp(tools.white, x, y, angle, s.white);
        if (s.blue > 0.02) this.stamp(tools.blue, x, y, angle, 0.4 + 0.6 * s.blue);
        pen.globalAlpha = 1;
      }
    }
    if (away) {
      if (this.tape) this.drawTape(this.tape);
      pen.restore();
    }
    const { x, y, angle, lift } = this.needle;
    if (this.rope.length) {
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      this.line(this.rope, 1.2, 2.2);
      pen.globalAlpha = 0.22;
      pen.strokeStyle = '#2a1c06';
      pen.lineWidth = 3.2;
      pen.stroke();
      pen.globalAlpha = 1;
      this.line(this.rope, 0, 0);
      pen.strokeStyle = '#1d38c9';
      pen.lineWidth = 3;
      pen.stroke();
      // The twist of the thread.
      pen.setLineDash([2.2, 2.4]);
      pen.strokeStyle = '#5b78ff';
      pen.lineWidth = 1.5;
      pen.stroke();
      pen.setLineDash([]);
    }
    this.shade(x + 3 + lift * 0.9, y + 4 + lift, angle, 170, 4.4, 0.2 - lift * 0.004);
    this.stamp(tools.needle, x, y - lift * 0.4, angle);
  }
}

/** The same direction, written so that the needle takes the short way round. */
function nearest(from: number, to: number): number {
  let next = to;
  while (next - from > Math.PI) next -= Math.PI * 2;
  while (next - from < -Math.PI) next += Math.PI * 2;
  return next;
}
