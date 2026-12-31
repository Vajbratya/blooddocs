import { open, srv, engine } from './harness.mjs';
const { b, p } = await open('/test/page.html');
await p.waitForFunction('window.ready');
let ok = 0,
  bad = 0;
const md = () => p.evaluate(() => ed.getMarkdown());
const eq = async (n, want, f = md) => {
  const g = await f();
  if (g === want) {
    ok++;
  } else {
    bad++;
    console.log('FAIL', n, '\n  got ', JSON.stringify(g).slice(0, 260), '\n  want', JSON.stringify(want));
  }
};
const K = (...k) => k.reduce((a, x) => a.then(() => p.keyboard.press(x)), Promise.resolve());
const W = (s) => p.keyboard.type(s);
const clear = async () => {
  await p.evaluate(() => {
    ed.setContent('');
    ed.focus();
  });
};
await p.click('.rb-page');
await W('# Hello world');
await K('Enter');
await W('Some **bold** and *it* and `code` here');
await eq('rules', '# Hello world\n\nSome **bold** and *it* and `code` here');
await K('Enter');
await W('- one');
await K('Enter');
await W('two');
await K('Tab');
await K('Enter');
await W('three');
await K('Enter', 'Enter', 'Enter');
await W('end');
await eq('lists', '# Hello world\n\nSome **bold** and *it* and `code` here\n\n- one\n   - two\n   - three\n\nend');
await clear();
await W('abc def ghi');
await K('Control+Backspace');
await eq('ctrl bs', 'abc def ');
await K('Backspace', 'Backspace');
await eq('bs', 'abc de');
await K('ArrowLeft', 'ArrowLeft');
await W('X');
await eq('mid', 'abc Xde');
await K('Home');
await W('>');
await eq('home', '\\>abc Xde');
await K('Delete');
await eq('del', '\\>bc Xde');
await K('Control+z');
await eq('undo', '\\>abc Xde');
await K('Control+z');
await K('Control+z');
await K('Control+Shift+z');
await eq('redo', 'abc Xde');
await clear();
await W('one two');
await K('Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
await K('Control+b');
await eq('ctrl-b', 'one **two**');
await K('ArrowRight');
await W('!');
await eq('bold grows', 'one **two!**');
await K('Control+b');
await W(' x');
await eq('bold off', 'one **two!** x');
await clear();
await W('```js ');
await W('let a = 1');
await K('Enter');
await W('b()');
await eq('code', '```js\nlet a = 1\nb()\n```');
await K('Enter', 'Enter', 'Enter');
await W('out');
await eq('leave code', '```js\nlet a = 1\nb()\n```\n\nout');
await clear();
await W('one');
await K('Enter');
await W('two');
await K('Enter');
await W('three');
await K('Control+a');
await W('z');
await eq('replace all', 'z');
await K('Control+z');
await eq('undo replace', 'one\n\ntwo\n\nthree');
await clear();
await W('---');
await W('after');
await eq('rule', '---\n\nafter');
await K('Home', 'Backspace');
await eq('bs over rule', 'after');
await clear();
await p.evaluate(() => ed.exec('table', 2, 2));
await W('A');
await K('Tab');
await W('B');
await K('Tab');
await W('1');
await K('Tab');
await W('2');
await K('Tab');
await W('3');
await eq('table', '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 |  |\n\n');
await p.evaluate(() => ed.exec('column', 1));
await eq('col', '| A |  | B |\n| --- | --- | --- |\n| 1 |  | 2 |\n| 3 |  |  |\n\n');
await p.evaluate(() => ed.exec('column', -1));
await eq('col rm', '|  | B |\n| --- | --- |\n|  | 2 |\n|  |  |\n\n');
await clear();
await W('- [ ] ');
await W('task');
await eq('todo', '- [ ] task');
await p.click('.rb-check');
await eq('todo on', '- [x] task');
await clear();
await W('see [docs](example.com) ok');
await eq('link', 'see [docs](https://example.com) ok');
await clear();
await W('dear fox');
await K('Control+a', 'Control+c', 'ArrowRight', 'Enter');
await K('Control+v');
await eq('copy paste', 'dear fox\n\ndear fox');
await clear();
await p.evaluate(() => {
  const d = new DataTransfer();
  d.setData(
    'text/html',
    '<h2>T</h2><p>a <b>b</b> <a href="https://x.y">l</a></p><ul><li>1<ul><li>2</li></ul></li></ul><table><tr><td>q</td><td>w</td></tr></table>',
  );
  d.setData('text/plain', 'x');
  ed.paste(d);
});
await eq('paste html', '## T\n\na **b** [l](https://x.y)\n\n- 1\n   - 2\n\n| q | w |\n| --- | --- |');
await clear();
await p.evaluate(() => ed.run((d) => d.insert('emoji 👩‍👩‍👧 é')));
await K('ArrowLeft', 'ArrowLeft', 'Backspace');
await eq('grapheme', 'emoji  é');
// json round trip
const j = await p.evaluate(() => {
  const src = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'H' }] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              { type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'a' }] },
              {
                type: 'orderedList',
                content: [
                  { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] },
                ],
              },
            ],
          },
        ],
      },
      { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'q' }] }] },
      { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: 'x\ny' }] },
      { type: 'horizontalRule' },
      { type: 'paragraph', content: [{ type: 'text', text: 'z' }] },
    ],
  };
  ed.setContent(src);
  const o = ed.getJSON();
  return [JSON.stringify(src) === JSON.stringify(o), JSON.stringify(o)];
});
if (j[0]) ok++;
else {
  bad++;
  console.log('json', j[1]);
}
// blocks
await clear();
await W('a');
await K('Enter');
await W('b');
await K('Enter');
await W('c');
await K('Alt+ArrowUp');
await eq('move up', 'a\n\nc\n\nb');
await K('Alt+ArrowUp');
await eq('move first', 'c\n\na\n\nb');
await K('Alt+ArrowDown');
await eq('move down', 'a\n\nc\n\nb');
await K('Control+z', 'Control+z', 'Control+z');
await eq('undo moves', 'a\n\nb\n\nc');
console.log(engine, 'type ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
