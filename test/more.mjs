import { open, srv, base, engine } from './harness.mjs';
import { fake } from './fake.mjs';
import fs from 'fs';
import { fileURLToPath } from 'node:url';
let ok = 0,
  bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, String(i).slice(0, 500)));
};
const { b, p, c } = await open('/test/page.html');
await c.addInitScript(fake);
const go = async (x, u = 'ana', h = '') => {
  x.setDefaultTimeout(6000);
  await x.goto(base + '/web/index.html?u=' + u + h);
  await x.waitForFunction('window.blooddocs');
  await x.waitForTimeout(400);
};
const tab = async (u, h) => {
  const x = await c.newPage();
  x.on('pageerror', (e) => console.log('Q', String(e).slice(0, 300)));
  await go(x, u, h);
  return x;
};
await go(p);
const q = await tab('bia');
const md = (x) => x.evaluate(() => blooddocs.editor.getMarkdown());
const J = (x, f, a) => x.evaluate(f, a);
const type = async (x, s, o) => {
  await x.bringToFront();
  await x.keyboard.type(s, o);
};
// two people, by name
await p.bringToFront();
await p.click('.rb-heading1');
await p.evaluate(() => blooddocs.editor.run((d) => d.select(0, d.info(0).length)));
await type(p, ' one', { delay: 15 });
await p.waitForTimeout(500);
T('room sync', (await md(q)).startsWith('# Blood Docs one'), await md(q));
T(
  'names',
  (await q.locator('#here').textContent()).includes('Ana Lima') &&
    (await p.locator('#here').textContent()).includes('Bia Reis'),
  await q.locator('#here').textContent(),
);
T('named caret', (await q.locator('.rb-peer span').first().textContent()) === 'Ana Lima');
await Promise.all([
  p.keyboard.type(' AAAA', { delay: 10 }),
  J(q, async () => {
    const e = blooddocs.editor;
    e.doc.select(0, 0);
    for (const c of 'BBBB') {
      e.run((d) => d.insert(c, 1), { focus: false });
      await new Promise((r) => setTimeout(r, 12));
    }
  }),
]);
await p.waitForTimeout(600);
T(
  'at once',
  (await md(p)) === (await md(q)) && (await md(p)).startsWith('# BBBBBlood Docs one AAAA'),
  (await md(p)).slice(0, 60) + ' | ' + (await md(q)).slice(0, 60),
);
await p.click('#act-authors');
await p.waitForTimeout(250);
T(
  'authors by name',
  /You \d.*Bia Reis 4/.test(await p.locator('#here').textContent()),
  await p.locator('#here').textContent(),
);
await p.click('#act-authors');
// the database: a new person with an empty browser sees it all, and the room is not what brings it
await p
  .waitForFunction(() => document.querySelector('#saved').textContent === 'Saved', null, { timeout: 8000 })
  .catch(() => {});
T('says saved', (await p.locator('#saved').textContent()) === 'Saved', await p.locator('#saved').textContent());
const want = await md(p);
const clean = async () =>
  J(p, () =>
    Object.keys(localStorage)
      .filter((k) => !k.startsWith('fdb:'))
      .forEach((k) => localStorage.removeItem(k)),
  );
