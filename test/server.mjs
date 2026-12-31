// The server on its own: who gets in, what a broken or hostile client can do, and what is on disk.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { serve } from '../server.js';
import { Doc } from '../web/rubric.js';

let ok = 0;
let bad = 0;
const T = (name, good, info = '') => {
  if (good) return ok++;
  bad++;
  console.log('FAIL', name, JSON.stringify(info)?.slice(0, 400));
};
const wait = (t) => new Promise((r) => setTimeout(r, t));
/** Waits until something is so, and gives up after five seconds. */
const until = async (f) => {
  for (let i = 0; i < 250; i++) {
    if (f()) return true;
    await wait(20);
  }
  return !!f();
};
const quiet = console.error;
const errors = [];
console.error = (...a) => errors.push(a.join(' '));
const engine = await WebAssembly.compile(fs.readFileSync(new URL('../web/rubric.wasm', import.meta.url)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rubric-'));
const frame = (kind, bytes) => new Uint8Array([kind, ...bytes]);
let s = await serve({ port: 0, dir });
/** A client that keeps a document and says how its connection ended. */
const join = (name, { headers = {}, author = 1 + Math.floor(Math.random() * 1e6) } = {}) =>
  new Promise((f) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}/${name}`, { headers });
    ws.binaryType = 'arraybuffer';
    const me = { ws, doc: new Doc(engine, author), here: [], open: false, closed: null };
    me.say = (kind, bytes) => ws.send(frame(kind, bytes));
    me.write = (text) => {
      const v = me.doc.have();
      me.doc.select(0, me.doc.info(0).length);
      me.doc.insert(text);
      me.say(2, me.doc.missing(v));
    };
    me.text = () => me.doc.export('text');
    ws.on('open', () => {
      me.open = true;
      me.say(1, new Uint8Array(Uint32Array.from(me.doc.have()).buffer));
      f(me);
    });
    ws.on('message', (m) => {
      const b = new Uint8Array(m);
      if (b[0] === 2) me.doc.apply(b.slice(1));
      if (b[0] === 3) me.here.push(JSON.parse(new TextDecoder().decode(b.slice(1))));
    });
    ws.on('close', (code) => {
      me.closed = code;
      f(me);
    });
    ws.on('error', () => f(me));
  });

// ── who gets in ───────────────────────────────────────────────────────────────────────────

T('a page of another site is refused', !(await join('plan', { headers: { origin: 'https://evil.example' } })).open);
T('a page on this computer gets in', (await join('plan', { headers: { origin: 'http://localhost:3000' } })).open);
T('names that are paths are refused', !(await join('..%2f..%2fetc')).open);

// ── a hostile client ──────────────────────────────────────────────────────────────────────

const ana = await join('plan');
const bia = await join('plan');
ana.write('hello');
await until(() => bia.text() === 'hello');
const eve = await join('plan');
eve.say(2, [1, 1, 7, 0, 1, 64, 0, 0, 0, 0, 1, 97]);
eve.say(3, new TextEncoder().encode(JSON.stringify({ id: 'eve', name: { a: 1 }, pin: [1], el: {}, constructor: 1 })));
const odd = await join('plan');
odd.say(3, new TextEncoder().encode('not json'));
odd.say(9, [1, 2, 3]);
odd.ws.send(new Uint8Array(0));
T('bad edits end that connection', await until(() => eve.closed === 1008), eve.closed);
await wait(100);
T('and nobody else notices', ana.closed === null && bia.closed === null && bia.text() === 'hello', bia.text());
T(
  'people are a name, a colour and a caret',
  ana.here.every(
    (h) => Object.keys(h).every((k) => ['id', 'name', 'color', 'pin'].includes(k)) && !(h.pin && h.pin.length !== 4),
  ),
  ana.here,
);
const half = net.connect(s.port, '127.0.0.1', () =>
  half.write('GET /plan HTTP/1.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'),
);
half.on('error', () => {});
await wait(50);
half.destroy();
bia.write(' there');
T('the document goes on', await until(() => ana.text() === 'hello there'), ana.text());

// ── on disk ───────────────────────────────────────────────────────────────────────────────

for (const x of [ana, bia, odd]) x.ws.close();
T(
  'saved when everyone leaves',
  await until(() => fs.existsSync(path.join(dir, 'plan.rubric')) && !fs.existsSync(path.join(dir, 'plan.rubric.new'))),
);
await wait(100);
let caio = await join('plan');
T('and read again', await until(() => caio.text() === 'hello there'), caio.text());
const big = await join('Plan');
await wait(80);
T('Plan and plan are two documents', big.text() === '');
big.write('capital');
await wait(700);
T(
  'also on a disk that does not tell them apart',
  new Set(fs.readdirSync(dir).map((f) => f.toLowerCase())).size === 2,
  fs.readdirSync(dir),
);

// A disk that fails keeps the words in memory, and gets them when it works again.
fs.rmSync(path.join(dir, 'plan.rubric'));
fs.mkdirSync(path.join(dir, 'plan.rubric', 'x'), { recursive: true });
caio.write(' and more');
await wait(800);
caio.ws.close();
await wait(200);
T(
  'a failed save is reported',
  errors.some((e) => /could not save/.test(e)),
  errors,
);
caio = await join('plan');
T('and loses nothing', await until(() => caio.text() === 'hello there and more'), caio.text());
fs.rmSync(path.join(dir, 'plan.rubric'), { recursive: true });
caio.write('!');
await s.close();
T('closing saves what is open', fs.statSync(path.join(dir, 'plan.rubric')).isFile());

// A file that is there but cannot be read is never taken for a new document.
fs.writeFileSync(path.join(dir, 'broken.rubric'), 'this is not a document');
s = await serve({ port: 0, dir, allow: (q, name) => (name === 'throws' ? q.headers.cookie.includes('x') : true) });
T(
  'a damaged file is not opened',
  !(await join('broken')).open && fs.readFileSync(path.join(dir, 'broken.rubric'), 'utf8') === 'this is not a document',
);
T('a login that fails refuses, and the server stays up', !(await join('throws')).open && (await join('plan')).open);
const dan = await join('gone');
dan.write('secret');
await wait(700);
await s.remove('gone');
await wait(50);
T(
  'removing takes the file and the connections',
  dan.closed === 1001 && !fs.existsSync(path.join(dir, 'gone.rubric')),
  dan.closed,
);
await s.close();
console.error = quiet;
fs.rmSync(dir, { recursive: true, force: true });
console.log('server ok', ok, 'bad', bad);
process.exit(bad ? 1 : 0);
