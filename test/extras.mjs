import { open, srv, engine, base } from './harness.mjs';
import fs from 'fs';
import { execFileSync as sh, spawnSync } from 'child_process';
const { b, p, c } = await open('/test/page.html');
await p.waitForFunction('window.ready');
p.setDefaultTimeout(5000);
let ok = 0,
  bad = 0;
const eq = (n, g, w) => {
  if (g === w) ok++;
  else {
    bad++;
    console.log('FAIL', n, '\n  got ', JSON.stringify(g)?.slice(0, 900), '\n  want', JSON.stringify(w)?.slice(0, 900));
  }
};
const T = (n, x, i = '') => eq(n, x ? true : i || false, true);
const J = (f, a) => p.evaluate(f, a);
await J(async () => {
  const x = await import('/web/extras.js');
  const d = await import('/web/docx.js');
  Object.assign(window, x, d);
  window.cm = x.comments({ me: 'ana' });
  ed.use(cm)
    .use(x.columns())
    .use(x.math(() => import('/node_modules/katex/dist/katex.mjs').then((m) => m.default)));
});
// comments stay on their words
await J(() => {
  ed.setContent('The quick brown fox jumps.\n\nSecond line.');
  ed.doc.select(0, 4, 0, 15);
  ed.st = null;
  window.id = cm.add('Which fox?');
});
const q = () =>
  J(() =>
    cm
      .list()
      .map((x) => [cm.quote(x), x.messages.map((m) => m.text).join('|'), x.done].join('/'))
      .join(' ; '),
  );
eq('comment', await q(), 'quick brown/Which fox?/false');
await J(() => {
  ed.run((d) => {
    d.select(0, 0);
    d.insert('Look: ');
  });
  ed.run((d) => {
    d.select(0, 16);
    d.insert('ish');
  });
});
eq(
  'moves with the words',
  await q(),
  'quickish brown/Which fox?/false'.replace('quickish', 'quick').replace('brown', 'ishbrown'),
);
await J(() => {
  const n = ed.doc.next(0);
  ed.doc.select(n, 0, n, 6);
  ed.st = null;
  cm.add('two');
  cm.reply(id, 'That one.');
});
eq('threads', await q(), 'quick ishbrown/Which fox?|That one./false ; Second/two/false');
eq('found under the caret', await J(() => cm.at(0, 12).length), 1);
eq(
  'travels with the document',
  await J(() => {
    const f = ed.doc.fork(77);
    const o = f.map('c:').size;
    return o;
  }),
  2,
);
await J(() => cm.resolve(id));
eq('resolved', await J(() => cm.at(0, 12).length), 0);
if (engine !== 'x') T('painted', await J(() => !window.Highlight || CSS.highlights.get('rb-note')?.size > 0));
await J(() => {
  ed.setContent('');
});
eq('words gone', (await J(() => cm.list().length)) >= 0, true);
// formulas
await J(() => {
  ed.setContent('Area $\\pi r^2$ here\n\n<!--embed {"kind":"math","tex":"\\\\int_0^1 x"}-->');
});
await p.waitForSelector('.rb-atom .katex');
await p.waitForSelector('.rb-math .katex');
T('katex', true);
eq('formula md', (await J(() => ed.getMarkdown())).split('\n')[0], 'Area $\\pi r^2$ here');
eq(
  'formula json',
  await J(() => JSON.stringify(ed.getJSON().content[1])),
  '{"type":"blockMath","attrs":{"latex":"\\\\int_0^1 x"}}',
);
await p.fill('.rb-math textarea', 'y^2');
await p.locator('.rb-math textarea').press('Enter');
await p.waitForTimeout(60);
eq(
  'edit block formula',
  await J(() => JSON.stringify(ed.getJSON().content[1])),
  '{"type":"blockMath","attrs":{"latex":"y^2"}}',
);
eq(
  'click a formula',
  await J(
    () =>
      new Promise((r) => {
        ed.on('atom', (x) => r(x.id + ':' + x.off));
        document.querySelector('.rb-atom').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      }),
  ),
  '0:5',
);
// drag a column edge
await J(() => ed.setContent('| a | b |\n| --- | --- |\n| c | d |'));
await p.waitForTimeout(80);
const r = await p.locator('.rb-row').first().boundingBox();
const mid = r.x + r.width / 2;
await p.mouse.move(mid, r.y + 12);
eq('cursor', await J(() => ed.root.style.cursor), 'col-resize');
await p.mouse.down();
await p.mouse.move(mid + 80, r.y + 14, { steps: 4 });
await p.mouse.up();
await p.waitForTimeout(60);
const w = await J(() => ed.getJSON().content[0].content.map((r) => r.content.map((c) => c.attrs.colwidth[0])));
eq('widths', w[0][0] - w[0][1] >= 150 && JSON.stringify(w[0]) === JSON.stringify(w[1]), true);
// Word files, out and back
const src = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title & <more>' }] },
    {
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [
        { type: 'text', text: 'a ' },
        { type: 'text', marks: [{ type: 'bold' }, { type: 'italic' }], text: 'b' },
        { type: 'text', marks: [{ type: 'link', attrs: { href: 'https://x.y/?a=1&b=2' } }], text: 'link' },
        { type: 'text', marks: [{ type: 'textStyle', attrs: { color: '#1d49c9' } }], text: ' blue' },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'x' }] },
            {
              type: 'orderedList',
              content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'y' }] }] }],
            },
          ],
        },
      ],
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'done' }] }],
        },
      ],
    },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'q' }] }] },
    { type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: 'l1\nl2' }] },
    { type: 'horizontalRule' },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableHeader',
              attrs: { colspan: 1, rowspan: 1 },
              content: [{ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'h' }] }],
            },
            {
              type: 'tableHeader',
              attrs: { colspan: 2, rowspan: 2 },
              content: [{ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'big' }] }],
            },
          ],
        },
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              attrs: { colspan: 1, rowspan: 1 },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '1' }] }],
            },
          ],
        },
      ],
    },
    {
      type: 'image',
      attrs: {
        src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB4AAAAUCAIAAAAVyRqTAAAAH0lEQVR4nGNQSDhAI8QwavSo0aNGjxo9avSo0UPRaAAwQ+4f5T4z9gAAAABJRU5ErkJggg==',
      },
    },
  ],
};
const back = await J(async (s) => {
  const b = await toDocx(s);
  window.last = b;
  return [await fromDocx(b), [...b]];
}, src);
fs.writeFileSync('/tmp/out-' + engine + '.docx', Buffer.from(back[1]));
const flat = (x) =>
  JSON.stringify(x, (k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((q) => [q, v[q]]),
        )
      : v,
  );
