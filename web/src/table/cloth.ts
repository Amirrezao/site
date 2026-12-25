import { calm } from '../config';
import { h } from '../parts/dom';
import { SHOP } from './shop';

/**
 * Cloth that moves. Browsers that can draw a live page onto a surface get the shop woven into
 * it: the page stays real and can be tapped, while the cloth under it ripples when something
 * tears and wrinkles under a pointer. Everybody else sees the same cloth lying still.
 */

/** Parts of the web platform that are too new for the type definitions. */
interface DrawableCanvas extends HTMLCanvasElement {
  content: string;
  onpaint: (() => void) | null;
  requestPaint(): void;
  getElementImageDefaultSize(el: Element): { width: number; height: number };
  updateElementGeometry(el: Element, options: { canvasTransform: DOMMatrix }): void;
}

interface DrawableContext extends WebGL2RenderingContext {
  texElementSubImage2D(target: number, level: number, x: number, y: number, source: Element): void;
}

/** The picture of the cloth reaches beyond the page on every side. In pixels of the shop. */
const SHEET = { width: 470, height: 710, edge: 55 };
const CELL = 5;
const GX = SHEET.width / CELL;
const GY = SHEET.height / CELL;

const VERTEX = `#version 300 es
in vec2 corner;
out vec2 at;
void main() {
  at = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5) * vec2(${SHEET.width}.0, ${SHEET.height}.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const fragment = (places: number): string => `#version 300 es
precision highp float;
in vec2 at;
out vec4 color;
uniform sampler2D page, calmCloth, pulledCloth, wave;
uniform vec3 pins[${places}];
const vec2 SHEET = vec2(${SHEET.width}.0, ${SHEET.height}.0);

float height(vec2 p) { return texture(wave, p / SHEET).r; }

