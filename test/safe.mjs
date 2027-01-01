// What should not happen: scripts from pasted text, a page broken by someone else's data, words lost
// at the edges of saving, and a read-only page that can be changed. Each case here was once a bug.
import { base, engine, open, srv } from './harness.mjs';

let ok = 0;
let bad = 0;
const T = (name, good, info = '') => {
  if (good) return ok++;
  bad++;
  console.log('FAIL', name, (typeof info === 'string' ? info : JSON.stringify(info))?.slice(0, 600));
};
const { b, p } = await open('/test/page.html');
await p.waitForFunction('window.ready');
const J = (f, a) => p.evaluate(f, a);
await J(async () => {
  window.x = await import('/web/blooddocs.js');
  window.wasm = await x.loadEngine();
  window.fresh = (o = {}) => {
    window.ed?.destroy();
    const element = document.createElement('div');
    element.style.cssText = 'height:500px;overflow:auto;position:relative';
    document.body.replaceChildren(element);
    return (window.ed = new x.Editor({ element, engine: wasm, ...o }));
  };
});
const fresh = (o) => J((o) => void fresh(o), o);

// ── addresses ─────────────────────────────────────────────────────────────────────────────

const evil = [
  'javascript:pwn()',
  'JaVaScRiPt:pwn()',
  'java\nscript:pwn()',
  ' javascript:pwn()',
  'data:text/html,x',
  'vbscript:x',
];
for (const u of evil) {
  const r = await J((u) => {
    fresh();
    ed.doc.insert('click');
    ed.doc.select(0, 0, 0, 5);
    ed.doc.mark('link', ed.doc.intern(u));
    ed.changed();
    return [
      ed.getHTML(),
      JSON.stringify(ed.getJSON()),
      document.querySelector('.rb a')?.getAttribute('href') ?? '',
    ].map((s) => s.includes('pwn') || /data:text|vbscript/.test(s));
  }, u);
  T('no way out for ' + JSON.stringify(u), !r.includes(true), r);
}
T(
  'addresses that come with the text stay as they are',
  (await J(() => {
    fresh({
      content: '<p><a href="page.html">a</a> <a href="/b">b</a> <a href="#c">c</a> <a href="mailto:d@e.f">d</a></p>',
    });
    return [...ed.getHTML().matchAll(/href="([^"]*)"/g)].map((m) => m[1]).join();
  })) === 'page.html,/b,#c,mailto:d@e.f',
);

// ── data from others ──────────────────────────────────────────────────────────────────────

for (const data of ['null', '3', '"x"', '[]', '{', '{"kind":"hasOwnProperty"}', '{"kind":"__proto__"}'])
  T(
    'a block that holds ' + data,
    await J((data) => {
      fresh({ content: 'a' });
      ed.doc.after(0);
      ed.doc.setAttr(0, x.TYPES.indexOf('embed'));
      ed.doc.setAttr(3, ed.doc.intern(data));
      ed.changed();
      ed.getJSON();
      const bytes = ed.doc.since(0);
      const doc = new x.Doc(wasm);
      doc.apply(bytes);
      fresh({ doc });
      return ed.getMarkdown().startsWith('a');
    }, data).catch((e) => (console.log(String(e).slice(0, 200)), false)),
  );
T(
  'a caret with fields it should not have',
  await J(() => {
    fresh({ content: 'word' });
    ed.peer('a', {
      pin: ed.doc.pin(),
      name: { toString: null, valueOf: null } + '',
      color: 'url(https://evil.example/x)',
      el: {},
    });
    return true;
  }).catch(() =>
    J(
      () => (
        ed.peer('b', { pin: ed.doc.pin(), name: 'B', color: 'url(https://evil.example/x)', el: {} }),
        !document.querySelector('.rb-peer').style.getPropertyValue('--by').includes('url')
      ),
    ),
  ),
);
T(
  'a table row that claims a hundred million columns',
  (await J(() => {
    fresh({ content: '| a | b |\n| --- | --- |' });
    ed.doc.select(0, 0);
    const t = performance.now();
    ed.doc.setAttr(3, ed.doc.intern('m=100000000,2,2'));
    ed.changed();
    return performance.now() - t;
  })) < 500,
);
T(
  'content that cannot be read changes nothing',
  (await J(() => {
    fresh({ content: 'keep me' });
    try {
      ed.setContent({ type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: 5 }] }] });
    } catch {
      return ed.getText();
    }
    return 'read';
  })) !== '',
);

// ── words that must not get lost ──────────────────────────────────────────────────────────

