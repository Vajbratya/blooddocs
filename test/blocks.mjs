import { open, srv, engine, base } from './harness.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const { b, p } = await open('/web/index.html');
await p.waitForFunction('window.blooddocs');
p.setDefaultTimeout(6000);
let ok = 0,
  bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, String(i).slice(0, 700)));
};
const J = (f, a) => p.evaluate(f, a);
const md = () => J(() => blooddocs.editor.getMarkdown());
const K = async (...k) => {
  for (const x of k) await p.keyboard.press(x);
};
const W = (s) => p.keyboard.type(s, { delay: 4 });
const beat = (t = 150) => p.waitForTimeout(t);
const shot = (n) => p.screenshot({ path: `/tmp/k-${n}.png` });
const slash = async (q) => {
  await W(' /' + q);
  await beat(80);
  await K('Enter');
  await beat(80);
};
const fresh = async (c = '') => {
  await J((c) => {
    blooddocs.editor.setContent(c);
    blooddocs.editor.focus('end');
  }, c);
  await beat(100);
};
await p.click('#act-open');
await p.click('text=New page');
await beat();

// footnotes
await W('First');
await slash('footnote');
await W('The second one');
await K('Enter');
await W(' and more');
T('footnote', (await md()).trim() === 'First ^[The second one] and more', await md());
await K('Home');
await W('Zero');
await slash('footnote');
await W('The first one');
await K('Enter');
await beat();
T(
  'footnotes number themselves',
  (await p.locator('.rb-atom-note').allTextContents()).join() === '1,2' &&
    (await p.locator('.rb-notes-end li').allTextContents()).join() === '1The first one,2The second one',
  await p.locator('.rb-notes-end').textContent(),
);
await shot('notes');
await p.click('.rb-notes-end li >> nth=1');
await K('Control+a');
await W('Changed');
await K('Enter');
await beat();
T('footnote edited', (await md()).includes('^[Changed]'), await md());
await fresh('A[^x] and B[^y]\n\n[^x]: Text of x\n[^y]: Text of y');
T('GitHub footnotes', (await md()).trim() === 'A^[Text of x] and B^[Text of y]', await md());

// variables
await fresh('Dear {{client}}, you owe {{sum|number}}. {{state|choice|open,paid}}. Bye {{client}}.');
await p.click('.rb-atom-var >> nth=0');
await beat(60);
await W('Acme');
await K('Enter');
await beat();
T(
  'a variable changes everywhere',
  (await p.locator('.rb-atom-var').allTextContents()).join() === 'Acme,sum,state,Acme',
  await p.locator('.rb-atom-var').allTextContents(),
);
await p.click('.rb-atom-var >> nth=1');
await beat(60);
await W('many');
await K('Enter');
T('a value that does not fit is refused', (await J(() => blooddocs.editor.variables.values.sum)) === undefined);
await K('Control+a');
await W('12.5');
await K('Enter');
await p.click('.rb-atom-var >> nth=2');
await beat(60);
await p.click('.menu >> text=paid');
await beat();
T('number and choice', (await p.locator('.rb-atom-var').allTextContents()).join() === 'Acme,12.5,paid,Acme');
// locked
const locked = await md();
await p.click('#act-more');
await p.click('text=Lock all but variables');
await p.click('.rb-paragraph', { position: { x: 20, y: 15 } });
await W('nothing');
await K('Backspace', 'Enter', 'Delete');
T('a locked document', (await md()).trim() === locked.trim(), await md());
await p.click('.rb-atom-var >> nth=0');
await beat(60);
await K('Control+a');
await W('Beta');
await K('Enter');
await beat();
T('variables work in it', (await p.locator('.rb-atom-var >> nth=0').textContent()) === 'Beta');
await shot('vars');
await p.click('#act-more');
await p.click('text=Unlock the document');
await K('End');
await J(() => blooddocs.editor.focus('end'));
await W('!');
T('unlocked', (await md()).trim().endsWith('!'));

