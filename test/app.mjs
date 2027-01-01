import { open, srv, base, engine } from './harness.mjs';
const { b, p, c } = await open('/web/index.html');
await p.waitForFunction('window.paragore');
p.setDefaultTimeout(6000);
await p.waitForTimeout(500);
let ok = 0,
  bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, i));
};
const md = () => p.evaluate(() => paragore.editor.getMarkdown());
const K = async (...k) => {
  for (const x of k) await p.keyboard.press(x);
};
const W = (s, o) => p.keyboard.type(s, o);
const shot = (n) => p.screenshot({ path: `/tmp/a-${n}.png` });
const first = await md();
// The first page draws its own blocks, although page view starts before they are known
await p.evaluate(() => {
  const e = paragore.editor;
  const l = e.doc.list('outline');
  e.scroller.scrollTop = e.doc.top(l.find((id, i) => !(i % 2) && e.doc.text(id) === 'Performance'));
});
await p.waitForTimeout(200);
T(
  'meter and race',
  (await p.locator('.speedo').count()) === 1 && (await p.locator('.race .job').count()) === 5,
  await p.locator('.race .job').count(),
);
await p.evaluate(() => (paragore.editor.scroller.scrollTop = 0));
await p.waitForTimeout(150);
await p.click('.rb-heading1 + .rb-paragraph', { position: { x: 400, y: 55 } });
await K('End');
await W(' Hello there.', { delay: 15 });
T('typed', (await md()).includes('260 KB engine. Hello there.'), (await md()).slice(0, 400));
await K('Enter');
await W('/');
await p.waitForTimeout(80);
await shot('slash');
await W('todo');
await p.waitForTimeout(80);
await K('Enter');
await W('from slash');
T(
  'slash',
  (await md()).includes('- [ ] from slash'),
  (await md()).slice(200, 460) + JSON.stringify(await p.evaluate(() => paragore.editor.state)),
);
await K('Shift+Home');
T(
  'bubble',
  await p
    .locator('.bubble')
    .waitFor({ timeout: 4000 })
    .then(
      () => true,
      () => false,
    ),
);
await shot('bubble');
await p.click('.bubble [aria-label=Bold]');
T('bubble bold', (await md()).includes('**from slash**'));
await p.keyboard.press('Control+k');
await p.waitForTimeout(80);
await W('example.com');
await K('Enter');
T('link', (await md()).includes('[**from slash**](https://example.com)'), (await md()).slice(300, 500));
// versions
await K('ArrowRight');
await p.click('#act-versions');
await p.waitForTimeout(200);
await p.locator('#when').evaluate((r) => {
  r.value = +r.min + 6;
  r.dispatchEvent(new Event('input'));
});
await p.waitForTimeout(100);
T(
  'past',
  (await md()).includes('260 KB engine. Hello') && !(await md()).includes('Hello there'),
  (await md()).slice(290, 420),
);
await shot('versions');
await p.locator('#when').evaluate((r) => {
  r.value = r.min;
  r.dispatchEvent(new Event('input'));
});
T('first version', (await md()) === first);
await p.click('text=Close');
T('back to now', (await md()).includes('Hello there.'));
await p.click('#act-versions');
await p.locator('#when').evaluate((r) => {
  r.value = r.min;
  r.dispatchEvent(new Event('input'));
});
await p.click('text=Compare with now');
await p.waitForTimeout(250);
await shot('review');
T('ins shown', (await p.locator('ins').count()) > 0);
for (let i = 0; i < 9 && (await p.locator('#review').isVisible()); i++) {
  await p.click('#review >> text=/^Reject$/');
  await p.waitForTimeout(100);
}
T('taken back', (await md()) === first, (await md()).slice(200, 420));
await K('Control+z');
// branch
await p.evaluate(() => {
  paragore.editor.setContent('# Plan\n\nThe quick brown fox jumps over the lazy dog.\n\nSecond paragraph.');
});
await p.click('#act-branch');
await p.waitForTimeout(250);
const S = p.locator('#side .rb-page');
await S.locator('.rb-paragraph')
  .first()
  .click({ position: { x: 3, y: 18 } });
