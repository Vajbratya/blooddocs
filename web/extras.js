/** Blood Docs extras: comments, column resizing and formulas. Each one is an extension you pass to
 *  `new Editor({ extensions: [...] })` or `editor.use(...)`. */
import { painted, table, TYPES } from './blooddocs.js';

const ROW = TYPES.indexOf('row');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ── comments ──────────────────────────────────────────────────────────────────────────────

/** Comments live in the document's own map, so they sync, merge and save with the text. A comment
 *  holds on to two characters, not to positions: it stays on its words while everyone edits. */
export class Comments {
  /** `me` is who writes: any small value you can turn into a name later. */
  constructor({ me = null } = {}) {
    this.me = me;
    this.open = null;
  }
  setup(ed) {
    this.ed = ed;
    this.paint = new Map();
    ed.comments = this;
    ed.on('draw', () => this.draw());
    ed.ac.signal.addEventListener('abort', () => this.clear());
    ed.root.addEventListener(
      'click',
      () => {
        ed.readCaret();
        const s = ed.state;
        if (!s.empty) return;
        const c = this.at(s.focus, s.focusOffset)[0];
        if (c) ed.emit('comment', c);
      },
      { signal: ed.ac.signal },
    );
  }
  put(k, v) {
    this.ed.run((d) => d.put(k, v), { focus: false, reveal: false });
  }
  /** Comments on the selection. Returns the new comment's id. */
  add(text) {
    const { ed } = this;
    const s = ed.state;
    if (s.empty) return null;
    const { doc } = ed;
    // A pin holds the character before the caret: here the first one of the selection, and the last.
    doc.select(s.from, Math.min(s.fromOffset + 1, doc.info(s.from).length));
    const a = doc.pin().slice(2);
    doc.select(s.to, s.toOffset);
    const z = doc.pin().slice(2);
    doc.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
    const id = uid();
    ed.doc.tick();
    this.put('c:' + id, { a, z });
    this.reply(id, text);
    return id;
  }
  reply(id, text) {
    this.put(`m:${id}:${uid()}`, { by: this.me, at: Date.now(), text });
  }
  resolve(id, done = true) {
    this.put('r:' + id, done);
  }
  remove(id) {
    this.put('c:' + id, null);
  }
  /** Every comment, in the order of the text. `from` and `to` are places in the document. */
  list() {
    const { doc } = this.ed;
    const v = doc.state().versions;
    if (this.key === v + ':' + this.ed.past) return this.all;
    this.key = v + ':' + this.ed.past;
    const out = [];
    const by = new Map();
    const all = doc.map();
    for (const [k, m] of all)
      if (k.startsWith('m:') && m) {
        const id = k.split(':')[1];
        (by.get(id) ?? by.set(id, []).get(id)).push(m);
      }
    for (const [k, c] of all) {
      if (!k.startsWith('c:') || !Array.isArray(c?.a) || !Array.isArray(c.z)) continue;
      const id = k.slice(2);
      const from = doc.findPin(c.a[0], c.a[1]);
      const to = doc.findPin(c.z[0], c.z[1]);
      if (!from || !to) continue;
      if (from.shown) from.offset--;
      out.push({
        id,
        from,
        to,
        row: doc.row(from.id),
        last: doc.row(to.id),
        done: !!all.get('r:' + id),
        messages: (by.get(id) ?? []).sort((x, y) => x.at - y.at),
      });
    }
    return (this.all = out.sort((x, y) => x.row - y.row || x.from.offset - y.from.offset));
  }
  /** The words a comment is on. */
  quote(c) {
    const t = this.ed.doc.text(c.from.id);
    return c.row === c.last ? t.slice(c.from.offset, c.to.offset) : t.slice(c.from.offset);
  }
  /** Comments that cover a place, the shortest first. */
  at(id, off) {
    const row = this.ed.doc.row(id);
    return this.list()
      .filter(
        (c) =>
          !c.done &&
          (row > c.row || (row === c.row && off >= c.from.offset)) &&
          (row < c.last || (row === c.last && off <= c.to.offset)),
      )
      .sort((x, y) => x.last - x.row - (y.last - y.row) || x.to.offset - x.from.offset - (y.to.offset - y.from.offset));
  }
  /** Shows one comment as the open one. */
  show(id) {
    this.open = id;
    this.ed.draw();
  }
  clear() {
    for (const [r, h] of this.paint) h.delete(r);
    this.paint.clear();
  }
  draw() {
    const { ed } = this;
    const on = painted('rb-note');
    if (!on) return;
    this.clear();
    for (const c of this.list()) {
      if (c.done) continue;
      const h = c.id === this.open ? painted('rb-note-on') : on;
      for (const v of ed.shown ?? []) {
        if (v.row < c.row || v.row > c.last || !v.text) continue;
        const a = v.row === c.row ? c.from.offset : 0;
        const b = v.row === c.last ? c.to.offset : v.text.length;
        const r = b > a && ed.rangeIn(v, a, Math.min(b, v.text.length));
        if (!r) continue;
        h.add(r);
        this.paint.set(r, h);
      }
    }
  }
}
export const comments = (o) => new Comments(o);

