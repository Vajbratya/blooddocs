// The package as an app uses it: React, Vue, Svelte, the element, and two browsers on the server.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';
import { open, srv, base, engine } from './harness.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
let ok = 0,
  bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, String(i).slice(0, 400)));
};
fs.mkdirSync('/tmp/pk', { recursive: true });
const build = async (name, code) => {
  const f = `${root}test/.${name}.mjs`;
  fs.writeFileSync(f, code);
  const r = await esbuild.build({
    entryPoints: [f],
    bundle: true,
    format: 'esm',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': 'location.href' },
    nodePaths: [root + 'node_modules'],
    logLevel: 'error',
  });
  fs.unlinkSync(f);
  fs.writeFileSync(root + `test/.${name}.js`, r.outputFiles[0].text);
};
await build(
  'react',
  `import {createElement as h,useState,StrictMode} from 'react';import {createRoot} from 'react-dom/client';import {Paragore,useParagoreState} from '../web/react.js';
function Bar({ed}){const words=useParagoreState(ed,e=>e.state.words);return h('b',{id:'w'},String(words))}
function App(){const [on,set]=useState(true);return h('div',null,h('button',{id:'t',onClick:()=>set(!on)},'x'),on&&h(Paragore,{content:'# React',wasm:'/web/paragore.wasm',style:{height:400},onChange:e=>{window.last=e.getMarkdown()},ref:e=>{window.ed=e}},ed=>h(Bar,{ed})))}
createRoot(document.getElementById('e')).render(h(StrictMode,null,h(App)));`,
);
await build(
  'vue',
  `import {createApp,h} from 'vue/dist/vue.runtime.esm-bundler.js';import {Paragore} from '../web/vue.js';const app=createApp({render:()=>h(Paragore,{content:'# Vue',wasm:'/web/paragore.wasm',style:'height:400px',onReady:e=>{window.ed=e},onChange:e=>{window.last=e.getMarkdown()}},{default:({editor})=>h('b',{id:'w'},editor.state.blocks)})});app.mount('#e');window.stop=()=>app.unmount();`,
);
await build(
  'svelte',
  `import {paragore} from '../web/svelte.js';const n=document.getElementById('e');n.style.height='400px';n.style.overflow='auto';const a=paragore(n,{content:'# Svelte',wasm:'/web/paragore.wasm',onReady:e=>{window.ed=e},onChange:e=>{window.last=e.getMarkdown()}});window.stop=a.destroy;`,
);
await build(
  'element',
  `import '../web/element.js';document.getElementById('e').innerHTML='<paragore-editor wasm="/web/paragore.wasm" style="height:400px"># Element</paragore-editor>';document.querySelector('paragore-editor').addEventListener('ready',e=>{window.ed=e.detail});document.querySelector('paragore-editor').addEventListener('change',e=>{window.last=e.target.value});window.stop=()=>document.querySelector('paragore-editor').remove();`,
);
const { b, p, c } = await open('/test/page.html');
for (const n of ['react', 'vue', 'svelte', 'element']) {
  fs.writeFileSync(
    root + `test/.${n}.html`,
    `<!DOCTYPE html><meta charset=utf-8><link rel=stylesheet href=/web/paragore.css><div id=e></div><script type=module src=/test/.${n}.js></script>`,
  );
  await p.goto(base + `/test/.${n}.html`);
  await p.waitForFunction('window.ed', null, { timeout: 8000 }).catch(() => {});
  await p.click('.rb-page h1');
  await p.keyboard.press('End');
  await p.keyboard.type(' works');
  await p.waitForTimeout(80);
  const m = await p.evaluate(() => [ed.getMarkdown(), window.last]);
  const w = `# ${n[0].toUpperCase() + n.slice(1)} works`;
  T(n, m[0] === w && m[1] === w, JSON.stringify(m));
  if (n === 'react') {
    T('react state', (await p.locator('#w').textContent()) === '2', await p.locator('#w').textContent());
    await p.click('#t');
    await p.waitForTimeout(50);
    T('react leaves', (await p.locator('.rb-page').count()) === 0);
    await p.click('#t');
    await p.waitForSelector('.rb-page h1');
  } else {
    await p.evaluate(() => stop());
    await p.waitForTimeout(30);
    T(n + ' leaves', (await p.locator('.rb-page').count()) === 0);
  }
  fs.unlinkSync(root + `test/.${n}.html`);
  fs.unlinkSync(root + `test/.${n}.js`);
}
// the server
const { serve } = await import('../server.js');
fs.rmSync('/tmp/pk/docs', { recursive: true, force: true });
let s = await serve({
  port: 0,
  dir: '/tmp/pk/docs',
  allow: (q, n) => (n === 'secret' ? false : q.url.includes('look') ? 'read' : true),
});
const port = s.port;
const join = async (name, q = '') => {
  const x = await c.newPage();
  x.on('pageerror', (e) => console.log('Q', String(e).slice(0, 200)));
  await x.goto(base + '/test/page.html');
  await x.waitForFunction('window.ready');
  await x.evaluate(
    async ([u, name]) => {
      const { sync } = await import('/web/sync.js');
      window.off = sync(ed, u, { name, color: 'red' });
      window.on = false;
      ed.on('online', (v) => {
        window.on = v;
      });
    },
    [`ws://127.0.0.1:${port}/plan${q}`, name],
  );
  await x.waitForFunction('window.on');
  return x;
};
const a = await join('Ana');
const z = await join('Bia');
const md = (x) => x.evaluate(() => ed.getMarkdown());
await a.bringToFront();
await a.click('.rb-page');
await a.keyboard.type('# Plan');
await a.waitForTimeout(150);
T('server sync', (await md(z)) === '# Plan', await md(z));
T('server caret', (await z.locator('.rb-peer span').first().textContent()) === 'Ana');
await Promise.all(
  [a, z].map((x, i) =>
    x.evaluate(async (i) => {
      for (const ch of i ? 'right' : 'left') {
        ed.run(
          (d) => {
            d.select(0, i ? d.info(0).length : 0);
            d.insert(ch, 1);
          },
          { focus: false },
        );
        await new Promise((r) => setTimeout(r, 7));
      }
    }, i),
  ),
);
await a.waitForTimeout(300);
T(
  'server at once',
  (await md(a)) === (await md(z)) && (await md(a)).length === 6 + 9,
  (await md(a)) + ' | ' + (await md(z)),
);
await a.waitForTimeout(700);
const was = await md(a);
await s.close();
T('kept in a file', fs.existsSync('/tmp/pk/docs/plan.paragore'));
await a.waitForFunction('!window.on');
await a.evaluate(() =>
  ed.run((d) => {
    d.select(0, 0);
    d.insert('offline ');
  }),
);
s = await serve({
  port,
  dir: '/tmp/pk/docs',
  allow: (q, n) => (n === 'secret' ? false : q.url.includes('look') ? 'read' : true),
});
await a.waitForFunction('window.on', null, { timeout: 20000 });
await z.waitForFunction('window.on', null, { timeout: 20000 });
await a.waitForTimeout(500);
T('comes back', (await md(z)) === '# offline ' + was.slice(2) && (await md(a)) === (await md(z)), await md(z));
const l = await join('Caio', '?look');
await l.waitForTimeout(200);
T('a reader gets it', (await md(l)) === (await md(a)));
await l.evaluate(() => ed.run((d) => d.insert('NO')));
await l.waitForTimeout(300);
T('a reader cannot write', !(await md(a)).includes('NO'));
const no = await p.evaluate(
  (port) =>
    new Promise((r) => {
      const w = new WebSocket(`ws://127.0.0.1:${port}/secret`);
      w.onopen = () => r('open');
      w.onclose = () => r('refused');
    }),
  port,
);
T('refuses', no === 'refused', no);
await s.close();
console.log(engine, 'pkg ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
process.exit(0);
