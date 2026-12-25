/** How a thread leaves the cloth. Both looms follow it, and threads.wgsl has the same numbers. Pixels and seconds. */
export const FAST = 3400;
export const GAIN = 11000;
const RAMP = FAST / GAIN;
const SLOW = 0.5 * GAIN * RAMP * RAMP;

/** It slides faster and faster, up to a limit. */
export const slid = (since: number): number => (since < RAMP ? 0.5 * GAIN * since * since : SLOW + FAST * (since - RAMP));
/** And how long it takes to get so far. */
const timeFor = (far: number): number => (far < SLOW ? Math.sqrt((2 * far) / GAIN) : RAMP + (far - SLOW) / FAST);

/** So many rows are always between the fingers. */
const HELD = 6;

/**
 * Nothing slips through the hand before something else has got there. `left` says when each row left the cloth,
 * and is changed for the rows that have to wait. The rows from `first` on are out, and the first one was the last to go.
 * Returns how many rows it looked at.
 */
export function hold(left: { [row: number]: number }, first: number, rows: number, time: number, wayFrom: (row: number) => number): number {
  let row = first;
  for (let kept = 0; row < rows && kept < HELD; row++) {
    const there = time - timeFor(wayFrom(row) + 16 + 9 * (row % 4));
    // This one is still on its way.
    if (left[row]! > there) continue;
    left[row] = there;
    kept++;
  }
  return row - first;
}
