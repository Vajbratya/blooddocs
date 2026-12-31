// Serves the repository and opens pages in a real browser. ENGINE=firefox or ENGINE=webkit runs the
// same tests there.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright';

export const engine = process.env.ENGINE || 'chromium';
const root = fileURLToPath(new URL('..', import.meta.url));
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.txt': 'text/plain',
  '.json': 'application/json',
};

export const srv = http
  .createServer((q, r) => {
    const file = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    fs.readFile(file, (e, body) => {
      if (e) return r.writeHead(404).end();
      r.writeHead(200, {
        'content-type': types[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      }).end(body);
    });
  })
  .listen(0);
export const base = 'http://127.0.0.1:' + srv.address().port;

/** Opens an address in a new browser. Errors of the page are printed and kept in `p.errs`. */
export async function open(url, options = {}) {
  const { args = [], ...more } = options;
  const b = await playwright[engine].launch(engine === 'chromium' ? { args } : {});
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, ...more });
  const p = await c.newPage();
  p.errs = [];
  p.on('pageerror', (e) => {
    p.errs.push(String(e));
    console.log('PAGE ERROR', e.stack ?? String(e));
  });
  p.on('console', (m) => {
    if (m.type() === 'error') console.log('ERROR', m.text().slice(0, 300));
  });
  await p.goto(base + url);
  return { b, p, c };
}
