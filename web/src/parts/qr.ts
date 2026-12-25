/**
 * QR codes, written from the standard: bytes, error correction M, sizes 1 to 6.
 * That is enough for any web address of up to 106 characters.
 */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

/** For every size: spare bytes in a block, the number of blocks, the bytes of data in each of them. */
const BLOCKS = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]] as const;

/** The spare bytes a reader uses to put a dirty or folded code together again. */
function spare(data: Uint8Array, amount: number): Uint8Array {
  let made = [1];
  for (let i = 0; i < amount; i++) {
    const next = [...made, 0];
    for (let j = 0; j < made.length; j++) next[j + 1]! ^= times(made[j]!, EXP[i]!);
    made = next;
  }
  const rest = new Uint8Array(data.length + amount);
  rest.set(data);
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]!;
    if (lead) for (let j = 0; j <= amount; j++) rest[i + j]! ^= times(made[j]!, lead);
  }
  return rest.slice(data.length);
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** How hard a pattern is to read: long runs, blocks, shapes that look like a corner, too much of one colour. */
function trouble(grid: boolean[][]): number {
  const n = grid.length;
  let sum = 0;
  const lines = [...grid, ...grid.map((_, x) => grid.map((row) => row[x]!))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++;
      else {
        if (run > 4) sum += run - 2;
        run = 1;
      }
    }
    const text = line.map((v) => (v ? '1' : '0')).join('');
    for (const corner of ['10111010000', '00001011101']) for (let at = text.indexOf(corner); at >= 0; at = text.indexOf(corner, at + 1)) sum += 40;
  }
  for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) {
    const v = grid[y]![x];
    if (v === grid[y - 1]![x] && v === grid[y]![x - 1] && v === grid[y - 1]![x - 1]) sum += 3;
  }
  const dark = grid.flat().filter(Boolean).length / (n * n);
  return sum + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
}

/** Rows of dark and light squares, or nothing when the text is too long. */
export function qr(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const size = BLOCKS.findIndex(([, blocks, each]) => blocks * each - 2 >= bytes.length) + 1;
  if (!size) return null;
  const [extra, blocks, each] = BLOCKS[size - 1]!;

  const data = new Uint8Array(blocks * each);
  let at = 0;
  const put = (value: number, bits: number): void => {
    for (let i = bits - 1; i >= 0; i--, at++) if ((value >> i) & 1) data[at >> 3]! |= 128 >> (at & 7);
  };
  put(4, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  for (let i = (at + 4) >> 3, pad = 0xec; i < data.length; i++, pad ^= 0xfd) data[i] = pad;

  const parts = Array.from({ length: blocks }, (_, b) => data.subarray(b * each, (b + 1) * each));
  const spares = parts.map((p) => spare(p, extra));
  const stream: number[] = [];
  for (let i = 0; i < each; i++) for (const p of parts) stream.push(p[i]!);
  for (let i = 0; i < extra; i++) for (const p of spares) stream.push(p[i]!);

  const n = 17 + size * 4;
  const grid: (boolean | null)[][] = Array.from({ length: n }, () => Array<boolean | null>(n).fill(null));
  const set = (x: number, y: number, dark: boolean): void => {
    if (x >= 0 && y >= 0 && x < n && y < n) grid[y]![x] = dark;
  };
  const rings = (cx: number, cy: number, reach: number, light: number[]): void => {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) set(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };
  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) rings(x, y, 4, [2, 4]);
  if (size > 1) rings(n - 7, n - 7, 2, [1]);

  /** Fifteen bits, twice, that tell a reader which mask was used. */
  const label = (mask: number): void => {
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i: number): boolean => ((bits >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  label(0);

  const free = grid.map((row) => row.map((v) => v === null));
  let bit = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) for (const x of [right, right - 1]) {
      const y = ((right + 1) & 2) === 0 ? n - 1 - step : step;
      if (!free[y]![x]) continue;
      grid[y]![x] = ((stream[bit >> 3] ?? 0) & (128 >> (bit & 7))) !== 0;
      bit++;
    }
  }

  let best: { grid: boolean[][]; sum: number } | null = null;
  const plain = grid.map((row) => row.map(Boolean));
  for (const [mask, turns] of MASKS.entries()) {
    label(mask);
    const tried = plain.map((row, y) => row.map((v, x) => (free[y]![x] ? v !== turns(x, y) : grid[y]![x]!)));
    const sum = trouble(tried);
    if (!best || sum < best.sum) best = { grid: tried, sum };
  }
  return best!.grid;
}

/** The dark squares as one path, one unit for each square. */
export const qrPath = (grid: boolean[][]): string =>
  grid.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
