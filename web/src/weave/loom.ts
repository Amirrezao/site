/**
 * The loom: draws a page as cloth, lets it come apart row by row, and weaves it again. The threads
 * are moved and painted by the graphics chip. Browsers without WebGPU get a plainer version.
 */
import code from './threads.wgsl?raw';
import { plainLoom } from './strips';
import { hold } from './travel';

export interface Cloth {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Loom {
  /** Takes rows out from the bottom, from 0 to 1. The threads run to the hand. */
  unravel(share: number, hand: { x: number; y: number } | null): void;
  /** Weaves the new page. The promise is kept when the last thread lies still. */
  weave(): Promise<void>;
  /** Puts the old page back on the loom. */
  reset(): void;
  /** Seconds until everything has fallen out of the picture. */
  readonly settle: number;
  destroy(): void;
}

export interface LoomPlan {
  canvas: HTMLCanvasElement;
  /** The stage in CSS pixels, and where the page lies on it. */
  width: number;
  height: number;
  cloth: Cloth;
  before: ImageBitmap;
  after: ImageBitmap;
  /** How long the weaving takes, in seconds. */
  seconds: number;
}

const POINTS = 48;
const PIECES = 4;
const NEVER = 1e9;
/** One new thread needs this long from one side to the other. */
const LAY = 0.34;
const STEP = 1 / 120;

/** How many threads fit: wide enough to be seen as threads, and few enough for the words to be read. */
const threads = (size: number): number => Math.round(Math.min(340, Math.max(90, size / 3.4)));

export async function loom(plan: LoomPlan): Promise<Loom> {
  try {
    return (await gpuLoom(plan)) ?? plainLoom(plan);
  } catch {
    // A canvas that has been given to the graphics chip can't be drawn on by hand any more.
    const fresh = plan.canvas.cloneNode() as HTMLCanvasElement;
    plan.canvas.replaceWith(fresh);
    return plainLoom({ ...plan, canvas: fresh });
  }
}

async function gpuLoom({ canvas, width, height, cloth, before, after, seconds }: LoomPlan): Promise<Loom | null> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu');
  if (!context) return null;
  // Sharp enough to count the threads, and never more than four million dots.
  const dense = Math.max(1, Math.min(2, devicePixelRatio, Math.sqrt(4e6 / (width * height))));
  canvas.width = Math.round(width * dense);
  canvas.height = Math.round(height * dense);
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'premultiplied' });

  const [warps, rows] = [threads(cloth.w), threads(cloth.h)];
  const all = warps + 2 * rows;
  const module = device.createShaderModule({ code });
  const size = all * POINTS * 16;
  const buffer = (bytes: number, usage: number): GPUBuffer => device.createBuffer({ size: bytes, usage });
  const place = buffer(size, GPUBufferUsage.STORAGE);
  const last = buffer(size, GPUBufferUsage.STORAGE);
  const begin = new Float32Array(all).fill(NEVER);
  const begins = buffer(begin.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const stage = new Float32Array(24);
  const stages = buffer(stage.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);

  const picture = (bitmap: ImageBitmap): GPUTextureView => {
    const texture = device.createTexture({ size: [bitmap.width, bitmap.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, [bitmap.width, bitmap.height]);
    return texture.createView();
  };
  const views = [picture(before), picture(after)] as const;
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

  const moves = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'pull' } });
  const drawing = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: {} },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [drawing] });
  const blend: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  };
  const pipeline = (vertex: string, fragment: string, write: boolean): Promise<GPURenderPipeline> => device.createRenderPipelineAsync({
    layout,
    vertex: { module, entryPoint: vertex },
    fragment: { module, entryPoint: fragment, targets: [{ format, blend }] },
    primitive: { topology: 'triangle-strip' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: write, depthCompare: write ? 'less' : 'always' },
    multisample: { count: 4 },
  });
  const [shadows, fibres] = await Promise.all([pipeline('shadow', 'dark', false), pipeline('thread', 'paint', true)]);
  const target = (kind: GPUTextureFormat): GPUTextureView =>
    device.createTexture({ size: [canvas.width, canvas.height], sampleCount: 4, format: kind, usage: GPUTextureUsage.RENDER_ATTACHMENT }).createView();
  const [color, depth] = [target(format), target('depth24plus')];

  const moveGroup = device.createBindGroup({
    layout: moves.getBindGroupLayout(0),
    entries: [stages, place, last, begins].map((b, binding) => ({ binding, resource: { buffer: b } })),
  });
  const drawGroup = device.createBindGroup({
    layout: drawing,
    entries: [
      { binding: 0, resource: { buffer: stages } }, { binding: 1, resource: { buffer: place } }, { binding: 3, resource: { buffer: begins } },
      { binding: 4, resource: sampler }, { binding: 5, resource: views[0] }, { binding: 6, resource: views[1] },
    ],
  });

  // Time only passes while something moves.
  let [time, clock, running, quietAt] = [0, 0, 0, 0];
  let out = 0;
  let hand = { x: cloth.x + cloth.w + 150, y: cloth.y + cloth.h };
  let ended: (() => void) | null = null;
  let endsAt = Infinity;
  let alive = true;
  let resting = false;

  const note = (): void => {
    stage.set([width, height, dense, dense, cloth.x, cloth.y, cloth.w, cloth.h, hand.x, hand.y, 0, 0, warps, rows, time, STEP, 1, 0, LAY, 0]);
    device.queue.writeBuffer(stages, 0, stage);
  };
  const paint = (): void => {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: color, resolveTarget: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'discard', clearValue: { r: 0, g: 0, b: 0, a: 0 } }],
      depthStencilAttachment: { view: depth, depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
    });
    pass.setBindGroup(0, drawGroup);
    const strip = (PIECES + 1) * 2;
    if (out) {
      pass.setPipeline(shadows);
      pass.draw(strip, rows * (POINTS - 1), 0, warps * (POINTS - 1));
    }
    pass.setPipeline(fibres);
    pass.draw(strip, all * (POINTS - 1));
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
  const old = begin.subarray(warps, warps + rows);
  const wayFrom = (row: number): number => Math.hypot(hand.x - cloth.x - cloth.w, hand.y - cloth.y - ((row + 0.5) / rows) * cloth.h);
  const advance = (): void => {
    time += STEP;
    if (resting) tell(warps + rows - out, hold(old, rows - out, rows, time, wayFrom));
    note();
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(moves);
    pass.setBindGroup(0, moveGroup);
    pass.dispatchWorkgroups(Math.ceil(all / 16));
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
  const frame = (now: number): void => {
    if (!alive) return;
    // Slow machines see it slower, and not in jumps.
    const passed = Math.min(0.05, (now - clock) / 1000);
    clock = now;
    for (let left = passed + rest; ; left -= STEP) {
      if (left < STEP) {
        rest = left;
        break;
      }
      advance();
    }
    paint();
    if (time >= endsAt) {
      endsAt = Infinity;
      ended?.();
    }
    running = time < quietAt || endsAt < Infinity ? requestAnimationFrame(frame) : 0;
  };
  let rest = 0;
  const wake = (seconds_: number): void => {
    quietAt = Math.max(quietAt, time + seconds_);
    if (running) return;
    clock = performance.now();
    running = requestAnimationFrame(frame);
  };
  const tell = (from: number, count: number): void => device.queue.writeBuffer(begins, from * 4, begin, from, count);

  const reset = (): void => {
    out = 0;
    resting = false;
    begin.fill(NEVER);
    tell(0, all);
    endsAt = Infinity;
    advance();
    advance();
    paint();
  };
  tell(0, all);
  reset();
  // The chip can be taken away at any moment. Then nobody is left waiting for the last thread.
  void device.lost.then(() => {
    alive = false;
    ended?.();
  });

  return {
    settle: 0.9,
    unravel(share, at) {
      if (at) hand = at;
      resting = at !== null && share < 1;
      const want = Math.min(rows, Math.round(share * rows));
      if (want > out) {
        // Several rows that come out in one frame still leave one after the other.
        const gap = Math.min(0.012, 0.05 / (want - out));
        for (let i = out; i < want; i++) begin[warps + rows - 1 - i] = time + (i - out) * gap;
        tell(warps + rows - want, want - out);
        out = want;
      }
      wake(2.2);
    },
    weave() {
      const start = time + 0.05;
      for (let j = 0; j < rows; j++) {
        // It begins slowly, finds its pace, and takes its time over the last rows.
        const x = j / rows;
        begin[warps + rows + j] = start + seconds * (x + 0.055 * Math.sin(2 * Math.PI * x) * -1);
      }
      tell(warps + rows, rows);
      endsAt = start + seconds + LAY + 0.55;
      wake(seconds + 1.4);
      return new Promise((done) => (ended = done));
    },
    reset,
    destroy() {
      alive = false;
      cancelAnimationFrame(running);
      device.destroy();
    },
  };
}