await q.close();
await p.goto('about:blank');
await p.goto(base + '/web/index.html?u=ana&off=room');
await p.waitForFunction('window.blooddocs');
await clean();
await p.goto(base + '/web/index.html?u=caio&off=room');
await p.waitForFunction('window.blooddocs');
await p.waitForTimeout(700);
T('kept in the database', (await md(p)) === want, (await md(p)).slice(0, 80));
// both offline from each other, both save, nothing is lost
const r = await tab('bia', '&off=room');
await p.bringToFront();
await p.click('.rb-heading1');
await p.keyboard.press('End');
await type(p, ' caio');
await r.bringToFront();
await r.click('.rb-heading1');
await r.keyboard.press('Home');
await type(r, 'bia ');
await r.waitForTimeout(3200);
T(
  'both saves kept',
  (await md(p)) === (await md(r)) && /bia/.test(await md(p)) && /caio/.test(await md(p)),
  (await md(p)).slice(0, 60) + ' | ' + (await md(r)).slice(0, 60),
);
await r.close();
// someone who may only look keeps their own copy here, and the shared one stays as it was
const v = await tab('caio', '&view&off=room');
const db0 = await J(v, () => fakeDb());
await v.click('.rb-heading1');
await v.keyboard.press('End');
await type(v, ' mine');
await v.waitForTimeout(2200);
T(
  'viewer is told',
  (await v.locator('#saved').textContent()).startsWith('Saved in this browser'),
  await v.locator('#saved').textContent(),
);
T('shared copy untouched', (await J(v, () => fakeDb())) === db0);
const vm = await md(v);
await v.reload();
await v.waitForFunction('window.blooddocs');
await v.waitForTimeout(500);
T('viewer keeps it', (await md(v)) === vm);
await v.close();
// pages
await go(p);
const c1 = await J(p, () => blooddocs.page);
await p.click('#act-open');
await p.click('text=New page');
await p.waitForTimeout(200);
await type(p, '# My page');
await p.keyboard.press('Enter');
await type(p, 'hello');
await p.waitForTimeout(1900);
const url = p.url();
T('page address', /#p-/.test(url), url);
await p.reload();
await p.waitForFunction('window.blooddocs');
await p.waitForTimeout(500);
T('page kept', (await md(p)) === '# My page\n\nhello', await md(p));
await p.click('#act-open');
T('page listed', (await p.locator('.menu button:has-text("My page")').count()) === 1);
await p.screenshot({ path: '/tmp/b-open.png' });
await p.keyboard.press('Escape');
const s2 = await tab('bia');
await s2.click('#act-open');
T('others see the page', (await s2.locator('.menu button:has-text("My page")').count()) === 1);
await s2.click('.menu button:has-text("My page")');
await s2.waitForTimeout(500);
T('others open it', (await md(s2)) === '# My page\n\nhello', await md(s2));
// comments between two people
await p.bringToFront();
await p.locator('.rb-paragraph').last().click();
await p.keyboard.press('Control+a');
await J(p, () => {
  const e = blooddocs.editor;
  const id = e.doc.next(0);
  e.run((d) => d.select(id, 0, id, 5));
});
await p.waitForTimeout(200);
await p.click('.bubble [aria-label=Comment]');
await type(p, 'Is this right?');
await p.keyboard.press('Enter');
await p.waitForTimeout(200);
T('thread opens', await p.locator('.thread').isVisible());
await p.screenshot({ path: '/tmp/b-comment.png' });
await p.waitForTimeout(400);
await s2.bringToFront();
await s2
  .locator('.rb-paragraph')
  .last()
  .click({ position: { x: 12, y: 16 } });
await s2.waitForTimeout(200);
if (!(await s2.locator('.thread').count()))
  console.log(
    await J(s2, () =>
      JSON.stringify([blooddocs.editor.comments.list(), blooddocs.editor.state, [...blooddocs.editor.doc.map()]]),
    ),
  );
T(
  'the other sees it',
  (await s2.locator('.thread').textContent()).includes('Ana Lima') &&
    (await s2.locator('.thread').textContent()).includes('Is this right?'),
  await s2.locator('.thread').count(),
);
await s2.fill('#reply', 'Yes.');
await s2.keyboard.press('Enter');
await s2.waitForTimeout(500);
T(
  'reply comes back',
  (await p.locator('.thread').textContent()).includes('Bia Reis') &&
    (await p.locator('.thread').textContent()).includes('Yes.'),
  await p.locator('.thread').textContent(),
);
await p.bringToFront();
await p.click('text=Resolve');
T('resolved', (await J(p, () => blooddocs.editor.comments.at(blooddocs.editor.doc.next(0), 2).length)) === 0);
// mention, emoji, formula
await p.locator('.rb-paragraph').last().click();
await p.keyboard.press('End');
await type(p, ' @bi');
await p.waitForTimeout(200);
await p.keyboard.press('Enter');
await type(p, 'and :rock');
await p.waitForTimeout(100);
await p.keyboard.press('Enter');
T('mention and emoji', (await md(p)).endsWith('hello @Bia Reis and 🚀'), await md(p));
await type(p, ' $a+b$ ok');
T('formula', (await md(p)).endsWith('$a+b$ ok'), await md(p));
await p.click('.rb-atom-math');
await p.waitForTimeout(150);
await p.fill('#bubble-in', 'a-b');
await p.keyboard.press('Enter');
T('formula edited', (await md(p)).endsWith('$a-b$ ok'), await md(p));
// voice
await p.keyboard.press('End');
await p.click('#mic');
await J(p, () => {
  voice.onPartial({ text: 'spoken' });
  voice.onFinal({ text: 'spoken words' });
});
T('voice', (await md(p)).endsWith('ok spoken words'), await md(p));
await p.click('#mic');
// files out and in
for (const k of ['Word', 'Markdown', 'HTML', 'Tiptap JSON']) {
  await p.click('#act-more');
  await p.click('.menu >> text=/^Download$/');
  await p.click('.menu >> text=/^' + (k === 'Tiptap JSON' ? 'Tiptap JSON' : k) + '/');
  await p.waitForTimeout(150);
}
T(
  'downloads',
  (await J(p, () => savedFiles.map((x) => x.filename).join())) === 'My page.docx,My page.md,My page.html,My page.json',
  await J(p, () => savedFiles.map((x) => x.filename).join()),
);
await p.setInputFiles('#paper', fileURLToPath(new URL('word.docx', import.meta.url)));
await p.waitForTimeout(500);
T('opens Word', (await md(p)).startsWith('# Plan\n\n## Second'), await md(p));
await p.screenshot({ path: '/tmp/b-word.png' });
await p.setInputFiles('#pic', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') });
await p.waitForTimeout(200);
T('picture stored', (await md(p)).includes('/web/app.css?pic'), await md(p));
// AI edits what is selected
await go(p);
await p.locator('.rb-heading2 + .rb-paragraph').first().click();
await J(p, () => {
  const e = blooddocs.editor;
  const id = e.state.focus;
  e.run((d) => d.select(id, 0, id, d.info(id).length));
});
await p.waitForTimeout(250);
await p.locator('.bubble .ask').dispatchEvent('mousedown');
await p.waitForTimeout(80);
await type(p, 'make it warmer');
await p.keyboard.press('Enter');
await p.waitForTimeout(500);
await p.screenshot({ path: '/tmp/b-ai.png' });
T(
  'AI edits',
  (await md(p)).includes('crimson models') &&
    (await p.locator('ins').count()) >= 2 &&
    (await p.locator('del').count()) >= 1,
);
await p.click('text=Reject all');
T('AI undone', (await md(p)).includes('and several models') && !(await md(p)).includes('crimson'));
// AI writes in three places while a person types in a fourth
await p.click('#act-open');
await p.click('text=New page');
await p.waitForTimeout(150);
await J(p, () => {
  blooddocs.editor.setContent('alpha\n\nbeta\n\ngamma\n\ndelta');
  window.pace = 60;
  window.answer =
    '## Why\n\nBecause **red** ink.\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```js\nlet x = 1\n\nx++\n```\n\nThe end.';
});
for (const i of [0, 1, 2]) {
  await J(
    p,
    (i) => {
      const e = blooddocs.editor;
      const want = ['alpha', 'beta', 'gamma'][i];
      for (let id = 0; id !== null; id = e.doc.next(id))
        if (e.doc.describe(id).text === want) {
          e.run((d) => d.select(id, want.length));
          break;
        }
    },
    i,
  );
  await p.keyboard.press('Control+j');
  await p.waitForTimeout(60);
  await p.fill('#bubble-in', 'explain');
  await p.keyboard.press('Enter');
}
await J(p, () => {
  const e = blooddocs.editor;
  for (let id = 0; id !== null; id = e.doc.next(id))
    if (e.doc.describe(id).text === 'delta') {
      e.run((d) => d.select(id, 5));
      break;
    }
});
await type(p, ' typed by a person', { delay: 20 });
await p.screenshot({ path: '/tmp/b-writers.png' });
T(
  'three at once',
  (await p.locator('#writing').textContent()).includes('3 places') || (await p.locator('.rb-peer').count()) >= 2,
  await p.locator('#writing').textContent(),
);
await p.waitForFunction(() => !blooddocs.writers.all.size, null, { timeout: 15000 });
await p.waitForTimeout(200);
const one =
  '## Why\n\nBecause **red** ink.\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```js\nlet x = 1\n\nx++\n```\n\nThe end.';
T(
  'AI writes',
  (await md(p)) === ['alpha', one, 'beta', one, 'gamma', one, 'delta typed by a person'].join('\n\n'),
  await md(p),
);
T('to review', await p.locator('#review').isVisible());
await p.click('text=Accept all');
await s2.bringToFront();
const pg = await J(p, () => blooddocs.page);
await J(s2, (x) => blooddocs.open(x), pg);
await s2.waitForTimeout(2000);
T('others get it', (await md(s2)) === (await md(p)), (await md(s2)).slice(-200));
await p.bringToFront();
await p.click('#act-authors');
await p.waitForTimeout(250);
T('AI is an author', /AI \d+/.test(await p.locator('#here').textContent()), await p.locator('#here').textContent());
await p.click('#act-authors');
// AI works on the whole document through tools, while a person types
await J(p, () => {
  window.pace = 8;
  blooddocs.editor.setContent(
    '# Plan\n\nThe quick brown fox **jumps** over teh lazy dog.\n\n- [ ] call Ana\n- [ ] call Bia\n\nteh end of teh story.\n\nLast.',
  );
  window.answer = 'I fixed three typos and added a section.';
  window.plan = [
    ['outline', {}],
    ['find', { text: 'teh' }],
    [
      'replace',
      (d) => ({ block: +d[1].match(/\[(\d+)\] paragraph: The/)[1], old: 'over teh lazy', new: 'over the lazy' }),
    ],
    ['replace', (d) => ({ block: +d[1].match(/\[(\d+)\] paragraph: teh/)[1], old: 'teh', new: 'the' })],
    ['replace_all', { old: 'teh', new: 'the' }],
    ['read', { from: 0 }],
    [
      'insert',
      (d) => ({ after: +d[5].match(/\[(\d+)\] paragraph: Last/)[1], markdown: '## Next\n\n1. Ship\n2. Rest' }),
    ],
    ['comment', (d) => ({ block: +d[5].match(/\[(\d+)\] todo open: call Ana/)[1], words: 'Ana', text: 'Which Ana?' })],
    ['rewrite', (d) => ({ block: +d[5].match(/\[(\d+)\] todo open: call Bia/)[1], markdown: 'call Bia on Monday' })],
    ['read', { from: 99999 }],
  ];
});
await J(p, () => blooddocs.editor.focus('end'));
await p.keyboard.press('Control+j');
await p.waitForTimeout(60);
await p.fill('#bubble-in', 'fix the typos');
await p.click('text=Whole document');
await J(p, async () => {
  const e = blooddocs.editor;
  for (const c of ' typed') {
    e.run(
      (d) => {
        const l = d.at(d.state().blocks - 1);
        let id = 0;
        for (; id !== null; id = d.next(id)) if (d.text(id).startsWith('Last.')) break;
        d.select(id, d.info(id).length);
        d.insert(c, 1);
      },
      { focus: false },
    );
    await new Promise((r) => setTimeout(r, 20));
  }
});
await p.waitForFunction(() => !blooddocs.writers.all.size, null, { timeout: 9000 });
await p.waitForTimeout(150);
T(
  'agent',
  (await md(p)) ===
    '# Plan\n\nThe quick brown fox **jumps** over the lazy dog.\n\n- [ ] call Ana\n- [ ] call Bia on Monday\n\nthe end of the story.\n\nLast. typed\n\n## Next\n\n1. Ship\n2. Rest',
  await md(p),
);
const did = await J(p, () => did);
T(
  'agent answers',
  did[1].startsWith('3 matches in 2 blocks') &&
    did[3].startsWith('ERROR Those words appear more') &&
    did[4] === 'Replaced 2' &&
    did[9].startsWith('ERROR There is no block'),
  JSON.stringify(did),
);
T(
  'agent says',
  (await p.locator('#answer').textContent()).includes('three typos') && (await p.locator('#review').isVisible()),
);
await p.screenshot({ path: '/tmp/b-agent.png' });
T(
  'agent comments',
  (await J(p, () =>
    blooddocs.editor.comments
      .list()
      .filter((c) => !c.done)
      .map((c) => blooddocs.editor.comments.quote(c) + c.messages[0].by)
      .join(),
  )) === 'Anaai',
  await J(p, () => JSON.stringify(blooddocs.editor.comments.list())),
);
await p.click('#answer >> text=Close');
await p.click('text=Reject all');
await p.waitForTimeout(100);
T(
  'agent taken back',
  (await md(p)).includes('over teh lazy dog') &&
    (await md(p)).includes('- [ ] call Bia\n') &&
    !(await md(p)).includes('Ship'),
  await md(p),
);
// a sentence continued
await J(p, () => {
  blooddocs.editor.setContent('The scribe');
  blooddocs.editor.focus('end');
  window.answer = ' dipped the pen again.';
});
await p.keyboard.press('Alt+Enter');
await p.waitForTimeout(250);
T('ghost', (await p.locator('[data-ghost=" dipped the pen again."]').count()) === 1 && (await md(p)) === 'The scribe');
await p.keyboard.press('Tab');
T('ghost taken', (await md(p)) === 'The scribe dipped the pen again.', await md(p));
await p.keyboard.press('Alt+Enter');
await p.waitForTimeout(200);
await type(p, '!');
await p.waitForTimeout(60);
T('ghost dropped', (await p.locator('[data-ghost]').count()) === 0 && (await md(p)).endsWith('again.!'), await md(p));
await J(p, () => {
  window.answer = '## Why\n\n' + 'Because **red** ink stays. '.repeat(12);
  blooddocs.editor.setContent('delta typed by a person');
});
// stop it halfway
await J(p, () => {
  window.pace = 60;
  const e = blooddocs.editor;
  e.focus('end');
});
await p.keyboard.press('Control+j');
await p.waitForTimeout(60);
await p.fill('#bubble-in', 'go');
await p.keyboard.press('Enter');
await p.waitForTimeout(900);
await p.click('text=Stop');
await p.waitForTimeout(400);
const half = await md(p);
await p.waitForTimeout(500);
T('stops', half === (await md(p)) && /person\n\n#/.test(half), half.slice(-80));
if (await p.locator('#review').isVisible()) await p.click('text=Reject all');
// suggestions
await p.click('#mode');
await p.click('.choices >> text=Suggesting');
await J(p, () => blooddocs.editor.focus('end'));
await type(p, ' offered');
await p.waitForTimeout(300);
T(
  'suggested',
  (await p.locator('ins').count()) > 0 && /in 1 block/.test(await p.locator('#review').textContent()),
  await p.locator('#review').textContent(),
);
T('says who', /You: add/.test(await p.locator('.bubble').textContent()), await p.locator('.bubble').textContent());
await p.click('.bubble >> text=Reject');
T('suggestion refused', !(await md(p)).includes('offered') && (await p.locator('ins').count()) === 0);
await type(p, ' offered');
await p.waitForTimeout(200);
await p.click('#review >> text=Accept all');
T('suggestion accepted', (await md(p)).includes('offered') && (await p.locator('ins').count()) === 0);
await p.click('#mode');
await p.click('.choices >> text=Editing');
await type(p, ' plain');
T('writes again', (await p.locator('ins').count()) === 0 && (await p.locator('#review').isHidden()));
// delete a page for everyone
await p.click('#act-open');
await p.click('text=Delete this page');
await p.click('text=for good');
await p.waitForTimeout(500);
T('deleted', await J(p, (x) => !fakeDb().includes(x), pg));
await s2.close();
// crash recovery
await p.locator('.rb-todo').first().click();
await p.keyboard.press('End');
await p.keyboard.type('Q');
const before = await md(p);
await J(p, () => {
  const e = blooddocs.editor;
  e.run(() => {
    throw new WebAssembly.RuntimeError('unreachable');
  });
});
await p.waitForTimeout(100);
T('recovered', (await md(p)) === before);
await p.keyboard.type('Z');
T('types after', (await md(p)) !== before);
// malformed bytes from a stranger
const codes = await J(p, () => {
  const d = blooddocs.editor.doc;
  const good = d.since(0);
  const out = {};
  let trap = 0;
  for (let i = 0; i < 400; i++) {
    const x = blooddocs.Doc;
    const f = new x(blooddocs.engine, 99);
    const b = good.slice(0, Math.floor(Math.random() * good.length));
    for (let k = 0; k < 3; k++) b[Math.floor(Math.random() * b.length)] = Math.floor(Math.random() * 256);
    try {
      const c = f.apply(b);
      out[c] = (out[c] ?? 0) + 1;
    } catch (e) {
      trap++;
      out.msg = String(e);
    }
  }
  return { out, trap };
});
T('no traps on bad bytes', codes.trap === 0, JSON.stringify(codes));
// race in the page
await J(p, () => {
  const e = blooddocs.editor;
  for (let id = 0; id !== null; id = e.doc.next(id)) {
    const i = e.doc.info(id);
    if (i.type === 13 && e.doc.string(i.data).includes('race')) {
      e.scroller.scrollTop = e.doc.top(id) - 20;
      break;
    }
  }
});
await p.waitForTimeout(300);
{
  const was = await md(p);
  await p.focus('#race-size');
  for (const k of ['a', 'Backspace', 'Tab']) await p.keyboard.press(k);
  T('fields keep their keys', (await md(p)) === was);
}
await p.click('#race-size');
await p.click('.choices button >> nth=0');
await p.click('#race-go');
await p.waitForFunction(() => document.querySelector('#race-go').textContent === 'Run it again', null, {
  timeout: 90000,
});
await p.screenshot({ path: '/tmp/b-race.png' });
const said = await p.locator('.race p').textContent();
T('race', said.includes('the same HTML'), said);
console.log(engine, 'more ok', ok, 'bad', bad, 'errs', p.errs.length);
if (engine === 'chromium') {
  const ph = await b.newContext({
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    colorScheme: 'light',
  });
  const m = await ph.newPage();
  m.on('pageerror', (e) => console.log('M', String(e)));
  await m.goto(base + '/web/index.html');
  await m.waitForFunction('window.blooddocs');
  await m.waitForTimeout(600);
  await m.screenshot({ path: '/tmp/m1.png' });
  const w = await m.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  if (w[0] > w[1]) console.log('overflow', w);
  await m.evaluate(() => {
    blooddocs.editor.scroller.scrollTop = 1500;
  });
  await m.waitForTimeout(300);
  await m.screenshot({ path: '/tmp/m2.png' });
  const dk = await b.newContext({ viewport: { width: 1000, height: 760 }, colorScheme: 'dark' });
  const d = await dk.newPage();
  await d.goto(base + '/web/index.html');
  await d.waitForFunction('window.blooddocs');
  await d.waitForTimeout(600);
  await d.screenshot({ path: '/tmp/d1.png' });
}
await b.close();
srv.close();