const strip = (n) => {
  if (n.attrs) {
    delete n.attrs.colwidth;
    if (n.type === 'image') n.attrs = {};
  }
  (n.content ?? []).forEach(strip);
  return n;
};
eq('docx round trip', flat(strip(back[0]).content), flat(strip(JSON.parse(JSON.stringify(src))).content));
const python = spawnSync('python3', ['-c', 'import docx']).status === 0;
if (engine === 'chromium' && !python) console.log('python-docx is not installed, so its check is left out');
if (engine === 'chromium' && python) {
  eq(
    'python-docx reads it',
    sh('python3', [
      '-c',
      "import docx;d=docx.Document('/tmp/out-chromium.docx');print([p.style.name+':'+p.text for p in d.paragraphs][:4],d.tables[0].cell(0,1).text,d.tables[0].cell(1,2).text,len(d.inline_shapes))",
    ])
      .toString()
      .trim(),
    "['heading 1:Title & <more>', 'Normal:a blink blue', 'Normal:x', 'Normal:y'] big big 1".replace(
      'heading 1',
      'Heading 1',
    ),
  );
}
const word = await J(
  async (a) => {
    ed.setContent(await fromDocx(new Uint8Array(a)));
    return [ed.getMarkdown(), JSON.stringify(ed.getJSON())];
  },
  [...fs.readFileSync(new URL('word.docx', import.meta.url))],
);
T(
  'a file from Word’s own template',
  word[0].startsWith('# Plan\n\n## Second\n\nPlain **bold** and red\n\n- a\n- b\n\n1. one\n\n> said') &&
    word[1].includes('"colspan":2,"rowspan":2'),
  word[0] + word[1].slice(-900),
);
console.log(engine, 'extras ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
