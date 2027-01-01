// Runs the test suites: `node test/run.mjs [browsers] [suites]`, such as
// `node test/run.mjs chromium,firefox,webkit type,rich`. Without browsers it runs in Chromium.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const browsers = (process.argv[2] ?? 'chromium').split(',');
const suites = (process.argv[3] ?? 'type,rich,ime,extras,safe,app,more,blocks,docs,home,play,pkg,storm').split(',');
const dir = fileURLToPath(new URL('.', import.meta.url));
let failed = 0;
const run = (file, env = {}) => {
  const r = spawnSync(process.execPath, [dir + file], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 300000,
  });
  const out = (r.stdout + r.stderr).trim();
  const bad = r.status !== 0 || !/bad,? 0\b/.test(out);
  failed += bad;
  console.log(
    bad ? 'FAILED' : 'ok    ',
    env.ENGINE ?? 'node',
    file.replace('.mjs', ''),
    bad
      ? '\n' + out
      : out
          .split('\n')
          .at(-1)
          .replace(/^\w+ \w+ /, ''),
  );
};
if (!process.argv[3]) for (const s of ['engine', 'ai', 'compare', 'convert', 'server']) run(s + '.mjs');
for (const ENGINE of browsers) for (const s of suites) run(s + '.mjs', { ENGINE });
process.exit(failed ? 1 : 0);
