/** Documents on paper: a view with real pages that you write in, and the same pages in print. */
import { PAPER, setup } from './docx.js';
import { Editor } from './blooddocs.js';

const MM = 96 / 25.4;
const PT = 96 / 72;
const GAP = 26;
/** Kinds of block whose lines may go on at the next page. */
const FLOWS = new Set([0]);
const HEAD = new Set([1, 2, 3]);

/** What goes in a header or a footer: `{page}`, `{pages}`, `{title}` and `{date}` are filled in. */
export const fill = (s, page, pages, title) =>
  s
    .replaceAll('{page}', page)
    .replaceAll('{pages}', pages)
    .replaceAll('{title}', title)
    .replaceAll('{date}', new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }));

class Pager {
  setup(ed) {
    this.ed = ed;
    ed.pages = this;
    /** What each block got on top of its own height: `lead` before it, and `cuts` between its lines. */
    this.extra = new Map();
    this.count = 1;
    this.sheets = document.createElement('div');
    this.sheets.className = 'rb-sheets';
    this.sheets.contentEditable = 'false';
    this.sheets.setAttribute('aria-hidden', 'true');
    ed.on('draw', () => this.drawn());
    ed.on('change', () => this.look());
    this.look();
  }
  /** The page setup in the document's map. Everyone who has it open shares it. */
  get now() {
    return this.ed.doc.map('page').get('page') ?? {};
  }
  set(o) {
    this.ed.run((d) => d.put('page', { ...this.now, ...o }), { focus: false, reveal: false });
    this.look();
  }
  look() {
    const { ed } = this;
    const s = this.now;
    const key = JSON.stringify(s);
    if (key === this.key) return;
    this.key = key;
    this.on = !!s.on;
    const p = (this.p = setup(s));
    const [w, h] = (PAPER[p.size] ?? PAPER.A4).map((x) => x * PT);
    [this.w, this.h] = p.wide ? [h, w] : [w, h];
    [this.t, this.r, this.b, this.l] = p.margins.map((x) => x * MM);
    const { root, scroller } = ed;
    scroller.classList.toggle('rb-paged', this.on);
    if (this.on) {
      scroller.prepend(this.sheets);
      root.style.width = root.style.maxWidth = this.w + 'px';
      root.style.padding = `${this.t + this.top}px ${this.r}px ${GAP * 2}px ${this.l}px`;
    } else {
      this.sheets.remove();
      root.style.width = root.style.maxWidth = root.style.padding = '';
      for (const [id, x] of this.extra) this.tell(id, x, null);
      this.extra.clear();
      for (const v of ed.views.values()) this.dress(v);
    }
    ed.padTop = undefined;
    ed.fit(true);
    ed.draw();
  }
  top = GAP;
  /** Tells the engine that a block is taller or shorter by what changed around it. */
  tell(id, was, x) {
    const sum = (o) => (o ? o.lead + o.cuts.reduce((a, c) => a + c[1], 0) : 0);
    const d = sum(x) - sum(was);
    const h = this.high.get(id);
    if (d && h !== undefined) this.ed.doc.measured(id, h + d);
  }
  dress(v) {
    const x = this.on ? this.extra.get(v.id) : null;
    const lead = x?.lead ?? 0;
    const s = v.el.style;
    if (v.lead !== lead || (lead && !s.marginTop)) {
      v.lead = lead;
      s.marginTop = lead ? lead + 'px' : '';
    }
    const cuts = x?.cuts.length ? JSON.stringify(x.cuts) : '';
    if ((v.el.cuts ?? '') !== cuts) {
      v.el.cuts = cuts;
      v.el.classList.toggle('rb-cut', !!cuts);
      if (cuts) {
        // One float whose shape leaves room for the lines and keeps them out of the space between pages.
        let y = 0;
        const shape = x.cuts.flatMap(([at, g]) => {
          const a = y + at;
          y = a + g;
          // It starts a little late, so that rounding never pushes the line above it.
          return [`0 ${a + 1}px`, `100% ${a + 1}px`, `100% ${y}px`, `0 ${y}px`];
        });
        s.setProperty('--cut', `polygon(${shape.join(',')})`);
        s.setProperty('--cut-h', y + 'px');
      }
    }
  }
  drawn() {
    if (!this.on) return;
    for (const v of this.ed.shown) this.dress(v);
    this.lay();
    this.paint();
  }
  /** The y of the first line of page `k`, counted from the top of the text. */
  start(k) {
    return k * (this.h + this.top);
  }
  /** Goes through the document and decides where each block and each line stands. */
  lay() {
    const { ed } = this;
    const { doc } = ed;
    if (this.busy) return;
    const l = doc.list('heights');
    const high = (this.high = new Map());
    for (let i = 0; i < l.length; i += 3) high.set(l[i], l[i + 2] / 64);
    const room = this.h - this.t - this.b;
    const notes = this.notesOf();
    const natural = (id) => {
      const x = this.extra.get(id);
      return high.get(id) - (x ? x.lead + x.cuts.reduce((a, c) => a + c[1], 0) : 0);
    };
    const next = new Map();
    this.on1 = new Map();
    let k = 0;
    let y = 0;
    let kept = this.held(0, notes, []);
    let force = false;
    const turn = () => {
      k++;
      kept = 0;
    };
    for (let i = 0; i < l.length; i += 3) {
      const id = l[i];
      const type = l[i + 1];
      const h = natural(id);
      const mine = notes.get(id) ?? 0;
      let lead = 0;
      const cuts = [];
      let end = this.start(k) + room - kept;
      const fresh = y <= this.start(k) + 0.5;
      // A heading stays with the first lines of what follows it.
      let need = h;
      if (HEAD.has(type) && i + 3 < l.length) need += Math.min(natural(l[i + 3]), 70);
      if (force || (!fresh && y > end)) {
        turn();
        lead = this.start(k) - y;
        y = this.start(k);
        end = y + room;
        force = false;
      }
      if (y + need + mine > end + 0.5) {
        const lines = FLOWS.has(type) ? this.lines(id, h) : null;
        if (!lines) {
          if (y > this.start(k) + 0.5) {
            turn();
            lead += this.start(k) - y;
            y = this.start(k);
          }
        } else {
          const { pad, line, n } = lines;
          let from = 0;
          let at = y + pad;
          for (;;) {
            end = this.start(k) + room - kept - (from ? 0 : mine);
            const fit = Math.floor((end - at + 0.5) / line);
            const left = n - from;
            if (fit >= left) break;
            // Never one line alone at the foot or at the head of a page.
            let take = left - fit < 2 ? left - 2 : fit;
            if (take < 2) take = 0;
            if (!take && !from) {
              if (y > this.start(k) + 0.5) {
                turn();
                lead += this.start(k) - y;
                y = this.start(k);
                at = y + pad;
                continue;
              }
              take = Math.max(1, fit);
            }
            if (take <= 0) take = 1;
            const stop = at + take * line;
            turn();
            const g = this.start(k) - stop;
            // Counted from the first line, or from the end of the cut before.
            cuts.push([take * line, g]);
            at = this.start(k);
            from += take;
          }
        }
      }
      this.on1.set(id, k);
      kept += mine;
      y += h + cuts.reduce((a, c) => a + c[1], 0);
      while (y > this.start(k) + room + this.top + this.b && !FLOWS.has(type)) k++;
      if (this.breaks(id, type)) force = true;
      if (lead || cuts.length) next.set(id, { lead, cuts });
    }
    this.count = k + 1;
    let hit = false;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    this.busy = true;
    for (const id of new Set([...this.extra.keys(), ...next.keys()])) {
      const a = this.extra.get(id);
      const b = next.get(id);
      if (same(a, b)) continue;
      this.tell(id, a, b);
      hit = true;
    }
    this.extra = next;
    if (hit) ed.draw();
    this.busy = false;
    // The text ends where the last page does.
    const rest = this.start(k) + this.h - this.t - y;
    ed.root.style.paddingBottom = Math.max(0, rest) + GAP + 'px';
  }
  held() {
    return 0;
  }
  breaks(id, type) {
    return type === 13 && /"kind":"pagebreak"/.test(this.ed.doc.string(this.ed.doc.info(id).data));
  }
  /** Lines of a block, when it is made of lines of one height. */
  lines(id, h) {
    const v = this.ed.views.get(id);
    let pad = 6;
    let line = this.line ?? 27.2;
    if (v?.el) {
      const cs = getComputedStyle(v.el);
      pad = parseFloat(cs.paddingTop);
      line = this.line = parseFloat(cs.lineHeight);
    }
    const n = (h - 2 * pad) / line;
    if (Math.abs(n - Math.round(n)) > 0.08 && v?.el) return null;
    return n < 1.5 ? null : { pad, line, n: Math.round(n) };
  }
  /** How much room the footnotes of each block take at the foot of its page. */
  notesOf() {
    const m = new Map();
    const all = this.ed.notes?.list() ?? [];
    if (!all.length) return m;
    const chars = (this.w - this.l - this.r) / 6.6;
    for (const n of all)
      m.set(n.id, (m.get(n.id) ?? (m.size ? 0 : 0)) + 6 + 19 * Math.ceil((n.value.length + 4) / chars));
    return m;
  }
  sheet(k, title) {
    const s = document.createElement('div');
    s.className = 'rb-sheet';
    const say = (cls, t) => {
      if (!t) return;
      const e = document.createElement('div');
      e.className = cls;
      e.textContent = fill(t, k + 1, this.count, title);
      s.append(e);
      return e;
    };
    const head = say('rb-head', this.p.header);
    const foot = say('rb-foot', this.p.footer);
    if (head) head.style.cssText = `left:${this.l}px;right:${this.r}px;top:${this.t * 0.42}px`;
    if (foot) foot.style.cssText = `left:${this.l}px;right:${this.r}px;bottom:${this.b * 0.42}px`;
    const mine = (this.ed.notes?.list() ?? []).filter((n) => this.on1.get(n.id) === k);
    if (mine.length) {
      const box = document.createElement('ol');
      box.className = 'rb-notes';
      box.style.cssText = `left:${this.l}px;right:${this.r}px;bottom:${this.b}px`;
      box.append(...mine.map((n) => this.ed.notes.row(n)));
      s.append(box);
    }
    return s;
  }
  title() {
    const { doc } = this.ed;
    for (let id = 0, i = 0; id !== null && i < 9; id = doc.next(id), i++)
      if (doc.text(id).trim()) return doc.text(id).trim();
    return '';
  }
  /** Draws the sheets that are in view, behind the text. */
  paint() {
    const { scroller, root } = this.ed;
    const step = this.h + this.top;
    const a = Math.max(0, Math.floor((scroller.scrollTop - 400) / step));
    const z = Math.min(this.count - 1, Math.floor((scroller.scrollTop + (scroller.clientHeight || 800) + 400) / step));
    const title = this.title();
    const key = [
      a,
      z,
      this.count,
      title,
      this.key,
      root.offsetLeft,
      JSON.stringify((this.ed.notes?.list() ?? []).map((n) => [n.value, this.on1.get(n.id)])),
    ].join();
    if (key === this.drew) return;
    this.drew = key;
    this.sheets.style.height = '0';
    this.sheets.replaceChildren(
      ...Array.from({ length: Math.max(0, z - a + 1) }, (_, i) => {
        const s = this.sheet(a + i, title);
        s.style.cssText = `top:${this.top + (a + i) * step}px;left:${root.offsetLeft}px;width:${this.w}px;height:${this.h}px`;
        return s;
      }),
    );
  }
}
/** Adds pages to an editor: `editor.pages.set({ on: true, size: 'A4', footer: '{page} of {pages}' })`. */
export const pages = () => new Pager();

