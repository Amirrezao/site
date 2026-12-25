/** The repairs of a report as one message, for a person or a tool that writes the code of the page. */
import type { Finding, Report } from './types';
import { show } from './units';

export const measured = (report: Report): Finding[] => report.findings.filter((f) => f.by === 'check');
export const isReady = (f: Finding): boolean => f.state !== 'advice';

export function order(report: Report): string {
  const [ready, open] = [measured(report).filter(isReady), measured(report).filter((f) => !isReady(f))];
  const line = (f: Finding, i: number): string => {
    const m = f.measure;
    const numbers = m ? ` ${m.label}: ${show(m.before, m.unit)}${m.after === undefined ? '' : `, and ${show(m.after, m.unit)} with the repair`}.` : '';
    const where = f.about?.length ? `\n   Where: ${f.about.slice(0, 6).map((t) => `“${t}”`).join(', ')}` : '';
    const code = f.fix.code && f.fix.kind !== 'css' ? `\n\n   \`\`\`html\n${f.fix.code.replace(/^/gm, '   ')}\n   \`\`\`\n` : '';
    return `${i + 1}. ${f.title}.${numbers}\n   ${f.fix.note}${where}${code}`;
  };
  return `Bring these repairs into the source code of ${report.url}

They were tried on the page in a real browser and measured again. The page scored ${report.score.before} of 100 as it was found, and ${report.score.after} with all of them in place.

${ready.map(line).join('\n')}
${report.css ? `
This CSS was on the page when the new numbers were measured:

\`\`\`css
${report.css}
\`\`\`
` : ''}
How to go about it:
- Find where the project keeps each style and change the value there. Don't paste the CSS at the end of a file.
- Save the pictures again at the size they are shown, as WebP or AVIF, with a width and a height.
- Change nothing that is not on the list, and don't redesign anything. If a repair breaks something else, take it back and say so.
- Measure every number again when you are done, on a screen 390 pixels wide, and tell me which ones you couldn't reach.
${open.length ? `\nLeave these alone and ask me about them:\n${open.map((f) => `- ${f.title}. ${f.fix.note}`).join('\n')}\n` : ''}`;
}