void main() {
  const float e = 4.0;
  vec2 slope = vec2(height(at + vec2(e, 0.0)) - height(at - vec2(e, 0.0)), height(at + vec2(0.0, e)) - height(at - vec2(0.0, e))) / (2.0 * e);
  vec2 from = at + slope * 11.0;
  float fold = 0.0;
  vec2 drawn = vec2(0.0);
  for (int i = 0; i < ${places}; i++) {
    vec2 away = from - pins[i].xy;
    float r = max(length(away), 0.5);
    fold = max(fold, pins[i].z * smoothstep(182.0, 57.0, r));
    // The threads around a pin are drawn towards it, and take the print with them.
    drawn += away / r * pins[i].z * 6.5 * (r / 34.0) * exp(1.0 - r / 34.0);
  }
  vec4 cloth = mix(texture(calmCloth, from / SHEET), texture(pulledCloth, from / SHEET), clamp(fold, 0.0, 1.0));
  vec2 q = (from + drawn - ${SHEET.edge}.0) / vec2(${SHOP.width}.0, ${SHOP.height}.0);
  vec2 soft = fwidth(q);
  vec2 side = smoothstep(vec2(0.0), soft, q) * smoothstep(vec2(0.0), soft, 1.0 - q);
  // The outermost row of the picture can be half empty, so it is never used.
  vec3 ink = mix(vec3(1.0), texture(page, clamp(q, vec2(0.003), vec2(0.997))).rgb, side.x * side.y);
  // The lamp stands at the upper left, like the one the cloth was photographed under.
  // White cloth can't get much whiter, but it can get a lot darker on the far side of a wave.
  float tilt = dot(slope, vec2(0.85, 1.05));
  float light = 1.0 + (tilt > 0.0 ? 0.15 * tanh(tilt * 1.8) : 0.46 * tanh(tilt * 1.05));
  color = vec4(min(cloth.rgb * ink * light, vec3(cloth.a)), cloth.a);
}`;

interface Pull {
  x: number;
  y: number;
  /** How far the cloth is drawn together, and where that is going. */
  now: number;
  speed: number;
  goal: number;
}

export class LivingCloth {
  readonly canvas = h('canvas', { class: 'cloth-live', content: 'drawable' }) as unknown as DrawableCanvas;
  private readonly gl: DrawableContext;
  private readonly pulls: Pull[];
  private readonly level = new Float32Array(GX * GY);
  private readonly speed = new Float32Array(GX * GY);
  private readonly pinPlace: WebGLUniformLocation | null;
  private readonly textures: WebGLTexture[] = [];
  private scale = 1;
  /** On a slow computer the cloth moves in a coarser picture, and turns sharp again when it lies still. */
  private coarse = false;
  private page = { width: 0, height: 0 };
  private frame = 0;
  private last = 0;
  private slow = 0;
  private ready = false;

  /** True when this browser can draw a live page onto a surface. */
  static able(): boolean {
    if (calm.matches || !('WebGL2RenderingContext' in window) || !('texElementSubImage2D' in WebGL2RenderingContext.prototype)) return false;
    const canvas = document.createElement('canvas') as unknown as DrawableCanvas;
    canvas.setAttribute('content', 'drawable');
    return canvas.content === 'drawable' && canvas.getContext('webgl2') !== null;
  }

  constructor(private readonly host: HTMLElement, private readonly shop: HTMLIFrameElement, places: { x: number; y: number }[]) {
    shop.setAttribute('drawable', '');
    this.canvas.append(shop);
    this.pulls = places.map((p) => ({ x: p.x + SHEET.edge, y: p.y + SHEET.edge, now: 0, speed: 0, goal: 0 }));
    const gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false }) as DrawableContext;
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(places.length)]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The cloth could not be woven.');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    this.pinPlace = gl.getUniformLocation(program, 'pins');
    for (const [i, name] of ['page', 'calmCloth', 'pulledCloth', 'wave'].entries()) {
      gl.uniform1i(gl.getUniformLocation(program, name), i);
      const texture = gl.createTexture()!;
      this.textures.push(texture);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i === 1 || i === 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    }
    this.canvas.onpaint = () => this.takePage();
    this.canvas.addEventListener('webglcontextlost', () => this.lieDown());
  }

  /** Loads the pictures of the cloth. Until then the still one stays where it is. */
  async weave(base: string): Promise<void> {
    const load = async (name: string): Promise<ImageBitmap> =>
      createImageBitmap(await (await fetch(`${base}${name}.webp`)).blob(), { premultiplyAlpha: 'premultiply' });
    const pictures = await Promise.all([load('cloth'), load('pulled')]);
    const { gl } = this;
    for (const [i, picture] of pictures.entries()) {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      picture.close();
    }
    this.ready = true;
    this.canvas.requestPaint();
  }

  resize(scale: number): void {
    if (!scale) return;
    this.scale = scale;
    this.size(Math.min(2, devicePixelRatio));
    // Zoomed, the page is set in letters of the right size. Scaled, it would be a blown up picture.
    this.shop.style.setProperty('zoom', String(scale));
    this.canvas.requestPaint();
  }

  private size(density: number): void {
    const width = Math.round(SHEET.width * this.scale * density);
    if (this.canvas.width === width) return;
    this.canvas.width = width;
    this.canvas.height = Math.round(SHEET.height * this.scale * density);
  }

  /** The page has changed: fetch its new picture, and tell the browser where a tap would land. */
  private takePage(): void {
    if (!this.ready) return;
    const { gl, canvas, shop } = this;
    try {
      const { width, height } = canvas.getElementImageDefaultSize(shop);
      const size = { width: Math.ceil(width), height: Math.ceil(height) };
      if (!size.width || !size.height) return;
      gl.activeTexture(gl.TEXTURE0);
      if (size.width !== this.page.width || size.height !== this.page.height) {
        this.page = size;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size.width, size.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, shop);
      canvas.updateElementGeometry(shop, { canvasTransform: new DOMMatrix().translate(SHEET.edge, SHEET.edge) });
    } catch {
      return this.lieDown();
    }
    this.draw();
    this.host.classList.add('is-living');
  }

  /** Back to the still cloth. The page moves out of the surface without loading again. */
  private lieDown(): void {
    cancelAnimationFrame(this.frame);
    this.canvas.onpaint = null;
    this.ready = false;
    this.host.classList.remove('is-living');
    this.shop.style.removeProperty('zoom');
    const mover = this.host as HTMLElement & { moveBefore?: (node: Node, before: Node | null) => void };
    if (this.shop.parentElement === (this.canvas as HTMLElement)) mover.moveBefore?.(this.shop, this.canvas);
    this.canvas.remove();
  }

  /** Draws the cloth together at one of the pins, or lets go of it. */
  pull(index: number, on: boolean): void {
    const p = this.pulls[index]!;
    if (p.goal === Number(on)) return;
    p.goal = Number(on);
    this.push(p.x - SHEET.edge, p.y - SHEET.edge, on ? 1250 : -600, 24);
  }

  /** A push from below or above at one spot of the shop. It runs outwards as a wave. */
  push(x: number, y: number, force: number, radius: number): void {
    const cx = (x + SHEET.edge) / CELL;
    const cy = (y + SHEET.edge) / CELL;
    const r = radius / CELL;
    for (let j = Math.max(0, Math.floor(cy - r * 2.6)); j < Math.min(GY, cy + r * 2.6); j++) {
      for (let i = Math.max(0, Math.floor(cx - r * 2.6)); i < Math.min(GX, cx + r * 2.6); i++) {
        this.speed[j * GX + i]! += force * Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / (r * r));
      }
    }
    this.wake();
  }

  /** A hand that wipes over the cloth pushes a small wrinkle ahead of itself. */
  stroke(x: number, y: number, dx: number, dy: number): void {
    const way = Math.hypot(dx, dy);
    if (way < 1.5) return;
    const force = Math.min(130, way * 9);
    this.push(x + (dx / way) * 13, y + (dy / way) * 13, force, 13);
    this.push(x - (dx / way) * 9, y - (dy / way) * 9, -force * 0.75, 13);
  }

  private wake(): void {
    if (this.frame || !this.ready) return;
    this.last = performance.now();
    if (this.coarse) this.size(1);
    const loop = (time: number): void => {
      const gap = time - this.last;
      this.last = time;
      const moving = this.step(Math.min(0.034, gap / 1000));
      if (!moving) this.size(Math.min(2, devicePixelRatio));
      this.draw();
      this.judge(gap);
      this.frame = moving && this.ready ? requestAnimationFrame(loop) : 0;
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** A computer that can't keep up gets a coarser picture first, and then the still cloth. */
  private judge(gap: number): void {
    this.slow = gap > 42 && gap < 400 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow < 12) return;
    this.slow = 0;
    if (this.coarse || devicePixelRatio <= 1) return this.lieDown();
    this.coarse = true;
    this.size(1);
  }

  /** One step of the wave. The cloth lies on a table, so everything calms down soon. */
  private step(seconds: number): boolean {
    const { level, speed } = this;
    const rounds = Math.max(1, Math.round(seconds * 180));
    const t = seconds / rounds;
    const pace = (430 / CELL) ** 2 * t;
    const calmDown = Math.exp(-5.2 * t);
    let most = 0;
    for (let round = 0; round < rounds; round++) {
      for (let j = 0; j < GY; j++) {
        const row = j * GX;
        const up = j ? -GX : 0;
        const down = j < GY - 1 ? GX : 0;
        for (let i = 0; i < GX; i++) {
          const at = row + i;
          const here = level[at]!;
          const around = level[at + up]! + level[at + down]! + level[i ? at - 1 : at]! + level[i < GX - 1 ? at + 1 : at]! - 4 * here;
          speed[at] = (speed[at]! + around * pace - here * 190 * t) * calmDown;
        }
      }
      for (let at = 0; at < level.length; at++) level[at]! += speed[at]! * t;
    }
    for (let at = 0; at < level.length; at += 3) most = Math.max(most, Math.abs(level[at]!), Math.abs(speed[at]!) * 0.02);
    let pulling = false;
    for (const p of this.pulls) {
      // A quick tug that goes a little too far and comes back.
      for (let round = 0; round < rounds; round++) {
        p.speed += ((p.goal - p.now) * 760 - p.speed * 20) * t;
        p.now += p.speed * t;
      }
      if (Math.abs(p.goal - p.now) + Math.abs(p.speed) * 0.02 > 0.002) pulling = true;
      else p.now = p.goal;
    }
    if (most < 0.02) {
      level.fill(0);
      speed.fill(0);
    }
    return most >= 0.02 || pulling;
  }

  private draw(): void {
    const { gl } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE3);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, GX, GY, 0, gl.RED, gl.FLOAT, this.level);
    gl.uniform3fv(this.pinPlace, this.pulls.flatMap((p) => [p.x, p.y, Math.max(0, p.now)]));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
