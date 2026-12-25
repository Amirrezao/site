import type { LiveRule } from '@site/engine/probe';
import type { Report } from '@site/engine/types';
import samples from '../generated/samples.json';
import { server } from '../config';
import { KINDS, SPOTS } from '../table/table';
import type { Play } from '../table/play';
import { askForReview, getReport } from './live';

/**
 * What this page can do, offered to assistants that work in the browser (WebMCP). Chrome is
 * still trying the standard out, so all of it is optional: without it nothing changes for anybody.
 */
interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
  execute(input: Record<string, unknown>): Promise<unknown>;
}

interface ModelContext {
  registerTool(tool: Tool): Promise<void> | void;
}

const object = (properties: object = {}, required: string[] = []): object => ({ type: 'object', properties, required, additionalProperties: false });

/** A report in a few lines: enough to talk about it, without the pictures and the places. */
const brief = (report: Report): object => ({
  website: report.host,
  summary: report.summary,
  score: { asFound: report.score.before, repaired: report.score.after },
  ...(report.errands ? { screensToScroll: Object.fromEntries(report.errands.before.map((e, i) => [e.name, { asFound: e.found === 'here' ? e.screens : e.found, repaired: report.errands!.after[i]?.screens ?? null }])) } : {}),
  ...(report.stretch ? { roomForLongerWords: { asFound: `${report.stretch.before.words.holds}%`, repaired: `${report.stretch.after.words.holds}%` } } : {}),
  ...(report.fitting ? { secondFitting: Object.fromEntries((['out', 'in', 'new', 'lost'] as const).map((state) => [state, report.fitting!.pins.filter((p) => p.state === state).map((p) => p.title)])) } : {}),
  findings: report.findings.map((f) => ({
    title: f.title,
    kind: f.by === 'check' ? 'measured' : 'opinion',
    state: f.state === 'advice' ? 'needs the owner' : 'repaired on the page',
    ...(f.measure ? { measure: f.measure.label, before: f.measure.before, after: f.measure.after ?? null, unit: f.measure.unit } : {}),
    advice: f.fix.note,
  })),
});

export function offerTools(table: Play, sampleReport: (id: string) => Promise<Report>): void {
  const context = (document as Document & { modelContext?: ModelContext }).modelContext;
  if (!context?.registerTool) return;
  const parts = Object.fromEntries(KINDS.map((kind) => [SPOTS[kind].name, kind])) as Record<string, LiveRule>;
  const tools: Tool[] = [
    {
      name: 'break_the_shop',
      description: 'Breaks parts of the small made-up shop on this page. The page measures the damage, repairs it and measures again. Returns the values before and after.',
      inputSchema: object({ parts: { type: 'array', minItems: 1, items: { type: 'string', enum: Object.keys(parts) } } }, ['parts']),
      execute: async ({ parts: chosen }) => table.breakFor([...new Set((chosen as string[]).map((name) => parts[name]).filter((kind) => kind !== undefined))]),
    },
    {
      name: 'read_sample_report',
      description: 'Returns the finished review of one of the made-up shops: scores, every finding with its measurements, and what was repaired.',
      inputSchema: object({ shop: { type: 'string', enum: samples.map((s) => s.name) } }, ['shop']),
      annotations: { readOnlyHint: true },
      execute: async ({ shop }) => brief(await sampleReport(samples.find((s) => s.name === shop)!.id)),
    },
  ];
  if (server) {
    tools.push({
      name: 'review_website',
      description: 'Reviews a public website: measures it on a phone, tries repairs on the page and measures again. Takes about a minute. Every visitor has two reviews a day.',
      inputSchema: object({ url: { type: 'string', description: 'The address of the page, such as yourshop.com' } }, ['url']),
      annotations: { untrustedContentHint: true },
      execute: async ({ url }) => {
        const ticket = await askForReview(String(url));
        for (let i = 0; i < 90; i++) {
          const report = await getReport(ticket.id).catch(() => null);
          if (report) return { report: `${location.href.split('#')[0]}#r-${ticket.id}`, ...brief(report) };
          await new Promise((r) => setTimeout(r, 2000));
        }
        return { state: 'still running', follow: `${location.href.split('#')[0]}#live-${ticket.id}` };
      },
    });
  }
  for (const tool of tools) void Promise.resolve(context.registerTool(tool)).catch(() => undefined);
}
