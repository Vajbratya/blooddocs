// The engine through its JavaScript wrapper, in Node: hostile bytes, undo among several people, and
// Markdown that reads back the same. Each case here was once a bug.
import fs from 'node:fs';
import { Doc } from '../web/blooddocs.js';

let ok = 0;
let bad = 0;
const T = (name, good, info = '') => {
  if (good) return ok++;
  bad++;
  console.log('FAIL', name, typeof info === 'string' ? info.slice(0, 500) : JSON.stringify(info)?.slice(0, 500));
};
const engine = await WebAssembly.compile(fs.readFileSync(new URL('../web/blooddocs.wasm', import.meta.url)));
const make = (author, text) => {
  const d = new Doc(engine, author);
  if (text) d.markdown(text);
  return d;
};
const html = (d) => d.export('html');
const same = (...l) => l.every((d) => html(d) === html(l[0]));
const swap = (a, b) => {
  a.apply(b.missing(a.have()));
  b.apply(a.missing(b.have()));
};
const quick = (f) => {
  const t = performance.now();
  f();
  return performance.now() - t;
};

for (const [md, want] of [
  ['`` `code` `` and `x`', '<code>`code`</code> and <code>x</code>'],
  ['`` a ` b ``', '<code>a ` b</code>'],
  ['a `` b', 'a `` b'],
  ['``` x', '``` x'],
  ['`a`` b`', '<code>a`` b</code>'],
]) {
  const d = make(1, 'p ' + md);
  T('code spans ' + md, html(d) === `<p>p ${want}</p>`, html(d));
  T('code spans back ' + md, html(make(1, d.export('markdown'))) === html(d), d.export('markdown'));
}

// ── bytes from strangers ──────────────────────────────────────────────────────────────────

const put = (o, x) => {
  for (x >>>= 0; x >= 128; x >>>= 7) o.push((x & 127) | 128);
  o.push(x);
};
const zig = (a, b) => (a >= b ? ((a - b) * 2) >>> 0 : (((b - a - 1) * 2) >>> 0) + 1);
/** A batch by hand: `heads` are [author, edits before], `ops` write themselves. */
const batch = (heads, ops) => {
  const o = [1];
  put(o, heads.length);
  for (const h of heads) h.forEach((x) => put(o, x));
  put(o, ops.length);
  const at = { time: 0 };
  for (const f of ops) f(o, at);
  return new Uint8Array(o);
};
const begin = (o, at, kind, author, time) => {
  o.push(kind);
  put(o, author);
  put(o, zig(time, at.time));
  put(o, 0);
  at.time = time;
};
{
  const d = new Doc(engine, 7);
  d.insert('abc');
  T(
    'a time of zero',
    d.apply(new Uint8Array([1, 1, 7, 0, 1, 64, 0, 0, 0, 0, 1, 97])) !== 0 && html(d) === '<p>abc</p>',
  );
}
{
  const a = make(1, 'hello');
  const late = batch(
    [[9, 0]],
    [
      (o, at) => {
        begin(o, at, 64, 0, 0x70000000);
        put(o, 0);
        put(o, 1);
        put(o, 120);
      },
    ],
  );
  T('a clock far ahead', a.apply(late) !== 0);
  a.insert(' there');
  const b = make(2);
  T('and honest edits still travel', b.apply(a.since(0)) === 0 && same(a, b));
}
{
  const d = make(1, 'hello');
  const n = d.have().length;
  for (let i = 0; i < 5; i++)
    d.apply(
      batch(
        Array.from({ length: 9000 }, (_, k) => [100000 * (i + 1) + k, 1]),
        [],
      ),
    );
  T('names without edits leave no trace', d.have().length === n);
  const t = quick(() =>
    d.apply(
      batch(
        Array.from({ length: 60000 }, (_, k) => [500000 + k, 0]),
        [],
      ),
    ),
  );
  T('many names are quick', t < 1000, t);
}
{
  const d = make(1, 'hello '.repeat(200));
  const n = d.info(0).length;
  const hide = (o, at) => {
    begin(o, at, 1, 0, d.state().versions + 5000);
    put(o, 0);
    for (let i = 0; i < 3000; i++) {
      put(o, 2);
      put(o, 1);
      put(o, n);
    }
    o.push(0);
  };
  const t = quick(() =>
    d.apply(
      batch(
        [
          [9, 0],
          [1, 0],
        ],
        [hide],
      ),
    ),
  );
  T('one edit that names the same letters again and again', t < 500 && d.info(0).length === n, t);
}
for (const b of [[], [1], [1, 1], [2, 0, 0], [1, 255, 255, 255, 255, 15]])
  T('cut off: ' + b, make(1, 'x').apply(new Uint8Array(b)) !== 0);