/** Builds every page in `doc`, a document of its own such as an iframe's, ready to print. */
export async function press(ed, doc = document) {
  const box = doc.createElement('div');
  box.className = ed.scroller.className;
  box.style.cssText = 'position:absolute;left:0;top:0;width:2000px;height:1200px;overflow:hidden';
  doc.body.append(box);
  const copy = new Editor({
    element: box,
    doc: ed.doc.fork(),
    engine: ed.doc.module,
    editable: false,
    extensions: [...(ed.printing?.() ?? []), pages()],
  });
  copy.over = 1e9;
  const p = copy.pages;
  if (!p.on) copy.doc.put('page', { ...p.now, on: true });
  p.look();
  copy.draw();
  await doc.fonts?.ready;
  // Heights settle in a few rounds: blocks are measured, then pushed to where they belong.
  const beat = () => new Promise((r) => doc.defaultView.requestAnimationFrame(() => setTimeout(r)));
  for (let i = 0, was = ''; i < 40; i++) {
    await beat();
    const now = JSON.stringify([...p.extra]) + p.count;
    if (now === was && i > 3) break;
    was = now;
  }
  const title = p.title();
  const out = doc.createElement('div');
  out.className = box.className + ' rb-press';
  const step = p.h + p.top;
  const sheets = Array.from({ length: p.count }, (_, k) => {
    const s = p.sheet(k, title);
    s.style.cssText = `width:${p.w}px;height:${p.h}px`;
    const area = doc.createElement('div');
    area.className = 'rb-area rb-page';
    area.style.cssText = `left:${p.l}px;top:${p.t}px;width:${p.w - p.l - p.r}px;height:${p.h - p.t - p.b}px`;
    s.append(area);
    out.append(s);
    return area;
  });
  for (const v of copy.shown) {
    const lead = v.lead ?? 0;
    const y = v.y + lead;
    for (let k = Math.max(0, Math.floor((y + 0.5) / step)); k * step < v.y + v.h - 0.5 && k < p.count; k++) {
      const e = v.el.cloneNode(true);
      e.style.position = 'absolute';
      e.style.left = e.style.right = '0';
      e.style.marginTop = '0';
      e.style.top = y - k * step + 'px';
      if (y - k * step < p.h - p.t - p.b) sheets[k].append(e);
      if (!v.el.cuts) break;
    }
  }
  copy.destroy();
  box.remove();
  const css = doc.createElement('style');
  css.textContent = `@page{size:${p.w / MM}mm ${p.h / MM}mm;margin:0}html,body{margin:0;padding:0;height:auto;overflow:visible;background:#fff;color-scheme:light}`;
  doc.head.append(css);
  doc.body.append(out);
  return { pages: p.count, element: out };
}

/** Opens the browser's print dialog with the document on its pages. "Save as PDF" is one of the printers. */
export async function print(ed) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;left:-9999px;top:0;width:2100px;height:1300px;border:0;visibility:hidden';
  document.body.append(f);
  const d = f.contentDocument;
  d.documentElement.lang = document.documentElement.lang;
  d.title = document.title;
  const sheets = [...document.querySelectorAll('link[rel=stylesheet], style')].map((x) => {
    const y = d.importNode(x, true);
    if (y.href) y.href = x.href;
    d.head.append(y);
    return y.href && new Promise((r) => ((y.onload = r), (y.onerror = r)));
  });
  await Promise.all(sheets);
  const r = await press(ed, d);
  f.contentWindow.addEventListener('afterprint', () => f.remove());
  f.contentWindow.focus();
  f.contentWindow.print();
  return r.pages;
}