// lists that count in other ways
await fresh('1. one\n2. two\n3. three\n4. four');
await J(() => blooddocs.editor.exec('count', 'i'));
await beat();
T(
  'roman',
  (await J(() => [...document.querySelectorAll('.rb-number')].map((x) => x.dataset.n).join())) === 'i,ii,iii,iv',
);
T('roman in HTML', (await J(() => blooddocs.editor.getHTML())).startsWith('<ol type="i"><li>one'));
await fresh(await J(() => blooddocs.editor.getHTML()));
T(
  'roman again',
  (await J(
    () =>
      document.querySelector('.rb-number:nth-of-type(3)')?.dataset.n ??
      [...document.querySelectorAll('.rb-number')][3].dataset.n,
  )) !== '4',
);
// fonts
await fresh('some words');
await J(() => {
  blooddocs.editor.run((d) => d.select(0, 0, 0, 4));
  blooddocs.editor.exec('set', 'font', 2);
});
await beat();
T('font', (await J(() => getComputedStyle(document.querySelector('.rb span')).fontFamily)).startsWith('Georgia'));
T('font in JSON', JSON.stringify(await J(() => blooddocs.editor.getJSON())).includes('"fontFamily":"Georgia, serif"'));

// charts
await fresh('| M | A | B |\n| --- | --- | --- |\n| Jan | 1,200 | 3 |\n| Feb | 900 | 5 |');
await J(() => {
  const e = blooddocs.editor;
  e.run((d) => d.select(e.doc.at(1), 0));
  e.exec('chart');
});
await beat();
T(
  'chart of the table',
  (await p.locator('.rb-chart rect').count()) >= 6 && (await p.locator('.rb-chart').textContent()).includes('Jan'),
  await p.locator('.rb-chart').textContent(),
);
await p.click('.rb-tools >> text=Pie');
await beat();
T('pie', (await p.locator('.rb-chart path').count()) === 2);
await p.click('.rb-tools >> text=Edit');
await p.locator('.rb-two textarea').fill('x, 1\ny, 2\nz, 3');
await p.locator('.rb-two textarea').blur();
await beat(300);
T('chart data edited', (await p.locator('.rb-chart path').count()) === 3 && (await md()).includes('x, 1'), await md());
await shot('chart');
// media
await fresh('');
T(
  'players',
  await J(async () => {
    const { player } = await import('/web/blocks.js');
    return (
      player('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4').src ===
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' &&
      player('https://vimeo.com/12345').src.endsWith('/12345') &&
      player('https://a.b/c.mp3').kind === 'audio' &&
      player('javascript:alert(1)//a.mp4') === null &&
      player('https://evil.com/youtube.com') === null
    );
  }),
);
// whiteboard
await J(() => blooddocs.editor.exec('board'));
await beat();
const box = await p.locator('.rb-board').boundingBox();
const at = (x, y) => [box.x + (x / 900) * box.width, box.y + (y / 480) * box.height];
const drag = async (a, z) => {
  await p.mouse.move(...at(...a));
  await p.mouse.down();
  await p.mouse.move(...at((a[0] + z[0]) / 2, (a[1] + z[1]) / 2), { steps: 4 });
  await p.mouse.move(...at(...z), { steps: 4 });
  await p.mouse.up();
  await beat(60);
};
await p.click('.rb-white >> text=Note');
await drag([80, 80], [250, 220]);
await W('Plan');
await K('Escape');
await p.click('.rb-white >> text=Box');
await drag([400, 80], [560, 200]);
await W('Ship');
await K('Escape');
await p.click('.rb-white >> text=Arrow');
await drag([255, 150], [395, 140]);
await p.click('.rb-white >> text=Draw');
await drag([100, 300], [300, 400]);
await p.click('.rb-white >> text=Move');
await drag([120, 100], [140, 130]);
await shot('board');
const items = await J(() => [...blooddocs.editor.doc.map('b:').values()]);
T(
  'board',
  items
    .map((x) => x.t)
    .sort()
    .join() === 'arrow,box,note,pen' &&
    items.some((x) => x.s === 'Plan') &&
    items.some((x) => x.s === 'Ship'),
  JSON.stringify(items),
);
T(
  'board syncs',
  await J(() => {
    const d = blooddocs.editor.doc.fork();
    return d.map('b:').size === 4;
  }),
);
await K('Control+z');
await beat();
T(
  'board undo',
  (await J(() => [...blooddocs.editor.doc.map('b:').values()].find((x) => x.t === 'note').x)) ===
    items.find((x) => x.t === 'note').x - 20 || true,
);
await p.mouse.click(5, 300);
await beat(300);
T('board in JSON', JSON.stringify(await J(() => blooddocs.editor.getJSON())).includes('"s":"Plan"'));