// ── several people ────────────────────────────────────────────────────────────────────────

{
  const a = make(1, Array.from({ length: 500 }, (_, i) => 'p' + i).join('\n\n'));
  const b = make(2);
  b.apply(a.since(0));
  const id = a.at(480);
  a.select(id, 0, id, a.info(id).length);
  a.removeBlocks();
  a.select(a.at(3), 0);
  a.markdown(Array.from({ length: 150 }, (_, i) => 'q' + i).join('\n\n'));
  b.apply(a.missing(b.have()));
  T('a deletion and a long paste in one delivery', same(a, b) && a.state().blocks === b.state().blocks, [
    a.state().blocks,
    b.state().blocks,
  ]);
}
{
  const a = make(1, 'base');
  const b = make(2);
  b.apply(a.since(0));
  for (let i = 0; i < 2000; i++) {
    a.select(0, 0);
    a.insert('a');
    b.select(0, 0);
    b.insert('b');
  }
  const t = quick(() => swap(a, b));
  T('two people who wrote at one spot', same(a, b) && t < 3000, t);
}
{
  const pair = () => {
    const a = make(1, 'one');
    const b = make(2);
    b.apply(a.since(0));
    return [a, b];
  };
  let [a, b] = pair();
  a.select(0, 0, 0, 3);
  a.mark('bold');
  swap(a, b);
  b.select(0, 3);
  b.insert(' two');
  swap(a, b);
  T('typing at the end of bold is bold', html(a) === '<p><strong>one two</strong></p>', html(a));
  a.undo();
  swap(a, b);
  T('undoing it takes that along', html(a) === '<p>one two</p>' && same(a, b), html(a));
  a.redo();
  swap(a, b);
  T('and redoing too', html(a) === '<p><strong>one two</strong></p>' && same(a, b), html(a));

  [a, b] = pair();
  a.select(0, 0, 0, 3);
  a.mark('color', 1);
  swap(a, b);
  b.select(0, 0, 0, 2);
  b.mark('color', 2);
  swap(a, b);
  a.undo();
  swap(a, b);
  T('undo leaves the colour someone chose later', /data-ink="2"[^>]*>on<\/span>e/.test(html(a)) && same(a, b), html(a));

  [a, b] = pair();
  a.setAttr(0, 1);
  swap(a, b);
  b.setAttr(0, 2);
  swap(a, b);
  a.undo();
  swap(a, b);
  T('undo leaves the kind of block someone chose later', html(a) === '<h2>one</h2>' && same(a, b), html(a));
}

// ── undo and versions ─────────────────────────────────────────────────────────────────────

