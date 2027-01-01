#!/usr/bin/env node
/** A server for live documents. Each path is a document, such as ws://localhost:8787/plan. It merges
 *  with the same engine the page uses and keeps each document in one file of edits. Put your own
 *  login in `allow`.
 *
 *  From a terminal it also serves the whole editor, for this computer only:
 *    node server.js [port] [folder]
 *  AI_URL, AI_KEY and AI_MODEL give it a model, for example
 *    AI_URL=http://localhost:11434/v1 AI_MODEL=qwen3 node server.js */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Desk, Doc } from './web/blooddocs.js';
import { compare } from './web/compare.js';
import { toDocx } from './web/docx.js';
import { toEpub, toOdt } from './web/convert.js';

const HAVE = 1;
const OPS = 2;
const HERE = 3;
const frame = (kind, bytes) => {
  const b = new Uint8Array(bytes.length + 1);
  b[0] = kind;
  b.set(bytes, 1);
  return b;
};

/** Whether a page of this computer asks, or a program that is not a page. */
const fromHere = ({ headers: { origin } }) =>
  !origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

/** `allow(request, name)` returns false to refuse, or 'read' for someone who may only look. Without it,
 *  only pages on this computer get in. Check `request.headers.origin` in yours: a browser sends cookies
 *  along for pages of any site. `host` is the address to listen on: this computer only, unless you say
 *  '0.0.0.0'. `page(request, response)` answers plain requests.
 *
 *  `api: true` adds documents over HTTP at /api/documents, with the same `allow`. `webhook: { url, secret }`
 *  is told about every document that was saved, and `saved({ name, versions, words })` is called for it. */