T(
  'saves while someone keeps typing',
  (await J(async () => {
    fresh();
    let n = 0;
    ed.on('save', () => n++);
    for (let i = 0; i < 12; i++) {
      ed.run((d) => d.insert('x', 1));
      await new Promise((r) => setTimeout(r, 120));
    }
    return n;
  })) >= 2,
);
T(
  'saves once more when it goes away',
  await J(() => {
    fresh();
    let last = '';
    ed.on('save', () => (last = ed.getMarkdown()));
    ed.run((d) => d.insert('last words'));
    ed.destroy();
    window.ed = null;
    return last === 'last words';
  }),
);
T(
  'nothing is reported after that',
  await J(async () => {
    fresh();
    let late = 0;
    ed.on('change', () => late++);
    ed.run((d) => d.insert('a'));
    ed.destroy();
    window.ed = null;
    await new Promise((r) => setTimeout(r, 80));
    return !late;
  }),
);
T(
  'deleted words stay out of JSON while changes are tracked',
  await J(() => {
    fresh({ content: 'The salary is 90,000 euros' });
    ed.doc.compare(ed.state.versions);
    ed.run((d) => {
      d.select(0, 14, 0, 26);
      d.insert('private');
    });
    return !JSON.stringify(ed.getJSON()).includes('90,000');
  }),
);
T(
  "someone else's words wait for an input method to finish",
  (await J(() => {
    fresh({ content: 'hello world' });
    const other = ed.doc.fork();
    other.select(0, 0);
    other.insert('REMOTE ');
    ed.composing = true;
    ed.held = ed.views.get(0);
    ed.receive(other.missing(ed.doc.have()));
    const during = ed.getMarkdown();
    ed.composing = false;
    ed.held = null;
    ed.caughtUp();
    return during + '|' + ed.getMarkdown();
  })) === 'hello world|REMOTE hello world',
);
T(
  'edits arrive while an old version is on screen',
  (await J(() => {
    fresh({ content: 'one' });
    const other = ed.doc.fork();
    other.select(0, 3);
    other.insert(' two');
    ed.goto(0);
    ed.receive(other.missing(ed.doc.have()));
    const old = ed.getText();
    ed.goto(null);
    return old + '|' + ed.getText();
  })) === '|one two',
);
for (const md of [
  '<!--embed {"kind":"math","tex":"x^2"}-->\n\n# A **b**',
  '<details open><summary>Sum</summary>\n\nin\n\n</details>\n\n**after**',
])
  T(
    'its own Markdown comes back: ' + md.slice(0, 16),
    (await J((md) => (fresh({ content: md }), ed.getMarkdown().trim()), md)) === md,
  );

// ── read-only ─────────────────────────────────────────────────────────────────────────────

await fresh({ content: '- [ ] task\n\nSome words', editable: false });
const before = await J(() => ed.getMarkdown());
await p.click('.rb-check').catch(() => {});
await J(() => {
  const data = new DataTransfer();
  data.setData('text/plain', 'NEW');
  ed.root.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  ed.root.dispatchEvent(
    new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: 80, clientY: 60 }),
  );
});
T('a read-only page stays as it is', (await J(() => ed.getMarkdown())) === before, await J(() => ed.getMarkdown()));

// ── long pastes ───────────────────────────────────────────────────────────────────────────

const t = await J(() => {
  fresh();
  const data = new DataTransfer();
  data.setData('text/plain', '['.repeat(200000));
  const t = performance.now();
  ed.root.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  return performance.now() - t;
});
T('a paste of brackets', t < 1500, t);

// ── Word files ────────────────────────────────────────────────────────────────────────────

const word = await J(async () => {
  const { fromDocx, zip } = await import('/web/docx.js');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const file = (body) =>
    zip([['word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`]]);
  const list = (n) =>
    `<w:p><w:pPr><w:numPr><w:ilvl w:val="${n}"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>x</w:t></w:r></w:p>`;
  const out = [];
  for (const n of ['abc', '-1', '1000']) {
    fresh();
    ed.setContent(await fromDocx(await file(list(n))));
    out.push(ed.getText().trim());
  }
  out.push(
    await fromDocx(await file('<w:p>\x01</w:p>')).then(
      () => 'read',
      () => 'refused',
    ),
  );
  return out;
});
T('odd Word files', word.join() === 'x,x,x,refused', word);

T('and no script ran', !(await J(() => window.pwned)) && !p.errs.length, p.errs);
console.log(engine, 'safe ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
process.exit(bad ? 1 : 0);
