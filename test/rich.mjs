import { open, srv, engine } from './harness.mjs';
const { b, p } = await open('/test/page.html');
await p.waitForFunction('window.ready');
let ok = 0,
  bad = 0;
const md = () => p.evaluate(() => ed.getMarkdown());
const html = () => p.evaluate(() => ed.getHTML());
const eq = (n, g, want) => {
  if (g === want) ok++;
  else {
    bad++;
    console.log('FAIL', n, '\n  got ', JSON.stringify(g).slice(0, 700), '\n  want', JSON.stringify(want));
  }
};
const T = (n, x, i = '') => eq(n, x ? true : i || false, true);
const K = async (...k) => {
  for (const x of k) await p.keyboard.press(x);
};
const W = (s) => p.keyboard.type(s);
const clear = async (c = '') => {
  await p.evaluate((c) => {
    ed.setContent(c);
    ed.focus();
  }, c);
};
const caret = () =>
  p.evaluate(() => {
    const s = ed.state;
    return s.focusOffset;
  });
p.setDefaultTimeout(4000);
await p.click('.rb-page');
// lines and lists in a cell
await clear();
await p.evaluate(() => ed.exec('table', 2, 2));
await W('A');
await K('Enter');
await W('- one');
await K('Enter');
await W('two');
await K('Enter', 'Enter');
await W('after');
await K('Tab');
await W('B');
eq(
  'cell blocks',
  await html(),
  '<table><tbody><tr><th><p>A</p><ul><li>one</li><li>two</li></ul><p>after</p></th><th>B</th></tr><tr><td></td><td></td></tr></tbody></table><p></p>',
);
await K('Shift+Tab', 'ArrowLeft');
await p.evaluate(() => {
  const s = ed.state;
  const v = ed.views.get(s.focus);
  const b = v.boxes[1];
  ed.doc.select(s.focus, b.o);
  ed.st = null;
  ed.showCaret();
});
await K('Backspace');
eq(
  'bs unlists',
  await html(),
  '<table><tbody><tr><th><p>A</p><p>one</p><ul><li>two</li></ul><p>after</p></th><th>B</th></tr><tr><td></td><td></td></tr></tbody></table><p></p>',
);
await K('Backspace');
T('bs joins lines', (await html()).includes('<p>Aone</p>'), await html());
await clear();
await p.evaluate(() => ed.exec('table', 2, 2));
await W('[] do it');
await p.click('.rb-ln .rb-check');
T('todo in cell', (await html()).includes('data-checked="true"'), await html());
// arrows and typing in a cell with lines
await K('End');
await K('Enter');
await W('x');
T('todo goes on', (await html()).match(/data-checked/g)?.length === 2, await html());
// merge, split, columns
await clear('| a | b | c |\n| --- | --- | --- |\n| d | e | f |\n| g | h | i |');
await p.evaluate(() => {
  const r = ed.doc.next(0);
  ed.doc.select(0, 2, r, 5);
  ed.st = null;
  ed.exec('mergeCells');
});
eq(
  'merge',
  await html(),
  '<table><tbody><tr><th>a</th><th colspan="2" rowspan="2"><p>b</p><p>c</p><p>e</p><p>f</p></th></tr><tr><td>d</td></tr><tr><td>g</td><td>h</td><td>i</td></tr></tbody></table>',
);
await p.waitForTimeout(150);
const box = await p.evaluate(() => {
  const r = [...document.querySelectorAll('.rb-row')].map((e) => e.getBoundingClientRect());
  const c = document.querySelector('.rb-tall').getBoundingClientRect();
  return { rows: r.map((x) => [x.top, x.bottom]), c: [c.top, c.bottom, c.left, c.right], w: r[0].width };
});
T(
  'spans two rows',
  Math.abs(box.c[0] - box.rows[0][0]) < 8 && Math.abs(box.c[1] - box.rows[1][1]) < 8,
  JSON.stringify(box),
);
await p.screenshot({ path: `/tmp/r-${engine}-merge.png` });
const j = await p.evaluate(() => {
  const a = JSON.stringify(ed.getJSON());
  ed.setContent(JSON.parse(a));
  return [a, JSON.stringify(ed.getJSON())];
});
eq('json merged', j[1], j[0]);
const h = await p.evaluate(() => {
  const a = ed.getHTML();
  ed.setContent(a);
  return [a, ed.getHTML()];
});
eq('html merged', h[1], h[0]);
await p.evaluate(() => {
  ed.doc.select(0, 2);
  ed.st = null;
  ed.showCaret();
  ed.exec('column', -1);
});
T('column out of a merge', (await html()).includes('rowspan="2"') && !(await html()).includes('colspan'), await html());
await K('Control+z');
eq('undo column', await html(), h[0]);
await p.evaluate(() => {
  ed.doc.select(0, 2);
  ed.st = null;
  ed.exec('splitCell');
});
T('split', !(await html()).includes('span='), await html());
await p.evaluate(() => {
  ed.exec('widths', 0, [1, 2, 3]);
});
T(
  'widths',
  (await html()).includes('colwidth') ||
    (await p.evaluate(() => JSON.stringify(ed.getJSON()))).includes('"colwidth":[2]'),
  await html(),
);
await p.evaluate(() => {
  ed.doc.select(0, 0);
  ed.st = null;
  ed.exec('headerRow');
});
T('header off', !(await html()).includes('<th'), await html());
await p.evaluate(() => {
  ed.doc.select(0, 0);
  ed.st = null;
  ed.exec('rowBelow');
});
T('row', (await html()).match(/<tr>/g).length === 4, await html());
await p.evaluate(() => {
  ed.doc.select(0, 0);
  ed.st = null;
  ed.exec('removeTable');
});
eq('table gone', await md(), '');
// a big merged table scrolled so that the origin is above the screen
await p.evaluate(() => {
  ed.setContent({
    type: 'doc',
    content: [
      {
        type: 'table',
        content: Array.from({ length: 60 }, (_, i) => ({
          type: 'tableRow',
          content: [
            ...(i % 30 === 0
              ? [
                  {
                    type: 'tableCell',
                    attrs: { colspan: 1, rowspan: 30 },
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'group ' + i }] }],
                  },
                ]
              : []),
            { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'row ' + i }] }] },
          ],
        })),
      },
    ],
  });
  ed.scroller.scrollTop = 700;
});
await p.waitForTimeout(200);
T(
  'origin stays',
  await p.evaluate(() => [...document.querySelectorAll('.rb-tall')].some((e) => e.textContent === 'group 0')),
  'missing',
);
await p.screenshot({ path: `/tmp/r-${engine}-tall.png` });
// toggles
await clear();
await W('+ Secret');
if (!(await p.locator('.rb-twist').count()))
  console.log(await p.evaluate(() => [ed.getHTML(), JSON.stringify(ed.state), document.activeElement.className]));
