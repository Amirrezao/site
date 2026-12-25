import { crc32 as nodeCrc, inflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { order } from '@site/engine/order';
import type { Report } from '@site/engine/types';
import { envelope, folderFor, numbersTest, weekly } from '../src/parts/envelope';
import { qr, qrPath } from '../src/parts/qr';
import { crc32, zip } from '../src/parts/zip';

const sample = (id: string): Report => JSON.parse(readFileSync(new URL(`../public/samples/${id}/report.json`, import.meta.url), 'utf8')) as Report;

/** Opens a zip file the way any program would: from the list at its end. */
async function unzip(file: Blob): Promise<Record<string, string>> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let at = bytes.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    const [crc, packed, size, title, start] = [bytes.readUInt32LE(at + 16), bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 24), bytes.readUInt16LE(at + 28), bytes.readUInt32LE(at + 42)];
    const name = bytes.subarray(at + 46, at + 46 + title).toString();
    const from = start + 30 + bytes.readUInt16LE(start + 26);
    const text = inflateRawSync(bytes.subarray(from, from + packed));
    expect(text.length).toBe(size);
    expect(nodeCrc(text)).toBe(crc);
    out[name] = text.toString();
    at += 46 + title;
  }
  return out;
}

describe('a zip file', () => {
  it('can be opened again', async () => {
    const papers = [{ name: 'a.txt', text: 'hello '.repeat(500) }, { name: 'größe.md', text: 'Grüße, ünïcode ✂' }, { name: 'empty.css', text: '' }];
    expect(await unzip(await zip(papers))).toEqual(Object.fromEntries(papers.map((p) => [p.name, p.text])));
  });

  it('counts the same check as everybody else', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32(bytes)).toBe(0xcbf43926);
  });
});

describe('the envelope for a developer', () => {
  for (const id of ['lupo', 'fern', 'northside']) {
    it(`holds the repairs of ${id} and a test for its numbers`, () => {
      const report = sample(id);
      const papers = Object.fromEntries(envelope(report).map((p) => [p.name, p.text]));
      expect(papers['repairs.css']!.trim()).toBe(report.css.trim());
      for (const f of report.findings.filter((x) => x.by === 'check')) expect(papers['issue.md']).toContain(f.title);
      expect(JSON.parse(papers['report.json']!)).toMatchObject({ id });
      // The skill has to be called like the folder it lies in, or coding tools leave it out.
      const [, name, about] = /^---\nname: (.*)\ndescription: (.*)\n---\n/.exec(papers['SKILL.md']!)!;
      expect(name).toBe(folderFor(report));
      expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(about!.length).toBeLessThan(1024);
      const code = numbersTest(report);
      expect(code.match(/ {2}test\('/g)!.length).toBeGreaterThan(5);
      expect(code).not.toMatch(/undefined|NaN|\[object/);
    });
  }
});

describe('the order for a coding tool', () => {
  it('names every repair with its numbers, and what has to stay as it is', () => {
    const report = sample('lupo');
    const text = order(report);
    for (const f of report.findings.filter((x) => x.by === 'check')) expect(text).toContain(f.title);
    expect(text).toContain(report.css);
    expect(text).toContain('Bring these repairs into the source code of http://trattoria-lupo.example/');
    expect(text).not.toMatch(/undefined|NaN|\[object/);
  });

  it('fits a folder name to any address', () => {
    const report = { ...sample('lupo'), host: `${'very-long-'.repeat(9)}.Example.co.uk` };
    expect(folderFor(report)).toMatch(/^repairs-very-long-[a-z-]*[a-z]$/);
    expect(folderFor(report).length).toBeLessThanOrEqual(64);
  });

  it('comes with a check for every Monday', () => {
    const text = weekly(sample('fern'));
    expect(text).toMatch(/uses: \S+\/\S+@main/);
    expect(text).toMatch(/least: \d\d\n/);
  });
});

describe('a QR code', () => {
  it('is drawn like the standard says', () => {
    // Read back once with an independent reader, and kept here so it stays that way.
    const rows = qr('SITE')!.map((row) => row.map((v) => (v ? '#' : '.')).join(''));
    expect(rows).toHaveLength(21);
    expect(rows[0]!.startsWith('#######.')).toBe(true);
    expect(rows.slice(0, 7).map((r) => r.slice(0, 7))).toEqual(['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######']);
    expect(rows[6]!.slice(7, 14)).toBe('.#.#.#.');
  });

  it('grows with the text and says no when it gets too long', () => {
    expect(qr('https://amirrezao.github.io/site/')).toHaveLength(29);
    expect(qr('x'.repeat(106))).toHaveLength(41);
    expect(qr('x'.repeat(107))).toBeNull();
  });

  it('becomes one path', () => {
    expect(qrPath([[true, false], [false, true]])).toBe('M0 0h1v1h-1zM1 1h1v1h-1z');
  });
});
