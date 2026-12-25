/** Bundles the in-page probe into a string the engine can hand to any browser. */
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** probe: everything, for a page under review. live: the light half, for the page people may break. film: writes down what changes. */
const bundles = { probe: 'PROBE', live: 'LIVE', film: 'RECORDER' };

await mkdir(resolve(here, 'src/generated'), { recursive: true });
for (const [name, constant] of Object.entries(bundles)) {
  const { outputFiles } = await build({
    entryPoints: [resolve(here, `src/probe/${name === 'probe' ? 'index' : name}.ts`)],
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    minify: true,
    legalComments: 'none',
    write: false,
  });
  const code = outputFiles[0].text;
  await writeFile(
    resolve(here, `src/generated/${name}.ts`),
    `// Made by build-probe.mjs. Do not edit.\nexport const ${constant} = ${JSON.stringify(code)};\n`,
  );
  // The bookmark loads the full probe as a file of its own, straight from the website.
  if (name === 'probe') {
    await writeFile(resolve(here, 'src/generated/bookmark-probe.js'), `/*! Includes axe-core. Copyright (c) 2015-2026 Deque Systems, Inc. MPL-2.0: https://github.com/dequelabs/axe-core */\n${code}`);
  }
  console.log(`${name}: ${(code.length / 1024).toFixed(0)} KB`);
}
