// Input methods and phone keyboards. Chromium gets a real composition through its debugger; every
// browser gets the event orders that Gboard, iOS and macOS are known to send, with the page changed
// by the script exactly where the keyboard would change it.
import { open, srv, engine } from './harness.mjs';
const { b, p } = await open('/test/page.html');
await p.waitForFunction('window.ready');
let ok = 0,
  bad = 0;
const md = () => p.evaluate(() => ed.getMarkdown());
const eq = (n, g, w) => {
  if (g === w) ok++;
  else {
    bad++;
    console.log('FAIL', n, '\n  got ', JSON.stringify(g), '\n  want', JSON.stringify(w));
  }
};
const clear = async (c = '') =>
  p.evaluate((c) => {
    ed.setContent(c);
    ed.focus('end');
  }, c);
await p.click('.rb-page');
p.setDefaultTimeout(5000);
await p.evaluate(() => {
  const root = ed.root;
  const sel = () => getSelection();
  const fire = (type, o) => {
    const e = new InputEvent(type, { bubbles: true, ...o });
    if (o.ranges) Object.defineProperty(e, 'getTargetRanges', { value: () => o.ranges });
    else Object.defineProperty(e, 'getTargetRanges', { value: () => [] });
    if (o.dt) Object.defineProperty(e, 'dataTransfer', { value: o.dt });
    root.dispatchEvent(e);
    return e;
  };
  const comp = (type, data) => root.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
  /** Replaces the last `n` characters before the caret, as a keyboard does, leaving the caret after. */
  const put = (n, text) => {
    const s = sel();
    let { focusNode: t, focusOffset: o } = s;
    if (t.nodeType !== 3) {
      const x = document.createTextNode('');
      const br = t.childNodes[o] ?? t.lastChild;
      if (br?.nodeName === 'BR') br.replaceWith(x);
      else t.insertBefore(x, t.childNodes[o] ?? null);
      t = x;
      o = 0;
    }
    t.replaceData(o - n, n, text);
    s.collapse(t, o - n + text.length);
  };
  const range = (back) => {
    const s = sel();
    const r = document.createRange();
    r.setStart(s.focusNode, s.focusOffset - back);
    r.setEnd(s.focusNode, s.focusOffset);
    return r;
  };
  window.kb = {
    fire,
    comp,
    put,
    range,
    sel,
    word(steps, { old = '', end = true } = {}) {
      comp('compositionstart', old);
      let last = old;
      for (const x of steps) {
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified', keyCode: 229, bubbles: true }));
        fire('beforeinput', { inputType: 'insertCompositionText', data: x, isComposing: true });
        put(last.length, x);
        comp('compositionupdate', x);
        fire('input', { inputType: 'insertCompositionText', data: x, isComposing: true });
        last = x;
      }
      if (end) comp('compositionend', last);
    },
    type(data, o = {}) {
      const e = fire('beforeinput', { inputType: 'insertText', data, cancelable: true, ...o });
      if (!e.defaultPrevented) {
        put(0, data);
        fire('input', { inputType: 'insertText', data });
      }
    },
  };
});
const J = (f, a) => p.evaluate(f, a);
// Gboard: compose, fix the word, space, compose again over a finished word, delete inside it
await clear();
await J(() => {
  kb.word(['h', 'he', 'hel', 'hello']);
  kb.type(' ');
  kb.word(['w', 'wo', 'wrold', 'world']);
  kb.type(' ');
});
eq('gboard words', await md(), 'hello world ');
const kept = await J(() => {
  const n = ed.root.querySelector('.rb').firstChild;
  kb.word(['a', 'ab']);
  return n === ed.root.querySelector('.rb').firstChild;
});
eq('text node kept', kept, true);
eq('third word', await md(), 'hello world ab');
await J(() => {
  kb.word(['a', ''], { old: 'ab' });
});
eq('gboard deletes in a word', await md(), 'hello world ');
await J(() => {
  const n = ed.root.querySelector('.rb').firstChild;
  kb.sel().collapse(n, 5);
  kb.word(['hell', 'help'], { old: 'hello' });
});
eq('recompose', await md(), 'help world ');
// typing rules run after a composition
await clear();
await J(() => {
  kb.word(['#']);
  kb.type(' ');
  kb.word(['T', 'Ti', 'Title']);
});
eq('rule by phone', await md(), '# Title');
// Enter and Backspace that cannot be stopped, with the browser splitting and joining by itself
await clear('one two');
await J(() => {
  const n = ed.root.querySelector('.rb').firstChild;
  kb.sel().collapse(n, 3);
  ed.readCaret();
  kb.fire('beforeinput', { inputType: 'insertParagraph', cancelable: false });
  const q = ed.root.querySelector('.rb');
  const c = q.cloneNode(true);
  n.deleteData(3, 4);
  c.firstChild.deleteData(0, 3);
  q.after(c);
  kb.sel().collapse(c.firstChild, 0);
  kb.fire('input', { inputType: 'insertParagraph' });
});
eq('loose enter', await md(), 'one\n\n two');
eq('two blocks', await p.locator('.rb').count(), 2);
await J(() => {
  const [a, z] = ed.root.querySelectorAll('.rb');
  kb.sel().collapse(z.firstChild, 0);
  ed.readCaret();
  kb.fire('beforeinput', { inputType: 'deleteContentBackward', cancelable: false });
  a.append(z.firstChild);
  z.remove();
  kb.fire('input', { inputType: 'deleteContentBackward' });
});
eq('loose join', await md(), 'one two');
eq('one block', await p.locator('.rb').count(), 1);
await J(() => {
  const n = ed.root.querySelector('.rb').firstChild;
  kb.sel().collapse(n, n.length);
  ed.readCaret();
  kb.fire('beforeinput', { inputType: 'deleteContentBackward', cancelable: false });
  n.deleteData(n.length - 1, 1);
  kb.sel().collapse(n, n.length);
  kb.fire('input', { inputType: 'deleteContentBackward' });
});
eq('loose delete', await md(), 'one tw');
// iOS: autocorrection through dataTransfer, two spaces to a full stop; macOS: press and hold for an accent
await clear('teh');
await J(() => {
  const dt = new DataTransfer();
  dt.setData('text/plain', 'the');
  kb.fire('beforeinput', {
    inputType: 'insertReplacementText',
    data: null,
    cancelable: true,
    ranges: [kb.range(3)],
    dt,
  });
});
eq('autocorrect', await md(), 'the');
await clear('end ');
await J(() => kb.type('. ', { ranges: [kb.range(1)] }));
eq('two spaces', await md(), 'end. ');
await clear('cafe');
await J(() => kb.type('é', { ranges: [kb.range(1)] }));
eq('accent', await md(), 'café');
// Safari ends a composition by deleting it and inserting the result
await clear('x ');
await J(() => {
  kb.word(['か', 'かん', 'かんじ'], { end: false });
  kb.fire('beforeinput', { inputType: 'deleteCompositionText' });
  kb.put(3, '');
  kb.fire('input', { inputType: 'deleteCompositionText' });
  kb.fire('beforeinput', { inputType: 'insertFromComposition', data: '漢字' });
  kb.put(0, '漢字');
  kb.fire('input', { inputType: 'insertFromComposition', data: '漢字' });
  kb.comp('compositionend', '漢字');
});
eq('safari', await md(), 'x 漢字');
await p.keyboard.type('!');
eq('safari after', await md(), 'x 漢字!');
// a table cell with lines, a block with an object, and a half-bold word
await clear('| a | b |\n| --- | --- |\n| c | d |');
await J(() => {
  ed.doc.select(0, 1);
  ed.st = null;
  ed.showCaret();
  ed.exec('enter');
  kb.word(['n', 'ni', '日']);
});
eq(
  'cell',
  (await J(() => ed.getHTML())).slice(0, 61),
  '<table><tbody><tr><th><p>a</p><p>日</p></th><th>b</th></tr><tr',
);
await clear('see $x$ and');
await J(() => kb.word([' y', ' yo']));
eq('beside an object', await md(), 'see $x$ and yo');
await clear('**bo**ld');
await J(() => {
  const t = ed.root.querySelector('strong').firstChild;
  kb.sel().collapse(t, 2);
  ed.readCaret();
  kb.word(['l', 'lu']);
});
eq('in bold', await md(), '**bolu**ld');
if (engine === 'chromium') {
  const cdp = await p.context().newCDPSession(p);
  const im = async (l, f) => {
    for (const s of l)
      await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length });
    await cdp.send('Input.insertText', { text: f });
  };
  await clear('ni ');
  await im(['n', 'ni', 'nih', '你好'], '你好');
  await p.keyboard.type('!');
  eq('real ime', await md(), 'ni 你好!');
  await clear('one two three');
  await J(() => {
    ed.doc.select(0, 4, 0, 7);
    ed.st = null;
    ed.showCaret();
  });
  await im(['に', 'にほ'], '日本');
  eq('real ime over a selection', await md(), 'one 日本 three');
  await clear('one\n\ntwo\n\nthree');
  await J(() => {
    const n = ed.doc.next(ed.doc.next(0));
    ed.doc.select(0, 1, n, 2);
    ed.st = null;
    ed.showCaret();
  });
  await im(['x', 'xy'], 'Z');
  eq('real ime over blocks', await md(), 'oZree');
  await clear('| a | b |\n| --- | --- |\n| c | d |');
  await J(() => {
    ed.doc.select(0, 1);
    ed.st = null;
    ed.showCaret();
  });
  await im(['に'], '日');
  await p.keyboard.type('.');
  eq('real ime in a cell', await md(), '| a日. | b |\n| --- | --- |\n| c | d |');
}
console.log(engine, 'ime ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
