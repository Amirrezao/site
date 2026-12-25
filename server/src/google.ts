/**
 * What real people get. Chrome counts how fast pages are for its visitors, and Google gives the
 * numbers away for free. This is only asked when the server has a key for it.
 */
import type { VisitorMetric, VisitorsView } from '@site/engine/types';

type Ask = (url: string, init?: RequestInit) => Promise<Response>;

interface CruxMetric {
  histogram?: { density?: number }[];
  percentiles?: { p75?: number | string };
}
interface CruxDay {
  year: number;
  month: number;
  day: number;
}
interface CruxAnswer {
  record?: {
    metrics?: Record<string, CruxMetric>;
    collectionPeriod?: { firstDate: CruxDay; lastDate: CruxDay };
  };
}
interface LabAnswer {
  lighthouseResult?: {
    categories?: Record<string, { score?: number | null }>;
    audits?: Record<string, { numericValue?: number }>;
  };
}

const CRUX = 'https://chromeuxreport.googleapis.com/v1/records:queryRecord';
const LAB = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
/** Only these fields come back. The full answer has more than half a megabyte. */
const FIELDS = 'lighthouseResult(categories(performance/score,accessibility/score),audits(largest-contentful-paint/numericValue))';
const METRICS = ['largest_contentful_paint', 'interaction_to_next_paint', 'cumulative_layout_shift'];

const metric = (m: CruxMetric | undefined, scale: number): VisitorMetric | undefined => {
  const value = Number(m?.percentiles?.p75);
  const [good = 0, fair = 0, poor = 0] = (m?.histogram ?? []).map((bin) => bin.density ?? 0);
  return m && Number.isFinite(value) && good + fair + poor > 0 ? { value: value / scale, good, fair, poor } : undefined;
};

const date = ({ year, month, day }: CruxDay): string => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

async function visits(who: { url: string } | { origin: string }, key: string, ask: Ask): Promise<CruxAnswer | null> {
  const answer = await ask(`${CRUX}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...who, formFactor: 'PHONE', metrics: METRICS }),
    signal: AbortSignal.timeout(12_000),
  });
  // 404 is how Google says that too few people visit.
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`Chrome UX Report answered ${answer.status}`);
  return (await answer.json()) as CruxAnswer;
}

async function lab(url: string, key: string, ask: Ask): Promise<VisitorsView['lab']> {
  const query = new URLSearchParams([['url', url], ['strategy', 'mobile'], ['category', 'performance'], ['category', 'accessibility'], ['fields', FIELDS], ['key', key]]);
  const answer = await ask(`${LAB}?${query}`, { signal: AbortSignal.timeout(75_000) });
  if (!answer.ok) throw new Error(`PageSpeed answered ${answer.status}`);
  const { lighthouseResult: found } = (await answer.json()) as LabAnswer;
  const score = (name: string): number | null => {
    const value = found?.categories?.[name]?.score;
    return typeof value === 'number' ? Math.round(value * 100) : null;
  };
  const main = found?.audits?.['largest-contentful-paint']?.numericValue;
  return { speed: score('performance'), access: score('accessibility'), main: typeof main === 'number' ? main / 1000 : null };
}

/** Asks for the page itself first, and for the whole website when the page has too few visitors. */
export async function realVisitors(url: string, key: string, ask: Ask = fetch): Promise<VisitorsView> {
  const field = async (): Promise<Partial<VisitorsView>> => {
    const page = await visits({ url }, key, ask);
    const found = page ?? (await visits({ origin: new URL(url).origin }, key, ask));
    const metrics = found?.record?.metrics;
    if (!metrics) return { state: 'none' };
    const [main, answer, shift] = [metric(metrics.largest_contentful_paint, 1000), metric(metrics.interaction_to_next_paint, 1), metric(metrics.cumulative_layout_shift, 1)];
    const period = found.record?.collectionPeriod;
    return {
      state: main || answer || shift ? 'found' : 'none',
      scope: page ? 'page' : 'website',
      ...(period ? { from: date(period.firstDate), to: date(period.lastDate) } : {}),
      ...(main ? { main } : {}), ...(answer ? { answer } : {}), ...(shift ? { shift } : {}),
    };
  };
  // Either half may fail without taking the other one down.
  const [people, second] = await Promise.allSettled([field(), lab(url, key, ask)]);
  if (people.status === 'rejected' && second.status === 'rejected') throw people.reason;
  return {
    state: 'none',
    ...(people.status === 'fulfilled' ? people.value : {}),
    ...(second.status === 'fulfilled' ? { lab: second.value } : {}),
  };
}