await K('Enter');
await W('inside');
await K('Enter');
await W('more');
eq(
  'toggle',
  await html(),
  '<details open><summary>Secret</summary><div data-type="detailsContent"><p>inside</p><p>more</p></div></details>',
);
await p.click('.rb-twist');
await p.waitForTimeout(50);
T('folds', (await p.locator('.rb-paragraph').count()) === 0, await p.locator('.rb-paragraph').count());
T('caret leaves', await p.evaluate(() => ed.state.focus === 0), 'inside');
await p.click('.rb-twist');
await p.waitForTimeout(50);
T('opens', (await p.locator('.rb-paragraph').count()) === 2);
await K('Control+End');
await K('Enter', 'Enter');
await W('out');
T('leaves toggle', (await html()).endsWith('</details><p>out</p>'), await html());
const tj = await p.evaluate(() => {
  const a = JSON.stringify(ed.getJSON());
  ed.setContent(JSON.parse(a));
  return [a, JSON.stringify(ed.getJSON())];
});
eq('toggle json', tj[1], tj[0]);
// formulas, mentions, marks
await clear();
await W('area $x^2$ ok');
eq('math', await md(), 'area $x^2$ ok');
T('one object', (await p.locator('.rb-atom-math').count()) === 1);
await K('ArrowLeft', 'ArrowLeft', 'ArrowLeft');
await W('!');
eq('beside', await md(), 'area $x^2$! ok');
await K('ArrowLeft', 'ArrowLeft');
await W('<');
eq('before', await md(), 'area <$x^2$! ok');
await K('ArrowRight', 'Backspace');
eq('bs object', await md(), 'area <! ok');
await K('Control+z');
eq('undo object', await md(), 'area <$x^2$! ok');
await clear();
await W('hi ');
await p.evaluate(() => ed.exec('object', 'mention', 'Ana|u1'));
await W(' there');
T(
  'mention',
  (await p.evaluate(() => JSON.stringify(ed.getJSON()))).includes(
    '{"type":"mention","attrs":{"id":"u1","label":"Ana"}}',
  ),
  await p.evaluate(() => JSON.stringify(ed.getJSON())),
);
await clear();
await W('a -> b (c) ...');
eq('typography', await md(), 'a → b © …');
await clear();
await W('one two');
await p.evaluate(() => {
  ed.doc.select(0, 0, 0, 3);
  ed.st = null;
  ed.exec('set', 'color', 1);
  ed.exec('set', 'size', 2);
});
T('ink', (await html()).includes('color') && (await html()).includes('font-size'), await html());
const cj = await p.evaluate(() => {
  const a = JSON.stringify(ed.getJSON());
  const h = ed.getHTML();
  ed.setContent(JSON.parse(a));
  const x = JSON.stringify(ed.getJSON());
  ed.setContent(h);
  return [a, x, JSON.stringify(ed.getJSON())];
});
eq('ink json', cj[1], cj[0]);
eq('ink html', cj[2], cj[0]);
await clear();
await W('mid');
await K('Control+Shift+e');
T('align', (await html()).includes('text-align: center') || (await html()).includes('text-align:center'), await html());
console.log(engine, 'rich ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
