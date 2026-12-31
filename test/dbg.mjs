import { open, srv } from './harness.mjs';
const { b, p } = await open('/web/index.html');
await p.waitForFunction('window.rubric');
p.on('console', (m) => console.log(m.text()));
const words =
  'The quick brown fox jumps over the lazy dog and keeps running through the long night until morning comes. ';
const long = [
  '# A report',
  ...Array.from({ length: 40 }, (_, i) => (i % 7 === 3 ? `## Part ${i}\n\n` : '') + words.repeat(1 + ((i * 5) % 6))),
].join('\n\n');
await p.evaluate((c) => {
  rubric.editor.setContent(c);
  rubric.editor.focus('end');
  rubric.editor.pages.set({ on: true, size: 'A5' });
}, long);
for (const t of [600, 600, 1500]) {
  await p.waitForTimeout(t);
  console.log(
    await p.evaluate(() => {
      const e = rubric.editor;
      const g = e.pages;
      const top = e.root.getBoundingClientRect().top + g.t + g.top;
      const step = g.h + g.top;
      return e.shown
        .map((v) => {
          const y = v.el.getBoundingClientRect().top - top;
          const h = v.el.getBoundingClientRect().height;
          return [
            v.id,
            'dom',
            +y.toFixed(1),
            +h.toFixed(1),
            'eng',
            +(v.y + (v.lead ?? 0)).toFixed(1),
            +(v.h - (v.lead ?? 0)).toFixed(1),
            JSON.stringify(g.extra.get(v.id) ?? ''),
            'page',
            g.on1.get(v.id),
            +(y / step).toFixed(3),
          ].join(' ');
        })
        .join('\n');
    }),
  );
}
await b.close();
srv.close();