await K('Home');
await W('Yesterday ');
await S.locator('.rb-paragraph').nth(1).click();
await K('End', 'Enter');
await W('Added on the branch.');
await p.locator('#main .rb-paragraph').first().click();
await K('End');
await W(' And ran.');
await p.waitForTimeout(80);
await shot('branch');
await p.click('#merge');
await p.waitForTimeout(300);
await shot('merged');
const m = await md();
T(
  'merge',
  m ===
    '# Plan\n\nYesterday The quick brown fox jumps over the lazy dog. And ran.\n\nSecond paragraph.\n\nAdded on the branch.',
  m,
);
await p.click('text=Accept all');
T('no marks left', (await p.locator('ins').count()) === 0);
await p.click('#act-authors');
await p.waitForTimeout(150);
await shot('authors');
await p.click('#act-authors');
// A redraw that nobody typed for, as when the authors are shown, leaves the caret where it is
await p.evaluate(() => {
  const e = paragore.editor;
  e.focus('end');
  for (const v of e.views.values()) v.ver = v.shape = -1;
  e.draw();
});
await p.waitForTimeout(100);
await W('!');
T('caret survives a redraw', (await md()).endsWith('Added on the branch.!'), await md());
await K('Backspace');
// table
await K('Control+End');
await K('Enter');
await p.click('#tools [aria-label=Table]');
await W('A');
await K('Tab');
await W('B');
await p.waitForTimeout(60);
await p.click('#tools [aria-label=Table]');
await p.click('text=Add a column');
await shot('table');
T('table', (await md()).includes('| A | B |  |'), await md());
// drag
await p.evaluate(() => paragore.editor.setContent('one\n\ntwo\n\nthree'));
await p.waitForTimeout(100);
const P = p.locator('#main .rb-paragraph');
const bb = await P.nth(0).boundingBox();
await p.mouse.move(bb.x + 40, bb.y + 10);
await p.waitForTimeout(60);
const g = await p.locator('#main .mv').boundingBox();
await p.mouse.move(g.x + 10, g.y + 12);
await p.mouse.down();
const b3 = await P.nth(2).boundingBox();
await p.mouse.move(b3.x + 40, b3.y + 30, { steps: 6 });
await p.waitForTimeout(50);
await shot('drag');
await p.mouse.up();
T('drag', (await md()) === 'two\n\nthree\n\none', await md());
// second tab
const q = await c.newPage();
q.on('pageerror', (e) => console.log('Q', e));
await p.evaluate(() => {
  // The page saves once more when it goes away.
  addEventListener('pagehide', () => localStorage.clear());
});
await p.goto(base + '/web/index.html');
await p.waitForFunction('window.paragore');
await q.goto(base + '/web/index.html');
await q.waitForFunction('window.paragore');
await q.waitForTimeout(700);
await p.bringToFront();
await p.click('.rb-heading1 + .rb-paragraph');
await K('End');
await W(' from tab one');
await p.waitForTimeout(400);
T('sync', (await q.evaluate(() => paragore.editor.getMarkdown())).includes('from tab one'));
await q.bringToFront();
await q.click('.rb-heading1');
await q.evaluate(() => paragore.editor.run((d) => d.select(0, d.info(0).length)));
await q.keyboard.type(' two');
await q.waitForTimeout(500);
const [x, y] = [await md(), await q.evaluate(() => paragore.editor.getMarkdown())];
T('sync both', x === y && x.includes('# Paragore two'), x.slice(0, 60));
await shot('peer');
await q.close();
// book
await p.bringToFront();
await p.click('#act-open');
await p.waitForTimeout(80);
await shot('menu');
await p.click('text=562,000 words');
await p.waitForFunction(() => paragore.editor.state.words > 500000, null, { timeout: 20000 });
await p.waitForTimeout(400);
T('book opens clean', await p.locator('[aria-label=Undo]').isDisabled());
await shot('book');
await p.evaluate(() => {
  const e = paragore.editor;
  e.scroller.scrollTop = e.doc.height() / 2;
});
await p.waitForTimeout(300);
await p.locator('#main .rb-paragraph').nth(4).click();
await W('Blood ', { delay: 20 });
await p.waitForTimeout(100);
await K('Control+f');
await W('natasha');
await p.waitForTimeout(300);
await shot('find');
T(
  'find',
  (await p.locator('.find output').textContent()).match(/^[\d,]+ found/),
  await p.locator('.find output').textContent(),
);
console.log(await p.locator('.find output').textContent(), await p.locator('#speed').textContent());
await K('Enter', 'Enter');
await p.waitForTimeout(200);
await shot('hit');
await K('Escape');
// Undo with nothing focused.
{
  await p.evaluate(() => paragore.editor.setContent('# One\n\ntwo'));
  await p.click('.rb-heading1 + .rb-paragraph');
  const was = await md();
  await W('zz');
  await p.evaluate(() => document.activeElement.blur());
  await K('Control+z');
  T('undo without focus', (await md()) === was);
  await K('Control+Shift+z');
  T('redo without focus', (await md()) !== was);
}
// Keys that come faster than the screen: nothing is drawn between the slash and Enter.
await p.evaluate(() => {
  const e = paragore.editor;
  e.setContent('');
  e.focus('start');
  for (const c of '/todo') e.run((d) => d.insert(c, 1));
  e.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  e.run((d) => d.insert('in time', 1));
});
T('menu before a frame', (await md()).trim() === '- [ ] in time', await md());
// Undo after the page was closed and opened again.
await p.click('#act-open');
await p.click('text=New page');
await p.waitForTimeout(200);
await W('kept', { delay: 5 });
await p.waitForTimeout(1500);
await W(' and more', { delay: 5 });
await p.waitForTimeout(1200);
await p.reload();
await p.waitForFunction('window.paragore');
await p.waitForTimeout(900);
T('page came back', (await md()).trim() === 'kept and more', await md());
await K('Control+z');
T('undo after reload', (await md()).trim() === 'kept', await md());
await K('Control+Shift+z');
T('redo after reload', (await md()).trim() === 'kept and more', await md());
// A contract that came back with changes
await p.goto(p.url().split('#')[0] + '#p-contract');
await p.reload();
await p.waitForFunction(() => window.paragore?.page === 'p-contract' && paragore.editor.comments.list().length === 3);
T('contract', await p.evaluate(() => paragore.editor.doc.list('changes').length === 6));
await p.click('#review >> text=Accept all');
T(
  'contract accepted',
  (await md()).includes('| Platform | $4,600 |') && !(await md()).includes('24 hours'),
  await md(),
);
// A trip through Word changes nothing, and what the other side changed there is all that shows
const trip = await p.evaluate(async () => {
  const { toDocx, fromDocx } = await import('/web/docx.js');
  const { compare } = await import('/web/compare.js');
  const ed = paragore.editor;
  ed.setContent(ed.getMarkdown());
  const word = async (json) => fromDocx(new Uint8Array(await new Blob([await toDocx(json)]).arrayBuffer()));
  const same = compare(ed, await word(ed.getJSON()));
  const theirs = JSON.parse(
    JSON.stringify(ed.getJSON())
      .replace('$4,600', '$9,100')
      .replace('{"kind":"var","value":"Client"}', '{"kind":"var","value":"Buyer"}'),
  );
  return [same, compare(ed, await word(theirs))].join();
});
T('a contract through Word', trip === '0,2', trip);
console.log(engine, 'app ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