{
  const d = make(1);
  for (let i = 0; i < 3; i++) d.enter();
  d.selectAll();
  d.setAttr(0, 4);
  d.undo();
  T('undo on empty blocks', html(d) === '<p></p>'.repeat(4), html(d));
}
{
  const d = make(1);
  d.insert('a');
  d.undo();
  d.select(0, 0);
  d.remove(true);
  T('a key that does nothing keeps redo', d.redo() && d.export('text') === 'a', d.export('text'));
}
{
  const d = make(1, 'word');
  const undos = () => d.state().undos;
  const n = undos();
  d.group(() => d.group(() => d.setAttr(0, 2)) ?? d.group(() => d.setAttr(4, 1)));
  T('a group in a group is one step', undos() === n + 1, undos() - n);
}
{
  const a = make(1, 'abcdef');
  const b = make(2);
  b.apply(a.since(0));
  a.goto(0);
  a.select(0, 0);
  a.insert('X');
  b.apply(a.missing(b.have()));
  T('writing while an old version is on screen', same(a, b) && a.export('text').includes('abcdef'), a.export('text'));
}
{
  const d = make(1);
  for (let i = 0; i < 9; i++) d.setAttr(1, 0, 1);
  d.setAttr(0, 11);
  d.insert('t');
  d.enter();
  d.insert('inside');
  T('Enter in the deepest toggle', make(2).apply(d.since(0)) === 0);
  for (const f of [
    () => d.setAttr(1, 9),
    () => d.setAttr(4, 5),
    () => d.mark('color', 300),
    () => d.mark('link', 9999),
  ]) {
    d.selectAll();
    f();
  }
  T('values that nobody would accept are not written', make(3).apply(d.since(0)) === 0 && !!html(d));
}

// ── Markdown ──────────────────────────────────────────────────────────────────────────────

for (const s of ['See ![](img.png)', 'abc [](u)', '| a | [](u) |', '- [](u)'])
  T('nothing inside: ' + s, !!html(make(1, s)));
for (const text of [
  '- a',
  '+ a',
  '# a',
  '1. a',
  '12) a',
  '> a',
  '| a',
  '--- a',
  '<details>',
  '<!--x',
  '<br>',
  'a | b',
  '*a*',
  '`a`',
  '[a](b)',
  '\\',
  '1\\. a',
  '~~x~~',
]) {
  const d = make(1);
  d.insert(text);
  const e = make(2, d.export('markdown'));
  T('typed text stays text: ' + text, e.export('text') === text && html(e) === html(d), [
    d.export('markdown'),
    html(e),
  ]);
}
{
  const d = make(1, '| a\\|b | `c\\|d` |\n| --- | --- |');
  T(
    'a bar in a cell',
    html(d).includes('<th>a|b</th><th><code>c|d</code></th>') && html(make(2, d.export('markdown'))) === html(d),
    html(d),
  );
  const c = make(1, '````js\na\n```\nb\n````\n\nend');
  T(
    'code that holds a fence',
    html(c).includes('a\n```\nb</code>') && html(make(2, c.export('markdown'))) === html(c),
    html(c),
  );
  const l = make(1, '[x](http://a.b/c_\\(d\\))');
  T(
    'an address with brackets',
    html(l).includes('href="http://a.b/c_(d)"') && html(make(2, l.export('markdown'))) === html(l),
    html(l),
  );
  const m = make(1, '```\na 😀 b\n```\n\n$😀+1$');
  T('emoji in code and in formulas', html(m).includes('a 😀 b') && html(m).includes('$😀+1$'), html(m));
}
for (const [name, s] of [
  ['brackets', '[1,2],'.repeat(40000)],
  ['stars', '*a '.repeat(60000)],
  ['ticks', '`a '.repeat(20000)],
]) {
  const t = quick(() => make(1, s));
  T('a long line of ' + name, t < 1500, t);
}

// ── long lists ────────────────────────────────────────────────────────────────────────────

{
  const d = make(1, Array.from({ length: 10000 }, (_, i) => '# h' + i).join('\n\n'));
  T('ten thousand headings', d.list('outline').length === 20000, d.list('outline').length);
  for (let i = 0; i < 9000; i++) d.put('k' + i, i);
  T('nine thousand entries', d.map('k').size === 9000, d.map('k').size);
}
console.log('engine ok', ok, 'bad', bad);
process.exit(bad ? 1 : 0);
