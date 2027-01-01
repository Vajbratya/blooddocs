// The editor served by `node server.js`, with a model behind it, and the dialog that connects one.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { engine, open, srv } from './harness.mjs';

let ok = 0;
let bad = 0;
const T = (name, good, info = '') => {
  if (good) return ok++;
  bad++;
  console.log('FAIL', name, String(info).slice(0, 500));
};
const wait = (t) => new Promise((r) => setTimeout(r, t));

// A small service that speaks the Chat Completions format.
const seen = [];
const service = http
  .createServer(async (q, r) => {
    r.setHeader('access-control-allow-origin', '*');
    r.setHeader('access-control-allow-headers', '*');
    if (q.method === 'OPTIONS') return r.end();
    if (q.url.endsWith('/models'))
      return r
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ data: [{ id: 'small-1' }, { id: 'big-1' }] }));
    let body = '';
    for await (const c of q) body += c;
    seen.push({ key: q.headers.authorization, body: JSON.parse(body) });
    if (q.headers.authorization === 'Bearer wrong')
      return r
        .writeHead(401, { 'content-type': 'application/json' })
        .end(JSON.stringify({ error: { message: 'That key is not valid' } }));
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const content of ['Hello ', 'from ', 'a **model**.']) {
      r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`);
      await wait(15);
    }
    r.end('data: [DONE]\n\n');
  })
  .listen(0);
const url = `http://127.0.0.1:${service.address().port}/v1`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blooddocs-'));
const start = (env) =>
  new Promise((f) => {
    const s = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url)), '0', dir], {
      env: { ...process.env, ...env },
    });
    s.stderr.on('data', (x) => console.log('SERVER', String(x)));
    s.stdout.on('data', (x) => {
      const m = /localhost:(\d+)/.exec(x);
      if (m) f({ s, home: `http://localhost:${m[1]}`, port: +m[1] });
    });
  });
const ask = async (p, words) => {
  await p.click('#act-more');
  await p.click('.menu >> text=Ask AI');
  await p.fill('#bubble-in', words);
  await p.click('.bubble >> text=Write here');
};

// With a model from the environment
let { s, home, port } = await start({ AI_URL: url, AI_KEY: 'secret-key', AI_MODEL: 'big-1' });
const { b, p, c } = await open('/test/page.html');
await p.goto(home + '/#p-first1');
await p.waitForFunction('window.blooddocs');
await p.keyboard.type('Before');
await p.keyboard.press('Enter');
await ask(p, 'say hello');
await p
  .waitForFunction(() => blooddocs.editor.getMarkdown().includes('**model**'), null, { timeout: 5000 })
  .catch(() => {});
const md = (x) => x.evaluate(() => blooddocs.editor.getMarkdown());
T('writes with the model of the server', (await md(p)) === 'Before\n\nHello from a **model**.', await md(p));
T(
  'the server adds the key',
  seen.at(-1).key === 'Bearer secret-key' && seen.at(-1).body.model === 'big-1',
  JSON.stringify(seen.at(-1)).slice(0, 200),
);
const all = await p.evaluate(async () => (await (await fetch('/')).text()) + JSON.stringify(window.blooddocsHome));
T('the page never sees the key', !all.includes('secret-key'));
await p.click('#act-authors');
await wait(200);
T(
  'signed with the name of the model',
  /big-1 \d+/.test(await p.locator('#here').textContent()),
  await p.locator('#here').textContent(),
);

// Someone else on the same address, and what is left on disk
const c2 = await b.newContext();
const q = await c2.newPage();
await q.goto(home + '/#p-first1');
await q.waitForFunction('window.blooddocs');
await q.waitForFunction(() => blooddocs.editor.getMarkdown().includes('Before'), null, { timeout: 5000 }).catch(() => {});
T('another browser gets the document', (await md(q)) === (await md(p)), await md(q));
await q.click('.rb-page p');
await q.keyboard.press('Home');
await q.keyboard.type('Right ');
await wait(300);
T('and its words arrive live', (await md(p)).startsWith('Right Before'), await md(p));
await wait(800);
T('kept in a file', fs.existsSync(path.join(dir, 'p-first1.blooddocs')), fs.readdirSync(dir).join());