// ── column widths ─────────────────────────────────────────────────────────────────────────

/** Drag the line between two columns to change their widths. */
export const columns = () => ({
  setup(ed) {
    const { root } = ed;
    let drag = null;
    const hit = (e) => {
      const el = e.target.closest?.('.rb-row');
      const v = el?.view;
      if (!v?.cells || !ed.editable || ed.past != null) return null;
      const r = v.el.getBoundingClientRect();
      const cs = getComputedStyle(v.el).gridTemplateColumns.split(' ').map(parseFloat);
      let x = r.left + parseFloat(getComputedStyle(v.el).paddingLeft);
      for (let i = 0; i < cs.length - 1; i++) {
        x += cs[i];
        if (Math.abs(e.clientX - x) < 5) return { v, i, w: cs };
      }
      return null;
    };
    const on = (n, f) => root.addEventListener(n, f, { signal: ed.ac.signal, capture: true });
    on('pointermove', (e) => {
      if (!drag) return void (root.style.cursor = e.pointerType !== 'touch' && hit(e) ? 'col-resize' : '');
      const w = [...drag.w];
      const by = Math.max(36 - w[drag.i], Math.min(w[drag.i + 1] - 36, e.clientX - drag.x));
      w[drag.i] += by;
      w[drag.i + 1] -= by;
      drag.now = w;
      for (const v of drag.rows) if (v.el) v.el.style.gridTemplateColumns = w.map((x) => `minmax(0,${x}fr)`).join(' ');
    });
    on('pointerdown', (e) => {
      const h = e.button === 0 && hit(e);
      if (!h) return;
      e.preventDefault();
      const i = ed.shown.indexOf(h.v);
      let a = i;
      let b = i;
      while (ed.shown[a - 1]?.type === ROW) a--;
      while (ed.shown[b + 1]?.type === ROW) b++;
      drag = { ...h, x: e.clientX, rows: ed.shown.slice(a, b + 1) };
      root.setPointerCapture(e.pointerId);
    });
    on('mousedown', (e) => {
      if (drag) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    const end = () => {
      const d = drag;
      drag = null;
      root.style.cursor = '';
      if (d?.now)
        ed.exec(
          'widths',
          d.v.id,
          d.now.map((x) => Math.round(x)),
        );
    };
    on('pointerup', end);
    on('pointercancel', end);
  },
});

// ── formulas ──────────────────────────────────────────────────────────────────────────────

/** Draws `$x^2$` in a line and formula blocks. `load` returns KaTeX, or a promise of it, and runs
 *  the first time a formula is on screen. */
export const math = (load) => {
  let katex = null;
  let ask = null;
  const draw = (el, tex, block) => {
    const go = () => {
      if (!katex || el.tex !== tex) return;
      try {
        katex.render(tex || '\\square', el, { throwOnError: false, displayMode: block });
      } catch {
        el.textContent = tex;
      }
    };
    el.tex = tex;
    if (katex) return go();
    el.textContent = tex || 'Formula';
    ask ??= Promise.resolve()
      .then(load)
      .then(
        (k) => (katex = k),
        () => {},
      );
    ask.then(go);
  };
  return {
    atoms: {
      math: (el, tex) => {
        el.setAttribute('aria-label', tex);
        draw(el, tex, false);
      },
    },
    embeds: {
      math: (data, update) => {
        const box = document.createElement('div');
        box.className = 'rb-math';
        const out = document.createElement('div');
        const inp = document.createElement('textarea');
        inp.rows = 1;
        inp.spellcheck = false;
        inp.setAttribute('aria-label', 'Formula in TeX');
        inp.placeholder = 'TeX, such as \\int_0^1 x^2 dx';
        inp.value = data.tex ?? '';
        box.append(out, inp);
        draw(out, inp.value, true);
        inp.addEventListener('input', () => draw(out, inp.value, true));
        const save = () => {
          if (inp.value !== (data.tex ?? '')) update({ ...data, tex: inp.value });
        };
        inp.addEventListener('blur', save);
        inp.addEventListener('keydown', (e) => {
          if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
            e.preventDefault();
            inp.blur();
          }
        });
        return box;
      },
    },
  };
};
export { table };
