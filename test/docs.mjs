// The docs page and every example on it, with a scripted model.
import { open, base, srv, engine } from './harness.mjs';
import { fake } from './fake.mjs';
let ok = 0,
  bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, String(i).slice(0, 500)));
};
const { b, p, c } = await open('/test/page.html');
await c.addInitScript(fake);
p.setDefaultTimeout(6000);
const J = (f, a) => p.evaluate(f, a);
const md = () => J(() => blooddocs.editor.getMarkdown());
await p.goto(base + '/web/index.html#docs');
await p.waitForFunction('window.blooddocs');
await p.waitForTimeout(500);
T('opens at the docs', (await md()).startsWith('# Documentation'));
T('contents', (await p.locator('#toc button').count()) > 20, await p.locator('#toc button').count());
await p.screenshot({ path: '/tmp/doc1.png' });
// The outline follows the reader, opens the part on screen, and a click brings its heading up
T('outline starts at the title', (await p.locator('#toc .on').textContent()) === 'Documentation');
T('parts are closed', !(await p.locator('#toc button', { hasText: 'React' }).isVisible()));
await p.locator('#toc button', { hasText: 'Quick start' }).click();
await p.waitForTimeout(150);
T('outline follows', (await p.locator('#toc .on').textContent()) === 'Quick start');
T('part opens', await p.locator('#toc button', { hasText: 'React' }).isVisible());
await p.locator('#toc button', { hasText: 'Limitations' }).click();
await p.waitForTimeout(150);
T('outline reaches the end', (await p.locator('#toc .on').textContent()) === 'Limitations');
await p.locator('#toc button', { hasText: 'Quick start' }).click();
await p.waitForTimeout(150);
{
  const y = await J(
    () =>
      [...document.querySelectorAll('.rb-heading2')]
        .find((x) => x.textContent === 'Quick start')
        .getBoundingClientRect().top - blooddocs.editor.scroller.getBoundingClientRect().top,
  );
  T('the heading comes up', y > -40 && y < 30, y);
}
// What the engine believes about heights is what the browser drew, also after the fonts came
{
  const off = await J(
    () => blooddocs.editor.shown.filter((v) => Math.abs(v.h - v.el.offsetHeight - (v.lead ?? 0)) > 1.5).length,
  );
  T('heights are real', off === 0, off);
}
// The button of a block of code copies its text and nothing else
await J(() => {
  navigator.clipboard.writeText = async (s) => {
    window.copied = s;
  };
});
await p
  .locator('.rb-code', { hasText: 'loadEngine, Editor' })
  .first()
  .locator('.rb-copy')
  .dispatchEvent('mousedown', { button: 0 });
await p.locator('.rb-code', { hasText: 'loadEngine, Editor' }).first().locator('.rb-copy').click();
await p.waitForTimeout(80);
T(
  'copies code',
  await J(() => window.copied?.startsWith("import { loadEngine, Editor } from 'blooddocs'")),
  await J(() => window.copied),
);
const go = async (name) => {
  if (!(await J(() => blooddocs.page)).startsWith('docs')) await p.click('#act-docs');
  await p.waitForTimeout(250);
  await J((n) => {
    const e = blooddocs.editor;
    for (let id = 0; id !== null; id = e.doc.next(id)) {
      const i = e.doc.info(id);
      if (i.type === 13 && e.doc.string(i.data).includes('"name":"' + n + '"')) {
        e.scroller.scrollTop = e.doc.top(id) - 300;
        break;
      }
    }
  }, name);
  await p.waitForTimeout(200);
  if (name === 'mirror') await p.screenshot({ path: '/tmp/doc2.png' });
  await p
    .locator('.run button')
    .filter({
      hasText: {
        team: 'Four',
        best: 'three versions',
        critic: 'my draft',
        mirror: 'Portuguese',
        living: 'on a page',
        mate: 'colleague',
        novel: 'War and Peace',
      }[name],
    })
    .click();
};
await J(() => {
  window.answer = 'Some words about **it**.\n\n- a\n- b';
  window.pace = 20;
});
await go('team');
await p.waitForTimeout(300);
await p.screenshot({ path: '/tmp/doc-team.png' });
await p.waitForFunction(() => !blooddocs.writers.all.size);
T(
  'team',
  (await md()) ===
    '# A short field guide to octopuses\n\n' +
      [1, 2, 3, 4].map((i) => `## Part ${i}\n\nSome words about **it**.\n\n- a\n- b`).join('\n\n'),
  await md(),
);
await go('best');
await p.waitForSelector('#side .rb-page');
T(
  'three versions',
  (await p.locator('#side .head button').count()) === 4,
  await p.locator('#side .head button').count(),
);
await p.click('#side .head button:has-text("2")');
await p.click('text=Use this one');
T('merged', await p.locator('#side').isHidden());
await J(() => {
  window.plan = [
    ['find', { text: '120%' }],
    ['comment', (d) => ({ block: +/\[(\d+)\]/.exec(d[0])[1], words: '120%', text: 'More than all of them?' })],
  ];
  window.answer = 'One number cannot be right.';
});
await go('critic');
await p.waitForSelector('#answer');
T('critic', (await J(() => blooddocs.editor.comments.list().length)) === 1);
await p.screenshot({ path: '/tmp/doc-critic.png' });
await p.click('#answer >> text=Close');
await go('mirror');
await p.waitForTimeout(500);
T(
  'mirror',
  (await J(() => blooddocs.side.getMarkdown())) ===
    '# LETTER FROM THE COAST\n\nWE ARRIVED LATE, AND THE HARBOUR WAS ALREADY DARK.\n\nWRITE HERE, AND WATCH THE OTHER SIDE.',
  await J(() => blooddocs.side.getMarkdown()),
);
await p.locator('#main .rb-paragraph').last().click();
await p.keyboard.press('End');
await p.keyboard.type(' ok then');
await p.waitForTimeout(1900);
T(
  'mirror follows',
  (await J(() => blooddocs.side.getMarkdown())).endsWith('SIDE. OK THEN'),
  await J(() => blooddocs.side.getMarkdown()),
);
await p.screenshot({ path: '/tmp/doc-mirror.png' });
await p.click('#side .head >> text=Close');
await J(() => {
  window.plan = [['read', { from: 0 }]];
  window.answer = 'Payments, emails and tests.';
});
await go('living');
await p.waitForTimeout(600);
T(
  'living',
  (await p.locator('.rb-living p').textContent()) === 'Payments, emails and tests.' &&
    (await md()).includes('"text":"Payments, emails and tests."'),
  await p.locator('.rb-living p').textContent(),
);
await J(() => {
  window.plan = [['find', { text: 'bread' }]];
  window.answer = 'Sorted, and the total is 17.';
});
await go('mate');
await p.waitForTimeout(1600);
T('mate', (await md()).includes('add a total ✓ Sorted, and the total is 17.'), await md());
await J(() => {
  window.plan = [['find', { text: 'comet' }]];
  window.answer = 'He looks up at it.';
});
await go('novel');
await p.waitForSelector('#answer', { timeout: 15000 });
T('novel', (await J(() => did[0])).includes('matches'), await J(() => did[0].slice(0, 80)));
console.log(engine, 'docs ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
