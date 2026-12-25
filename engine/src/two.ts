/**
 * What two people at one table can tell each other: where they point, what they move, and a stamp.
 * There is no way to write a word in it, so nobody can be bothered by a stranger with a link.
 */
export const STAMPS = ['Do this first', 'Love it', 'Why?', 'Leave it'] as const;

export type Word =
  /** A place on the report, and how far across and down it. */
  | { t: 'at'; p: string; x: number; y: number }
  | { t: 'off' }
  /** Something on the report was moved or opened. Both have the same report, so a number is enough to find it. */
  | { t: 'set'; k: 'input' | 'details' | 'button' | 'frame'; n: number; v: string }
  | { t: 'stamp'; p: string; x: number; y: number; s: number };

/** What the table itself says. */
export type TableNews = { t: 'seat'; ms: number; both: boolean } | { t: 'came' } | { t: 'left' } | { t: 'over' };

/** Ten letters and digits, without the ones that look alike. */
export const TABLE_CODE = /^[a-hjkmnp-z2-9]{10}$/;

const share = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > -0.5 && value < 1.5 ? Math.round(value * 1e4) / 1e4 : null;

/** Lets through what belongs here, and nothing else. Whatever comes out was built from scratch. */
export function readWord(text: string): Word | null {
  if (text.length > 240) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as typeof raw;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  if (raw.t === 'off') return { t: 'off' };
  if (raw.t === 'set') {
    const { k, n, v } = raw;
    return (k === 'input' || k === 'details' || k === 'button' || k === 'frame') && Number.isInteger(n) && (n as number) >= 0 && (n as number) < 500 && typeof v === 'string' && /^[\w.-]{0,24}$/.test(v)
      ? { t: 'set', k, n: n as number, v }
      : null;
  }
  const [x, y] = [share(raw.x), share(raw.y)];
  if (typeof raw.p !== 'string' || !/^[a-z]+:[\w-]{1,60}$/.test(raw.p) || x === null || y === null) return null;
  if (raw.t === 'at') return { t: 'at', p: raw.p, x, y };
  if (raw.t === 'stamp' && Number.isInteger(raw.s) && STAMPS[raw.s as number]) return { t: 'stamp', p: raw.p, x, y, s: raw.s as number };
  return null;
}
