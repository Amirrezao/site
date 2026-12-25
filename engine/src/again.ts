/**
 * The second fitting. The same page is measured again some time later, and every pin of the first
 * report is looked for: is it out, is it still in, or is the whole place gone?
 */
import { RULES } from './rules';
import type { Finding, FittingPin, FittingView, Report } from './types';

const measured = (report: Report): Finding[] => report.findings.filter((f) => f.by === 'check');

/** The words that have to be looked for on the next visit. */
export const wordsToFind = (then: Report): string[] => [...new Set(measured(then).flatMap((f) => f.about ?? []))];

const valueOf = (f: Finding | undefined): number | undefined => f?.measure?.before;

/** Holds today against the earlier report. `still` tells which of its words are on the page today. */
export function compareReports(then: Report, now: Pick<Report, 'findings' | 'score' | 'speed'>, still: Record<string, boolean>): FittingView {
  const [was, is] = [measured(then), now.findings.filter((f) => f.by === 'check')];
  const pins: FittingPin[] = was.map((f) => {
    const today = is.find((x) => x.rule === f.rule);
    const about = f.about ?? [];
    // Nobody may call something repaired when the words it was about have disappeared.
    const gone = about.length > 0 && about.every((text) => !still[text]);
    const spec = f.measure ?? today?.measure;
    const [a, b] = [valueOf(f), valueOf(today)];
    return {
      rule: f.rule,
      title: f.title,
      state: today ? 'in' : gone ? 'lost' : 'out',
      weight: f.weight,
      places: { then: f.count, now: today?.count ?? 0 },
      ...(spec ? { measure: { label: spec.label, unit: spec.unit, better: spec.better, ...(a === undefined ? {} : { then: a }), ...(b === undefined ? {} : { now: b }) } } : {}),
    };
  });
  for (const f of is) {
    if (was.some((x) => x.rule === f.rule)) continue;
    const value = valueOf(f);
    pins.push({
      rule: f.rule,
      title: RULES[f.rule]?.title(f.count) ?? f.title,
      state: 'new',
      weight: f.weight,
      places: { then: 0, now: f.count },
      ...(f.measure ? { measure: { label: f.measure.label, unit: f.measure.unit, better: f.measure.better, ...(value === undefined ? {} : { now: value }) } } : {}),
    });
  }
  return {
    then: { id: then.id, createdAt: then.createdAt },
    pins,
    score: { then: then.score.before, now: now.score.before },
    bytes: { then: then.speed.before.bytes, now: now.speed.before.bytes },
    main: { then: then.speed.before.main, now: now.speed.before.main },
  };
}