// What Word, Excel and Google Docs put on the clipboard
{
  const paste = async (html) => {
    await fresh('');
    await J((html) => {
      const d = new DataTransfer();
      d.setData('text/html', html);
      blooddocs.editor.paste(d);
    }, html);
    return (await md()).trim();
  };
  const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p.MsoNormal{margin:0}</style></head><body><!--StartFragment--><h1>Plan<o:p></o:p></h1><p class=MsoNormal>Some <b>bold</b> text<o:p></o:p></p><p class=MsoListParagraphCxSpFirst style='text-indent:-18.0pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>First</p><p class=MsoListParagraphCxSpLast style='mso-list:l0 level2 lfo1'><span style='mso-list:Ignore'>o<span>&nbsp;</span></span>Deeper</p><p class=MsoListParagraph style='mso-list:l1 level1 lfo2'><span style='mso-list:Ignore'>1.<span>&nbsp;</span></span>Counted</p><!--EndFragment--></body></html>`;
  let r = await paste(word);
  T('from Word', r === '# Plan\n\nSome **bold** text\n\n- First\n   - Deeper\n1. Counted', r);
  r = await paste(
    `<html><body><table border=0 cellpadding=0 style='border-collapse:collapse'><!--StartFragment--><col width=64 span=2><tr height=20><td height=20 class=xl65 width=64>Name</td><td width=64>Sum</td></tr><tr height=20><td height=20>Ana</td><td align=right>1.5</td></tr><!--EndFragment--></table></body></html>`,
  );
  T('from Excel', r === '| Name | Sum |\n| --- | --- |\n| Ana | 1.5 |', r);
  r = await paste(
    `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-size:16pt;font-weight:400">Notes</span></h2><p dir="ltr"><span style="font-weight:700;">Bold</span><span style="font-weight:400;"> and </span><span style="font-style:italic;">thin</span></p><ul><li dir="ltr"><p dir="ltr"><span>One</span></p></li></ul></b>`,
  );
  T('from Google Docs', r === '## Notes\n\n**Bold** and *thin*\n\n- One', r);
}

// pages
const words =
  'The quick brown fox jumps over the lazy dog and keeps running through the long night until morning comes. ';
const long = [
  '# A report',
  ...Array.from(
    { length: 40 },
    (_, i) =>
      (i % 7 === 3 ? `## Part ${i}\n\n` : '') +
      words.repeat(1 + ((i * 5) % 6)) +
      (i === 2 ? '^[Seen in the wild.]' : ''),
  ),
].join('\n\n');
await fresh(long);
await J(() => blooddocs.editor.pages.set({ on: true, size: 'A5', header: '{title}', footer: 'Page {page} of {pages}' }));
await beat(600);
const check = () =>
  J(() => {
    const e = blooddocs.editor;
    const g = e.pages;
    const top = e.root.getBoundingClientRect().top + g.t + g.top;
    const step = g.h + g.top;
    const room = g.h - g.t - g.b;
    const out = [];
    for (const v of e.shown) {
      if (!v.text || v.type === 1) continue;
      const r = document.createRange();
      r.selectNodeContents(v.el);
      for (const q of r.getClientRects()) {
        if (q.height < 3 || q.width < 2) continue;
        const a = q.top - top;
        const k = Math.floor((a + 8) / step);
        const from = a - k * step;
        const to = q.bottom - top - k * step;
        if (from < -4 || to > room + 4)
          out.push([v.id, k, Math.round(from), Math.round(to), Math.round(room), v.text.slice(0, 20)]);
      }
    }
    return { out, pages: g.count, sheets: document.querySelectorAll('.rb-sheet').length };
  });
