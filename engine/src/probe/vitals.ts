import { boxOf, pathOf } from './dom';
import type { Vitals } from './contract';

interface PaintEntry extends PerformanceEntry {
  startTime: number;
  element: Element | null;
  url: string;
}

interface ShiftEntry extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

function buffered<T extends PerformanceEntry>(type: string): Promise<T[]> {
  return new Promise((resolve) => {
    const seen: T[] = [];
    try {
      const watcher = new PerformanceObserver((list) => seen.push(...(list.getEntries() as T[])));
      watcher.observe({ type, buffered: true });
      setTimeout(() => {
        seen.push(...(watcher.takeRecords() as T[]));
        watcher.disconnect();
        resolve(seen);
      }, 60);
    } catch {
      resolve(seen);
    }
  });
}

/** The worst burst of layout shifts, grouped into windows the way browsers report CLS. */
function worstShift(entries: ShiftEntry[]): number {
  let worst = 0;
  let sum = 0;
  let first = 0;
  let last = 0;
  for (const e of entries) {
    if (e.hadRecentInput) continue;
    if (sum && e.startTime - last < 1000 && e.startTime - first < 5000) sum += e.value;
    else {
      sum = e.value;
      first = e.startTime;
    }
    last = e.startTime;
    worst = Math.max(worst, sum);
  }
  return Math.round(worst * 1000) / 1000;
}

export async function vitals(): Promise<Vitals> {
  const [paints, shifts] = await Promise.all([
    buffered<PaintEntry>('largest-contentful-paint'),
    buffered<ShiftEntry>('layout-shift'),
  ]);
  const last = paints.at(-1);
  const el = last?.element ?? null;
  const blocking = (performance.getEntriesByType('resource') as (PerformanceResourceTiming & { renderBlockingStatus?: string })[])
    .filter((r) => r.renderBlockingStatus === 'blocking')
    .map((r) => ({ url: r.name, kind: r.initiatorType }));
  return {
    main: Math.round(last?.startTime ?? performance.now()),
    mainPath: el ? pathOf(el) : '',
    mainBox: el ? boxOf(el) : null,
    mainUrl: last?.url ?? '',
    shift: worstShift(shifts),
    blocking,
  };
}