export async function serve({
  port = 8787,
  host = '127.0.0.1',
  dir = './docs',
  allow = fromHere,
  page = hello,
  api = false,
  webhook = null,
  saved = null,
} = {}) {
  const engine = await WebAssembly.compile(await fs.readFile(new URL('./web/blooddocs.wasm', import.meta.url)));
  await fs.mkdir(dir, { recursive: true });
  const docs = new Map();
  // Some disks take `Plan` and `plan` for the same file.
  const fileOf = (name) => path.join(dir, name.replace(/[A-Z]/g, (c) => '~' + c.toLowerCase()) + '.blooddocs');

  const report = (name, doc) => {
    const { versions, words } = doc.state();
    const what = { event: 'document.saved', name, versions, words, at: new Date().toISOString() };
    Promise.resolve(saved?.(what)).catch((e) => console.error(e));
    if (!webhook) return;
    const body = JSON.stringify(what);
    const sign = webhook.secret && createHmac('sha256', webhook.secret).update(body).digest('hex');
    fetch(webhook.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(sign && { 'x-blooddocs-signature': 'sha256=' + sign }) },
      body,
      signal: AbortSignal.timeout(10000),
    }).catch((e) => console.error(`The webhook did not answer: ${e.message}`));
  };

  const load = async (name) => {
    const file = fileOf(name);
    const old = await fs.readFile(file).catch((e) => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
    const doc = new Doc(engine, 1);
    if (old && doc.apply(new Uint8Array(old)) !== 0) throw new Error(file + ' is damaged');
    const d = { doc, file, all: new Set(), users: 0, kept: doc.state().versions, saving: Promise.resolve() };
    const write = async () => {
      const n = doc.state().versions;
      if (n === d.kept || d.gone) return;
      // A new file first, then the swap, so that a crash never leaves half a document.
      await fs.writeFile(file + '.new', doc.since(0));
      await fs.rename(file + '.new', file);
      d.kept = n;
      report(name, doc);
    };
    /** One save at a time. After a failure it tries again, and the document stays in memory. */
    d.save = () => {
      clearTimeout(d.t);
      d.t = null;
      return (d.saving = d.saving.then(write).catch((e) => {
        console.error(`Blood Docs could not save ${file}: ${e.message}`);
        d.t ??= setTimeout(d.save, 5000);
      }));
    };
    return d;
  };
  const open = (name) => {
    if (!docs.has(name))
      docs.set(
        name,
        load(name).catch((e) => {
          docs.delete(name);
          throw e;
        }),
      );
    return docs.get(name);
  };
  /** Lets go of a document that nobody has open, once it is on disk. */
  const leave = async (name, d) => {
    if (--d.users) return;
    await d.save();
    if (d.users || d.gone || d.doc.state().versions !== d.kept) return;
    d.gone = true;
    docs.delete(name);
  };

  /** Works on a document as if someone had it open, and passes on what `f` changed. */
  const use = async (name, f) => {
    let d;
    do d = await open(name);
    while (d.gone);
    d.users++;
    try {
      const desk = new Desk({ engine, doc: d.doc });
      const v = d.doc.state().versions;
      const out = await f(desk);
      if (d.doc.state().versions > v) {
        const m = frame(OPS, d.doc.since(v));
        for (const x of d.all) if (x.readyState === 1) x.send(m);
      }
      return out;
    } finally {
      await leave(name, d);
      if (!d.gone) d.t ??= setTimeout(d.save, 500);
    }
  };
  const there = (name) =>
    fs.stat(fileOf(name)).then(
      () => true,
      () => docs.has(name),
    );
  const self = {
    /** Every document, by name. */
    async list() {
      const files = await fs.readdir(dir);
      return files
        .filter((f) => f.endsWith('.blooddocs'))
        .map((f) => f.slice(0, -'.blooddocs'.length).replace(/~(.)/g, (_, c) => c.toUpperCase()))
        .sort();
    },
    /** A document as `json`, `html`, `md`, `text`, `docx`, `odt` or `epub`. Null when there is none. */
    async read(name, format = 'json') {
      if (!(await there(name))) return null;
      return use(name, (d) => {
        const o = { page: d.doc.map('page').get('page'), vars: varsOf(d.doc) };
        return format === 'json'
          ? d.getJSON()
          : format === 'html'
            ? d.getHTML()
            : format === 'md'
              ? d.getMarkdown()
              : format === 'text'
                ? d.getText()
                : { docx: toDocx, odt: toOdt, epub: toEpub }[format](d.getJSON({ changes: true }), o);
      });
    },
    /** Makes a document what `content` says, in Markdown or Tiptap JSON, with as few edits as that takes.
     *  With `suggest`, the difference waits for a review instead. */
    write: (name, content, { as = 'API', suggest = false } = {}) =>
      use(name, (d) => compare(d, content, { name: as, suggest })),
    /** Adds Markdown at the end. */
    append: (name, markdown) =>
      use(name, (d) => {
        d.run((x) => {
          const last = x.at(x.state().blocks - 1);
          const id = x.info(last).length || x.info(last).type ? x.after(last) : last;
          x.select(id, 0);
          x.markdown(markdown);
        });
      }),
  };
  const rest = async (q, r, url) => {
    const say = (code, body = '', type = 'application/json') => {
      r.writeHead(code, { 'content-type': type });
      r.end(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body));
    };
    const name = decodeURIComponent(url.pathname.slice('/api/documents'.length + 1));
    if (name && !/^[\w-]{1,80}$/.test(name)) return say(400, { error: 'A name has letters, digits, _ and - only' });
    const may = await allow(q, name);
    if (!may) return say(403, { error: 'Not allowed' });
    if (!name) return q.method === 'GET' ? say(200, { documents: await self.list() }) : say(405);
    if (q.method === 'GET') {
      const f = url.searchParams.get('format') ?? 'json';
      if (!Object.hasOwn(TYPES, f)) return say(400, { error: 'format is one of ' + Object.keys(TYPES).join(', ') });
      const body = await self.read(name, f);
      return body === null ? say(404, { error: 'There is no such document' }) : say(200, body, TYPES[f]);
    }
    if (may === 'read') return say(403, { error: 'Not allowed' });
    if (q.method === 'DELETE') return (await self.remove(name), say(204));
    if (q.method !== 'PUT' && q.method !== 'POST') return say(405);
    const parts = [];
    let n = 0;
    for await (const c of q) {
      parts.push(c);
      if ((n += c.length) > 32e6) return say(413, { error: 'Too large' });
    }
    let content = Buffer.concat(parts).toString();
    const type = q.headers['content-type'] ?? '';
    if (/html/.test(type)) return say(415, { error: 'Send Markdown or Tiptap JSON' });
    try {
      if (/json/.test(type)) content = JSON.parse(content);
      if (q.method === 'POST') {
        if (typeof content !== 'string') return say(415, { error: 'Send Markdown' });
        await self.append(name, content);
      } else {
        const o = { suggest: url.searchParams.has('suggest'), as: url.searchParams.get('as') ?? undefined };
        return say(200, { changed: await self.write(name, content, o) });
      }
    } catch (e) {
      if (e instanceof SyntaxError) return say(400, { error: e.message });
      throw e;
    }
    say(200, {});
  };

  const web = http.createServer(async (q, r) => {
    try {
      const url = new URL(q.url, 'http://x');
      if (api && /^\/api\/documents(\/|$)/.test(url.pathname)) return await rest(q, r, url);
      await page(q, r);
    } catch (e) {
      console.error(e);
      if (!r.headersSent) r.writeHead(500);
      r.end();
    }
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
  const join = async (q, socket, head) => {
    const name = q.url.split('?')[0].split('/').pop();
    const may = /^[\w-]{1,80}$/.test(name) && (await allow(q, name));
    if (!may) return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    let d;
    do d = await open(name);
    while (d.gone);
    if (socket.destroyed) return;
    wss.handleUpgrade(q, socket, head, (ws) => {
      d.users++;
      d.all.add(ws);
      ws.alive = true;
      ws.on('pong', () => (ws.alive = true));
      ws.on('error', () => {});
      const have = () => ws.send(frame(HAVE, new Uint8Array(Uint32Array.from(d.doc.have()).buffer)));
      const tell = (m) => {
        for (const x of d.all) if (x !== ws && x.readyState === 1) x.send(m);
      };
      ws.on('message', (m) => {
        const b = new Uint8Array(m);
        const body = b.slice(1);
        if (d.gone) return ws.close(1001);
        if (b[0] === HAVE && body.length % 8 === 0) {
          const miss = d.doc.missing([...new Uint32Array(body.buffer)]);
          if (miss.length) ws.send(frame(OPS, miss));
          have();
        } else if (b[0] === OPS && may !== 'read') {
          const code = d.doc.apply(body);
          if (code === 1) return ws.close(1008, 'bad edit');
          if (code === 2) return have();
          tell(b);
          d.t ??= setTimeout(d.save, 500);
        } else if (b[0] === HERE && b.length < 2000) {
          const p = person(body);
          if (!p) return;
          ws.here = frame(HERE, new TextEncoder().encode(JSON.stringify(p)));
          ws.id = p.id;
          tell(ws.here);
        }
      });
      ws.on('close', () => {
        d.all.delete(ws);
        if (ws.id) tell(frame(HERE, new TextEncoder().encode(JSON.stringify({ id: ws.id }))));
        leave(name, d);
      });
      for (const x of d.all) if (x !== ws && x.here) ws.send(x.here);
    });
  };
  web.on('upgrade', (q, socket, head) => {
    socket.on('error', () => {});
    join(q, socket, head).catch((e) => {
      console.error(e.message);
      socket.end('HTTP/1.1 500 Internal Server Error\r\n\r\n');
    });
  });
  // A connection that broke without saying so is closed after a minute.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      ws.alive = false;
      ws.ping();
    }
  }, 30000);
  await new Promise((ok, no) => web.once('error', no).listen(port, host, ok));

  return Object.assign(self, {
    port: web.address().port,
    /** Deletes a document, also for the people who have it open. */
    async remove(name) {
      const d = await docs.get(name)?.catch(() => null);
      if (d) {
        d.gone = true;
        clearTimeout(d.t);
        docs.delete(name);
        for (const ws of d.all) ws.close(1001);
        await d.saving;
      }
      await fs.rm(fileOf(name), { force: true });
    },
    async close() {
      clearInterval(beat);
      for (const p of [...docs.values()]) {
        const d = await p.catch(() => null);
        if (!d) continue;
        await d.save();
        clearTimeout(d.t);
        for (const ws of d.all) ws.terminate();
      }
      wss.close();
      await new Promise((ok) => web.close(ok));
    },
  });
}
const varsOf = (doc) => Object.fromEntries([...doc.map('v:')].map(([k, x]) => [k.slice(2), x]));
const TYPES = {
  json: 'application/json',
  html: 'text/html; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  text: 'text/plain; charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  epub: 'application/epub+zip',
};
const hello = (q, r) => {
  r.writeHead(200, { 'content-type': 'text/plain' });
  r.end('blooddocs\n');
};
/** What someone says about themselves: a name, a colour and a caret, and nothing else. */
const person = (body) => {
  try {
    const { id, name = '', color = '', pin = null } = JSON.parse(new TextDecoder().decode(body));
    if (typeof id !== 'string' || !id) return null;
    const at = Array.isArray(pin) && pin.length === 4 && pin.every(Number.isInteger) ? pin : null;
    return { id: id.slice(0, 40), name: String(name).slice(0, 60), color: String(color).slice(0, 60), pin: at };
  } catch {
    return null;
  }
};