// What the server refuses
const raw = (path, headers = {}, method = 'GET') =>
  new Promise((f) =>
    http
      .request({ port, host: '127.0.0.1', path, method, headers: { host: `localhost:${port}`, ...headers } }, (r) => {
        r.resume();
        f(r.statusCode);
      })
      .on('error', () => f(0))
      .end(method === 'POST' ? '{}' : undefined),
  );
T(
  'files outside the page',
  (await raw('/../package.json')) === 404 &&
    (await raw('/..%2f..%2fetc/passwd')) === 404 &&
    (await raw('/../server.js')) === 404,
  [await raw('/../package.json'), await raw('/../server.js')],
);
T('pages of other sites', (await raw('/ai', { origin: 'https://evil.example' }, 'POST')) === 403);
T('other names for this computer', (await raw('/', { host: 'evil.example' })) === 403);
const refused = await new Promise((f) => {
  const r = http.request({
    port,
    host: '127.0.0.1',
    path: '/live/p-first1',
    headers: {
      host: `localhost:${port}`,
      origin: 'https://evil.example',
      connection: 'Upgrade',
      upgrade: 'websocket',
      'sec-websocket-version': 13,
      'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
    },
  });
  r.on('response', (x) => f(x.statusCode));
  r.on('upgrade', () => f('open'));
  r.on('error', () => f(0));
  r.end();
});
T('live edits from other sites', refused === 403, refused);
await c2.close();
s.kill();

// Without one, the reader connects a model
({ s, home, port } = await start({ AI_URL: '', AI_KEY: '', AI_MODEL: '' }));
await p.goto(home + '/#p-second2');
await p.waitForFunction('window.blooddocs');
await p.keyboard.press('Control+j');
T('asks for a model', await p.locator('#model[open]').isVisible());
await p.fill('#model input[type=url]', url);
await p.fill('#model input[type=password]', 'wrong');
await p.fill('#model input[list]', 'small-1');
await p.click('#model >> text=Use this model');
await p
  .waitForFunction(() => /not valid/.test(document.querySelector('#model [role=status]')?.textContent), null, {
    timeout: 4000,
  })
  .catch(() => {});
T(
  'says why it failed',
  /That key is not valid/.test(await p.locator('#model [role=status]').textContent()),
  await p.locator('#model [role=status]').textContent(),
);
await p.fill('#model input[type=password]', 'mine');
await wait(400);
T(
  'lists the models',
  (await p.locator('#model-names option').count()) === 2,
  await p.locator('#model-names option').count(),
);
await p.screenshot({ path: path.join(os.tmpdir(), 'blooddocs-model.png') });
await p.click('#model >> text=Use this model');
await p.waitForSelector('#model', { state: 'detached', timeout: 5000 }).catch(() => {});
T(
  'connected',
  (await p.locator('#model').count()) === 0 && /small-1 is ready/.test(await p.locator('#toast').textContent()),
  await p.locator('#toast').textContent(),
);
await p.click('.rb-page');
await ask(p, 'say hello');
await p
  .waitForFunction(() => blooddocs.editor.getMarkdown().includes('**model**'), null, { timeout: 5000 })
  .catch(() => {});
T(
  'writes with the model of the reader',
  (await md(p)) === 'Hello from a **model**.' && seen.at(-1).key === 'Bearer mine',
  await md(p),
);
await p.reload();
await p.waitForFunction('window.blooddocs');
await p.click('#act-more');
T('remembers it', (await p.locator('.menu').textContent()).includes('small-1'), await p.locator('.menu').textContent());
await p.click('.menu >> text=AI model');
await p.click('#model >> text=Remove');
T('and forgets it', (await p.evaluate(() => localStorage.getItem('blooddocs.model'))) === null);
s.kill();
console.log(engine, 'home ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
service.close();
srv.close();
fs.rmSync(dir, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
