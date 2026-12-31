// Random commands on random selections. After each one the page must say what the engine says, every
// caret position must survive a trip through the page, and JSON and HTML must read back the same.
import { open, srv, engine } from './harness.mjs';
const { b, p } = await open('/test/page.html');
await p.waitForFunction('window.ready');
const seeds = +(process.env.SEEDS || 60);
const from = +(process.env.FROM || 1);
const out = await p.evaluate(
  async ([from, seeds]) => {
    const x = await import('/web/extras.js');
    ed.use(x.comments()).use(
      x.math(() => ({
        render: (t, el) => {
          el.textContent = '[' + t + ']';
        },
      })),
    );
    ed.recover = function (e) {
      throw new Error('trap ' + (e.stack || e));
    };
    const bad = [];
    let steps = 0;
    for (let seed = from; seed < from + seeds && bad.length < 4; seed++) {
      let s = seed * 7919;
      const R = (n) => {
        s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
        return (s >> 8) % n;
      };
      const pick = (a) => a[R(a.length)];
      ed.setContent(
        pick([
          'a b c\n\n- x\n- y\n\n| a | b | c |\n| --- | --- | --- |\n| d | e | f |\n| g | h | i |\n\nend',
          '# T\n\none $x^2$ two\n\n```js\nlet a\n```\n\n> q',
          '| a | b |\n| --- | --- |\n| c | d |\n| e | f |\n| g | h |',
        ]),
      );
      const log = [];
      const place = () => {
        const n = ed.state.blocks;
        const id = ed.doc.at(R(n));
        return [id, R(ed.doc.info(id).length + 1)];
      };
      const ops = [
        ['exec', 'type', 'bullet'],
        ['exec', 'type', 'toggle'],
        ['exec', 'type', 'todo'],
        ['exec', 'type', 'heading2'],
        ['exec', 'type', 'paragraph'],
        ['exec', 'enter'],
        ['exec', 'enter'],
        ['exec', 'table', 2, 3],
        ['exec', 'rowBelow'],
        ['exec', 'column', 1],
        ['exec', 'column', -1],
        ['exec', 'mergeCells'],
        ['exec', 'mergeCells'],
        ['exec', 'splitCell'],
        ['exec', 'removeRow'],
        ['exec', 'headerRow'],
        ['exec', 'indent', 1],
        ['exec', 'indent', -1],
        ['exec', 'align', 1],
        ['exec', 'toggle', 'bold'],
        ['exec', 'set', 'color', 2],
        ['exec', 'object', 'math', 'y'],
        ['exec', 'undo'],
        ['exec', 'undo'],
        ['exec', 'redo'],
        ['exec', 'duplicate'],
        ['exec', 'removeBlock'],
        ['exec', 'twist'],
        ['ins', 'hi'],
        ['ins', '\n'],
        ['del'],
        ['cellTab'],
      ];
      for (let i = 0; i < 40; i++) {
        const [a, ao] = place();
        const [z, zo] = R(3) ? [a, ao] : place();
        ed.doc.select(a, ao, z, zo);
        ed.st = null;
        if (ed.doc.info(ed.state.focus).folded) continue;
        {
          const before = (id, o) => {
            if (ed.doc.info(id).type !== 10) return false;
            const t = ed.doc.describe(id).text;
            return t.charCodeAt(o) < 9;
          };
          if (before(a, ao) || before(z, zo)) continue;
        }
        ed.showCaret(true);
        const o = pick(ops);
        log.push([a, ao, z, zo, ...o]);
        steps++;
        try {
          if (o[0] === 'ins') ed.run((d) => d.insert(o[1]));
          else if (o[0] === 'del')
            ed.root.dispatchEvent(
              new InputEvent('beforeinput', { inputType: 'deleteContentBackward', cancelable: true, bubbles: true }),
            );
          else if (o[0] === 'cellTab') {
            if (ed.state.type === 10) ed.keys.get('Tab')(ed);
          } else if (o[1] === 'twist') {
            if (ed.state.type === 14) ed.exec('twist', ed.state.focus);
          } else ed.exec(o[1], ...o.slice(2));
          const wrong = (w) => {
            throw new Error(w);
          };
          for (const v of ed.shown) {
            const d = ed.doc.describe(v.id);
            if (v.text !== d.text) wrong('text ' + v.id + JSON.stringify([v.text, d.text]));
            if (!v.el.isConnected) wrong('off page');
            if ([9, 11, 13].includes(v.type)) continue;
            for (let k = 0; k < 3; k++) {
              const off = R(d.text.length + 1);
              if (v.boxes) {
                const b = ed.boxAt(v, off);
                if (off < b.o || v.cells[b.cell].off) continue;
              }
              const q = ed.point(v.id, off);
              const w = ed.where(q[0], q[1]);
              if (!w || w.id !== v.id || w.off !== off) wrong('caret ' + JSON.stringify([v.type, d.text, off, w]));
            }
          }
          const s = ed.state;
          if (ed.doc.info(s.focus).folded) wrong('caret in a closed toggle');
        } catch (e) {
          bad.push({ seed, i, why: (String(e) + (e.stack || '')).slice(0, 900), log: log.slice(-3) });
          break;
        }
      }
      if (bad.length && bad[bad.length - 1].seed === seed) continue;
      const j = JSON.stringify(ed.getJSON());
      const h = ed.getHTML();
      ed.setContent(JSON.parse(j));
      const j2 = JSON.stringify(ed.getJSON());
      if (j !== j2) {
        let k = 0;
        while (j[k] === j2[k]) k++;
        bad.push({
          seed,
          why: 'json',
          j: j.slice(Math.max(0, k - 160), k + 100),
          j2: j2.slice(Math.max(0, k - 160), k + 100),
        });
      }
      ed.setContent(h);
      const h2 = ed.getHTML();
      const tidy = (t) =>
        t
          .replace(/(<p[^>]*>)\s+<\/p>/g, '$1</p>')
          .replace(/\s*<br>\s*/g, '|')
          .replace(/\s+/g, ' ')
          .replace(/ ?(<[^>]+>) ?/g, '$1')
          .replace(/<(strong|span)(?: data-(?:ink|size)[^>]*)?><\/\1>/g, '')
          .replace(/<(strong|span)(?: data-(?:ink|size)[^>]*)?><\/\1>/g, '')
          .replace(/\|/g, '')
          .replace(/<p><\/p>(?=<\/t)/, '');
      {
        const a = tidy(h),
          b = tidy(h2);
        if (a !== b) {
          let k = 0;
          while (a[k] === b[k]) k++;
          bad.push({
            seed,
            why: 'html',
            full: h,
            h: a.slice(Math.max(0, k - 60), k + 60),
            h2: b.slice(Math.max(0, k - 60), k + 60),
          });
        }
      }
    }
    return { steps, bad };
  },
  [from, seeds],
);
console.log(engine, 'storm', out.steps, 'steps, bad', out.bad.length, JSON.stringify(out.bad).slice(0, 6000));
await b.close();
srv.close();