/** The editor itself, and a way for it to reach a model without knowing the key. */
const app = ({ url, key, model, remove }) => {
  const root = fileURLToPath(new URL('./web/', import.meta.url));
  const kinds = {
    html: 'text/html; charset=utf-8',
    js: 'text/javascript',
    css: 'text/css',
    wasm: 'application/wasm',
    md: 'text/plain; charset=utf-8',
    txt: 'text/plain; charset=utf-8',
    png: 'image/png',
  };
  const claude = /\/messages$/.test(url ?? '');
  const to = !url || claude || /\/chat\/completions$/.test(url) ? url : url.replace(/\/$/, '') + '/chat/completions';
  return async (q, r) => {
    const say = (code, text = '') => {
      r.writeHead(code, { 'content-type': 'text/plain' });
      r.end(text);
    };
    if (!local(q)) return say(403);
    const at = q.url.split('?')[0];
    if ((at === '/ai' || at === '/ai/messages') && url) {
      if (q.method !== 'POST') return say(405);
      const parts = [];
      let n = 0;
      for await (const c of q) {
        parts.push(c);
        if ((n += c.length) > 8e6) return say(413);
      }
      const gone = new AbortController();
      r.on('close', () => gone.abort());
      const a = await fetch(to, {
        method: 'POST',
        signal: gone.signal,
        headers: {
          'content-type': 'application/json',
          ...(!key
            ? {}
            : claude
              ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
              : { authorization: 'Bearer ' + key }),
        },
        body: Buffer.concat(parts),
      }).catch((e) => e);
      if (gone.signal.aborted) return;
      if (a instanceof Error) return say(502, `The model at ${new URL(to).host} did not answer`);
      r.writeHead(a.status, { 'content-type': a.headers.get('content-type') ?? 'text/plain' });
      try {
        for await (const c of a.body ?? []) r.write(c);
      } catch {}
      return r.end();
    }
    const page = /^\/live\/(p-[a-z0-9]{4,20})$/.exec(at);
    if (page && q.method === 'DELETE') {
      await remove(page[1]);
      return say(204);
    }
    if (q.method !== 'GET' && q.method !== 'HEAD') return say(405);
    const file = path.join(root, at === '/' ? 'index.html' : path.normalize(at));
    const type = kinds[path.extname(file).slice(1)];
    const b = file.startsWith(root) && type ? await fs.readFile(file).catch(() => null) : null;
    if (!b) return say(404, 'Not here');
    r.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
    r.end(
      at === '/'
        ? b
            .toString()
            .replace(
              '</head>',
              `<script>window.blooddocsHome = ${JSON.stringify({ live: true, model: url && (model || 'model'), claude }).replace(/</g, '\\u003c')}</script>\n</head>`,
            )
        : b,
    );
  };
};
/** Whether a request comes from this computer, asked for by a page of this server or by no page. */
const local = (q) => {
  const here = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
  const { host = '', origin } = q.headers;
  return here.test(host) && (!origin || origin === 'http://' + host);
};

if (process.argv[1] && (await fs.realpath(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const { AI_URL: url, AI_KEY: key, AI_MODEL: model } = process.env;
  const dir = process.argv[3] ?? './blooddocs-docs';
  const s = await serve({
    port: +(process.argv[2] ?? 8787),
    dir,
    allow: local,
    api: true,
    page: app({ url, key, model, remove: (name) => s.remove(name) }),
  }).catch((e) => {
    console.error(
      e.code === 'EADDRINUSE'
        ? 'That port is taken. Give another one, such as: npx github:Vajbratya/blooddocs 8788'
        : e.message,
    );
    process.exit(1);
  });
  console.log(
    `Blood Docs is at http://localhost:${s.port}\nDocuments are kept in ${path.resolve(dir)}\n${url ? `AI: ${model ?? 'model'} at ${new URL(url).host}` : 'AI: choose a model in the page, or set AI_URL, AI_KEY and AI_MODEL'}`,
  );
}