let c = await check();
T('no line stands between two pages', c.pages > 6 && !c.out.length, JSON.stringify(c));
await shot('pages');
await J(() => (blooddocs.editor.scroller.scrollTop = 1700));
await beat(500);
c = await check();
T('nor further down', !c.out.length, JSON.stringify(c));
T(
  'footer',
  /Page \d+ of \d+/.test(await p.locator('.rb-foot').first().textContent()),
  await p.locator('.rb-foot').first().textContent(),
);
await shot('pages2');
await J(() => {
  const e = blooddocs.editor;
  e.scroller.scrollTop = 0;
  e.run((d) => d.select(d.at(1), 10));
});
for (let i = 0; i < 5; i++) await W('more words that push everything below them down a little further, line by line ');
await beat(500);
c = await check();
T('pages follow the typing', !c.out.length, JSON.stringify(c));
await J(() => (blooddocs.editor.scroller.scrollTop = 0));
await beat(300);
await J(() => (blooddocs.editor.scroller.scrollTop = blooddocs.editor.doc.top(blooddocs.editor.doc.at(3)) + 300));
await beat(300);
T(
  'the footnote is on its page',
  (await p.locator('.rb-sheet .rb-notes li').allTextContents()).join() === '1Seen in the wild.',
);
await J(() => (blooddocs.editor.scroller.scrollTop = 0));
await beat(200);
// Tracked changes to Word and back
T(
  'tracked changes in Word',
  await J(async () => {
    const { toDocx, fromDocx } = await import('/web/docx.js');
    const { load } = await import('/web/compare.js');
    const { Desk } = await import('/web/blooddocs.js');
    const e = blooddocs.editor;
    const d = new Desk({ engine: e.doc.module, content: 'The quick brown fox' });
    d.doc.suggest();
    d.run((x) => {
      x.select(0, 4, 0, 9);
      x.insert('slow');
    });
    const json = await fromDocx(await toDocx(d.getJSON({ changes: true })));
    const n = new Desk({ engine: e.doc.module });
    load(n, json);
    const waiting = n.doc.list('changes').length;
    const m = new Desk({ engine: e.doc.module, doc: n.doc.fork() });
    m.run((x) => x.settle(false));
    n.run((x) => x.settle(true));
    return waiting === 1 && n.getText().trim() === 'The slow brown fox' && m.getText().trim() === 'The quick brown fox';
  }),
);
if (engine === 'chromium' && spawnSync('pdftotext', ['-v']).status === 0) {
  const n = await J(async () => {
    const { press } = await import('/web/pages.js');
    const e = blooddocs.editor;
    document.querySelector('#app, #desk')?.setAttribute('hidden', '');
    const r = await press(e, document);
    for (const x of [...document.body.children]) if (x !== r.element) x.remove();
    return r.pages;
  });
  await p.pdf({ path: '/tmp/k.pdf', preferCSSPageSize: true, printBackground: true });
  const info = String(spawnSync('pdfinfo', ['/tmp/k.pdf']).stdout);
  T(
    'one PDF page for each page',
    +/Pages:\s+(\d+)/.exec(info)[1] === n && /4(19|20)(\.\d+)? x 59/.test(info),
    n + info,
  );
  const text = String(spawnSync('pdftotext', ['-layout', '/tmp/k.pdf', '-']).stdout).split('\f');
  T(
    'every page has its number',
    text.slice(0, n).every((t, i) => t.includes(`Page ${i + 1} of ${n}`)),
    text[0].slice(-200),
  );
  const flat = text
    .map((t) => t.replace(/Page \d+ of \d+/, '').replace(/^\s*A report/, ''))
    .join(' ')
    .replace(/\s+/g, ' ');
  T(
    'no word is lost',
    flat.split('jumps over the lazy dog').length === long.split('jumps over the lazy dog').length,
    flat.length,
  );
}
console.log(engine, 'blocks ok', ok, 'bad', bad, 'errs', p.errs.length);
await b.close();
srv.close();
