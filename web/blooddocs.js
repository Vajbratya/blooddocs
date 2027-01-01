/**
 * Blood Docs: a rich text editor whose document engine is written in Blood.
 *
 * The engine (blooddocs.wasm) owns the text, the undo steps, the versions, the merge rules, search and
 * the page layout. This file does what only a browser can: it draws the blocks near the screen,
 * reads input events, and keeps the caret in step.
 */

export const TYPES = [
  'paragraph',
  'heading1',
  'heading2',
  'heading3',
  'bullet',
  'number',
  'todo',
  'quote',
  'code',
  'rule',
  'row',
  'image',
  'callout',
  'embed',
  'toggle',
];
export const MARKS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'highlight',
  'script',
  'color',
  'size',
  'font',
];
const T = Object.fromEntries(TYPES.map((n, i) => [n, i]));
const M = Object.fromEntries(MARKS.map((n, i) => [n, i]));
const NONE = 0xffffffff;
/** Marks at the start of a line inside a table cell. */
const LINE = { bullet: '\x01', number: '\x02', todo: '\x03', done: '\x04', quote: '\x05', heading3: '\x06' };
const LINES = ['', 'bullet', 'number', 'todo', 'done', 'quote', 'heading3'];
/** An object inside a line, such as a mention or a formula. */
/** The value of highlight, script, colour, size or font: five bits each. */
const lookAt = (look, k) => (look >>> ((k - 6) * 5)) & 31;
const OBJ = '\ufffc';
const solid = (t) => t === 9 || t === 11 || t === 13;
const RS = '\x1e';
const US = '\x1f';
const EPOCH = 1.76e12;
const utf16 = new TextDecoder('utf-16le');
const utf8 = new TextDecoder();
const enc8 = new TextEncoder();
const NOTHING = new Uint8Array(0);

let compiled;
/** Fetches and compiles the engine once per page. */
export function loadEngine(url = new URL('./blooddocs.wasm', import.meta.url)) {
  return (compiled ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`Blood Docs: ${url} answered ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => WebAssembly.compile(b))
    .catch((e) => {
      compiled = null;
      throw e;
    }));
}

// ── engine ──────────────────────────────────────────────────────────────────────────────────

/** One document. Works without a page, for example in a worker or on a server. */
export class Doc {
  constructor(module, author = 1 + Math.floor(Math.random() * 0xfffffff0)) {
    this.module = module;
    this.author = author;
    const e = (this.e = new WebAssembly.Instance(module, {}).exports);
    e.__wasm_call_ctors?.();
    this.h = e.r_new(author);
    this.nOut = 1 << 14;
    this.pOut = this.alloc(this.nOut * 4);
    this.nTxt = 1 << 15;
    this.pTxt = this.alloc(this.nTxt * 2);
    this.nIn = 1 << 12;
    this.pIn = this.alloc(this.nIn * 2);
  }
  alloc(n) {
    const p = this.e.blood_alloc(n, 16) >>> 0;
    if (!p) throw new Error('Blood Docs: out of memory');
    return p;
  }
  get out() {
    if (this.b1 !== this.e.memory.buffer) this.views();
    return this.vOut;
  }
  get txt() {
    if (this.b1 !== this.e.memory.buffer) this.views();
    return this.vTxt;
  }
  views() {
    this.b1 = this.e.memory.buffer;
    this.vOut = new Uint32Array(this.b1, this.pOut, this.nOut);
    this.vTxt = new Uint16Array(this.b1, this.pTxt, this.nTxt);
  }
  /** Lends `s` to the engine as UTF-16 for the length of `f`. */
  withText(s, f) {
    const n = s.length;
    const small = n <= this.nIn;
    const p = small ? this.pIn : this.alloc(n * 2);
    const v = new Uint16Array(this.e.memory.buffer, p, n);
    for (let i = 0; i < n; i++) v[i] = s.charCodeAt(i);
    try {
      return f(p, n);
    } finally {
      if (!small) this.e.blood_free(p, n * 2);
    }
  }
  withU32(a, f) {
    if (!a.length) return f(0, 0);
    const p = this.alloc(a.length * 4);
    new Uint32Array(this.e.memory.buffer, p, a.length).set(a);
    try {
      return f(p, a.length);
    } finally {
      this.e.blood_free(p, a.length * 4);
    }
  }
  withBytes(b, f) {
    if (!b.length) return f(0, 0);
    const p = this.alloc(b.length);
    new Uint8Array(this.e.memory.buffer, p, b.length).set(b);
    try {
      return f(p, b.length);
    } finally {
      this.e.blood_free(p, b.length);
    }
  }
  /** Copies the `n` bytes the engine just produced. */
  take(n) {
    if (!n) return new Uint8Array(0);
    const p = this.alloc(n);
    this.e.r_take(this.h, p, n);
    const b = new Uint8Array(this.e.memory.buffer, p, n).slice();
    this.e.blood_free(p, n);
    return b;
  }
  tick(now = Date.now()) {
    this.e.r_now(this.h, Math.max(0, Math.floor((now - EPOCH) / 100)) >>> 0);
  }

  // selection and state
  state() {
    this.e.r_sel(this.h, this.pOut, this.nOut);
    const o = this.out;
    return {
      anchor: o[0],
      anchorOffset: o[1],
      focus: o[2],
      focusOffset: o[3],
      from: o[4],
      fromOffset: o[5],
      to: o[6],
      toOffset: o[7],
      version: o[8],
      versions: o[9],
      undos: o[10],
      redos: o[11],
      blocks: o[12],
      chars: o[13],
      words: o[14],
      type: o[15],
      suggested: !!o[16],
      empty: o[0] === o[2] && o[1] === o[3],
    };
  }
  select(a, ao, f = a, fo = ao) {
    this.e.r_select(this.h, a, ao, f, fo);
  }
  selectAll() {
    this.e.r_all(this.h);
  }
  pin() {
    this.e.r_pin(this.h, this.pOut, this.nOut);
    return Array.from(this.out.subarray(0, 4));
  }
  findPin(author, time) {
    if (!this.e.r_find_pin(this.h, author, time, this.pOut, this.nOut)) return null;
    return { id: this.out[0], offset: this.out[1], shown: !!this.out[2] };
  }

  // commands
  insert(s, kind = 0) {
    this.withText(s, (p, n) => this.e.r_insert(this.h, p, n, 0, 0, 0, 0, kind));
  }
  enter() {
    this.e.r_enter(this.h);
  }
  remove(back = true) {
    this.e.r_remove(this.h, back ? 1 : 0);
  }
  removeBlocks() {
    this.e.r_cut(this.h);
  }
  mark(name, value = 1) {
    this.e.r_mark(this.h, M[name] ?? name, value);
  }
  markAt(name) {
    return this.e.r_mark_at(this.h, M[name] ?? name);
  }
  clearMarks() {
    this.e.r_mark(this.h, 99, 0);
  }
  setAttr(key, value, rel = 0) {
    this.e.r_set(this.h, key, value, rel);
  }
  undo() {
    return !!this.e.r_undo(this.h, 0);
  }
  redo() {
    return !!this.e.r_undo(this.h, 1);
  }
  /** Runs `f` as one undo step. */
  group(f) {
    // A group inside a group belongs to it.
    if (this.held) return f();
    this.held = true;
    this.e.r_hold(this.h, 1);
    try {
      return f();
    } finally {
      this.held = false;
      // After a stop inside the engine this document is gone, and the editor has already made a new one.
      try {
        this.e.r_hold(this.h, 0);
      } catch (e) {
        if (!(e instanceof WebAssembly.RuntimeError)) throw e;
      }
    }
  }
  markdown(s) {
    // [^1] with its text somewhere below is a footnote.
    if (/^\[\^[^\]\s]+\]:/m.test(s)) {
      const notes = new Map();
      s = s.replace(
        /^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t)\S.*)*)\n?/gm,
        (_, k, t) => (notes.set(k, t.replace(/\s*\n\s*/g, ' ')), ''),
      );
      s = s.replace(/\[\^([^\]\s]+)\]/g, (m, k) => (notes.has(k) ? `^[${notes.get(k).replace(/[[\]]/g, '')}]` : m));
    }
    this.withText(s.replace(/[\x1e\x1f]/g, ' '), (p, n) => this.e.r_md(this.h, p, n));
  }
  drop(frag) {
    this.withText(frag.text, (p, n) =>
      this.withU32(frag.attrs, (a, an) =>
        this.withU32(frag.marks, (m, mn) => this.e.r_drop(this.h, p, n, a, an, m, mn)),
      ),
    );
  }
  moveTo(id) {
    this.e.r_move(this.h, id ?? NONE);
  }

  // blocks
  row(id) {
    return this.e.r_nav(this.h, id, 0);
  }
  at(row) {
    return this.e.r_nav(this.h, row, 1) >>> 0;
  }
  next(id) {
    const x = this.e.r_nav(this.h, id, 2) >>> 0;
    return x === NONE ? null : x;
  }
  prev(id) {
    const x = this.e.r_nav(this.h, id, 3) >>> 0;
    return x === NONE ? null : x;
  }
  /** The nearest block that is not inside a closed toggle, after (1) or before (-1). */
  seen(id, dir) {
    const x = this.e.r_nav(this.h, id, dir > 0 ? 4 : 5) >>> 0;
    return x === NONE ? null : x;
  }
  info(id) {
    if (!this.e.r_info(this.h, id, this.pOut, this.nOut)) return null;
    const o = this.out;
    return {
      type: o[0],
      indent: o[1],
      flag: o[2],
      data: o[3],
      length: o[4],
      live: !!o[5],
      align: o[6],
      folded: !!o[7],
      locked: !!o[8],
    };
  }
  describe(id, authors = false) {
    for (;;) {
      const r = this.e.r_describe(this.h, id, authors ? 1 : 0, this.pOut, this.nOut, this.pTxt, this.nTxt);
      const n = Number(BigInt.asUintN(32, r));
      const k = Number(BigInt.asUintN(32, r >> 32n));
      if (k <= this.nOut && n <= this.nTxt) {
        const o = this.out;
        const t = this.txt;
        const text = n < 48 ? String.fromCharCode.apply(null, t.subarray(0, n)) : utf16.decode(t.subarray(0, n));
        return {
          type: o[0],
          indent: o[1],
          flag: o[2],
          data: o[3],
          ver: o[4],
          fresh: o[5],
          align: o[6],
          locked: !!o[7],
          spans: o.slice(8, k),
          text,
        };
      }
      if (k > this.nOut) {
        this.room(k * 2);
      }
      if (n > this.nTxt) {
        this.e.blood_free(this.pTxt, this.nTxt * 2);
        this.nTxt = n * 2;
        this.pTxt = this.alloc(this.nTxt * 2);
      }
      this.views();
    }
  }
  /** The text of a block as it is now, without words that a review still shows as deleted. */
  text(id) {
    return this.rich(id)
      .map((x) => x.s)
      .join('');
  }
  /** The same in pieces: `[{ s, marks }]`. */
  rich(id) {
    const d = this.describe(id);
    const out = [];
    let at = 0;
    for (let i = 0; i < d.spans.length; i += 6) {
      const s = d.text.slice(at, (at += d.spans[i]));
      if (d.spans[i + 4] === 2) continue;
      const b = d.spans[i + 1];
      const look = d.spans[i + 5];
      const marks = {};
      for (let k = 0; k < 11; k++)
        if ((b >> k) & 1)
          marks[MARKS[k]] = k === M.link ? this.string(d.spans[i + 2]) : k >= M.highlight ? lookAt(look, k) : 1;
      out.push({ s, marks });
    }
    return out;
  }
  /** Gives each letter from block `id` on a color, as one edit. `cells` holds pairs: a number of
   *  letters, and 0 for no color or 1 + a place in `palette`, whose colors are `0xrrggbb`. `data` is
   *  a few bytes to keep with the picture. Returns how many letters were painted. */
  paint(id, palette, cells, { offset = 0, data = NOTHING } = {}) {
    const n = cells.length >> 1;
    const size = palette.length * 4 + n * 4 + data.length;
    if (!(size <= this.nPen)) {
      if (this.pPen) this.e.blood_free(this.pPen, this.nPen);
      this.nPen = size * 2 + 1024;
      this.pPen = this.alloc(this.nPen);
    }
    const u = new Uint32Array(this.e.memory.buffer, this.pPen, palette.length + n);
    u.set(palette);
    for (let i = 0, k = palette.length; i < n; i++) u[k + i] = (cells[i * 2] << 8) | cells[i * 2 + 1];
    const pc = this.pPen + palette.length * 4;
    const pd = pc + n * 4;
    new Uint8Array(this.e.memory.buffer, pd, data.length).set(data);
    return this.e.r_paint(this.h, id, offset, this.pPen, palette.length, pc, n, pd, data.length);
  }
  /** The colors of the letters of a block, as pairs of a number of letters and `0x1rrggbb`, or 0 for
   *  none. `null` when the block has no color. */
  painted(id) {
    for (;;) {
      const k = this.e.r_painted(this.h, id, this.pOut, this.nOut);
      if (!k) return null;
      if (k <= this.nOut) return this.out.slice(0, k);
      this.room(k * 2);
    }
  }
  /** The bytes that were kept with the picture a block begins with. */
  paintData(id) {
    return this.take(this.e.r_paint_note(this.h, id));
  }
  string(id) {
    return id ? utf8.decode(this.take(this.e.r_str(this.h, id))) : '';
  }
  intern(s) {
    return this.withBytes(enc8.encode(s), (p, n) => this.e.r_str_add(this.h, p, n));
  }

  // layout
  window(y0, y1) {
    this.e.r_window(this.h, y0, y1, this.pOut, this.nOut);
    const o = this.out;
    return o.slice(0, 2 + o[1] * 6);
  }
  top(id) {
    return this.e.r_top(this.h, id);
  }
  height() {
    return this.e.r_total(this.h);
  }
  measured(id, px) {
    this.e.r_height(this.h, id, px);
  }
  metrics(width, m) {
    const p = this.alloc(m.length * 4);
    new Float32Array(this.e.memory.buffer, p, m.length).set(m);
    this.e.r_metrics(this.h, width, p, m.length);
    this.e.blood_free(p, m.length * 4);
  }

  // search
  find(s, exact = false) {
    const n = this.withText(s, (p, k) => this.e.r_find(this.h, p, k, exact ? 1 : 0));
    const all = new Uint32Array(n * 2);
    for (let i = 0; i < n;) {
      const k = this.e.r_hits(this.h, i, this.pOut, this.nOut);
      if (!k) break;
      all.set(this.out.subarray(0, k * 2), i * 2);
      i += k;
    }
    return all;
  }
  replaceAll(find, by, exact = false) {
    this.withText(find, (p, k) => this.e.r_find(this.h, p, k, exact ? 1 : 0));
    return this.withText(by, (p, n) => this.e.r_replace(this.h, find.length, p, n));
  }

  /** Adds a fragment of whole blocks after block `id`. */
  add(id, frag) {
    this.select(id, this.info(id).length);
    this.withText(frag.text, (p, n) =>
      this.withU32(frag.attrs, (a, an) =>
        this.withU32(frag.marks, (m, mn) => this.e.r_insert(this.h, p, n, a, an, m, mn, 0)),
      ),
    );
  }
  /** Adds an empty paragraph after block `id` and puts the caret in it. Returns its id. */
  after(id) {
    this.select(id, this.info(id).length);
    this.e.r_insert(this.h, ...text16(this, RS), ...u32(this, [0, 0]), 0, 0, 0);
    const n = this.next(id);
    this.select(n, 0);
    return n;
  }

  // out
  export(format = 'html', selection = false) {
    const n = this.e.r_export(this.h, { text: 0, html: 1, markdown: 2 }[format], selection ? 1 : 0);
    if (!n) return '';
    const p = this.alloc(n);
    this.e.r_take(this.h, p, n);
    const s = utf8.decode(new Uint8Array(this.e.memory.buffer, p, n));
    this.e.blood_free(p, n);
    return format === 'html' ? s.replace(/<a href="([^"]*)"/g, (m, u) => (unsafe(u) ? '<a' : m)) : s;
  }

  // the document's own map: small values that sync and travel in time with the text
  put(key, value) {
    this.withBytes(enc8.encode(key), (k, kn) =>
      this.withBytes(enc8.encode(JSON.stringify(value)), (v, vn) => this.e.r_put(this.h, k, kn, v, vn)),
    );
  }
  map(prefix = '') {
    const m = new Map();
    const a = this.list('map');
    for (let i = 0; i < a.length; i += 2) {
      const k = this.string(a[i]);
      if (k.startsWith(prefix))
        try {
          m.set(k, JSON.parse(this.string(a[i + 1])));
        } catch {}
    }
    return m;
  }

  // log
  /** Ops from log index `from` on, as bytes. `mine` keeps only this copy's own. */
  since(from = 0, mine = false) {
    return this.take(this.e.r_encode(this.h, from, mine ? 1 : 0));
  }
  /** What this copy has, as [author, count, ...]. Send it to another copy to ask for the rest. */
  have() {
    return this.all(() => this.e.r_vv(this.h, this.pOut, this.nOut));
  }
  /** Everything a call writes, however long: a list that fills its room may have been cut short. */
  all(f) {
    for (;;) {
      const n = f();
      if (n < this.nOut - 2) return Array.from(this.out.subarray(0, n));
      this.room(this.nOut * 4);
    }
  }
  room(n) {
    this.e.blood_free(this.pOut, this.nOut * 4);
    this.nOut = n;
    this.pOut = this.alloc(n * 4);
    this.views();
  }
  missing(have) {
    return this.withU32(have, (p, n) => this.take(this.e.r_encode_vv(this.h, p, n)));
  }
  /** 0 applied, 1 malformed, 2 needs a sync first. Edits before the one that failed stay applied. */
  apply(bytes) {
    return this.withBytes(bytes, (p, n) => this.e.r_apply(this.h, p, n));
  }
  /** Shows the document as it was after its first `v` edits. `null` is now. */
  goto(v) {
    this.e.r_goto(this.h, v ?? NONE);
  }
  restore(v) {
    this.e.r_restore(this.h, v);
  }
  /** Suggests from here on: what you do is shown to everyone and waits for `review`. `suggest(false)`
   *  goes back to writing. The suggesting author is `this.side`. */
  suggest(on = true) {
    if (!on) this.e.r_suggest(this.h, 0);
    else {
      this.side ??= 1 + Math.floor(Math.random() * 0xfffffff0);
      if (this.e.r_suggest(this.h, this.side)) this.put('s:' + this.side, this.author);
    }
    this.suggesting = on;
  }
  /** Who author number `i` of `describe` is: the name that `u:` in the map gives, without `ai:`. */
  signer(i) {
    const gid = this.have()[i * 2];
    const m = this.map('');
    return String(m.get('u:' + gid) ?? m.get('u:' + m.get('s:' + gid)) ?? '').replace(/^(ai|as):/, '');
  }
  /** The suggestion or change at a place: its range, its author's number, and what it does. */
  changeAt(id, off) {
    const d = this.describe(id, true);
    const l = [];
    let at = 0;
    let p = 0;
    for (let i = 0; i < d.spans.length; i += 6) {
      const [n, , , who, state] = d.spans.subarray(i, i + 5);
      l.push({ from: p, to: state === 2 ? p : p + n, who, state, text: d.text.slice(at, (at += n)) });
      if (state !== 2) p += n;
    }
    let a = l.findIndex((x) => x.state && x.from <= off && off <= x.to);
    if (a < 0) return null;
    let z = a;
    while (l[a - 1]?.state && l[a - 1].who === l[a].who) a--;
    while (l[z + 1]?.state && l[z + 1].who === l[z].who) z++;
    const some = l.slice(a, z + 1);
    const say = (k) =>
      some
        .filter((x) => x.state === k)
        .map((x) => x.text)
        .join('');
    return { id, from: l[a].from, to: l[z].to, who: l[a].who, added: say(1), removed: say(2), restyled: say(3) };
  }
  /** Accepts or refuses every suggestion. */
  settle(keep) {
    const s = this.state();
    this.selectAll();
    this.review(keep);
    this.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
  }
  /** Makes what an earlier author of yours did undoable here. */
  adopt(author) {
    this.e.r_adopt(this.h, author);
  }
  /** Lets this copy change locked blocks. */
  unlocked(on = true) {
    this.e.r_open(this.h, on ? 1 : 0);
  }
  compare(v) {
    this.e.r_base(this.h, v ?? NONE);
  }
  review(keep) {
    this.e.r_review(this.h, keep ? 1 : 0);
  }
  list(name) {
    return this.all(() => this.e['r_' + name](this.h, this.pOut, this.nOut));
  }
  log(from = 0) {
    const all = [];
    for (;;) {
      const n = this.e.r_log(this.h, from, this.pOut, this.nOut);
      if (!n) return all;
      const o = this.out;
      for (let i = 0; i < n * 4; i += 4)
        all.push({ kind: o[i], author: o[i + 1], time: o[i + 2] * 100 + EPOCH, size: o[i + 3] });
      from += n;
    }
  }
  /** A second copy that can be edited on its own and merged back. */
  fork(author) {
    const d = new Doc(this.module, author);
    d.apply(this.since(0));
    return d;
  }
  /** Brings in everything `other` has that this copy lacks. */
  merge(other) {
    return this.apply(other.missing(this.have()));
  }
}

// ── fragments: HTML and Tiptap JSON in and out ──────────────────────────────────────────────

export class Frag {
  constructor(doc) {
    this.doc = doc;
    this.parts = [];
    this.n = 0;
    this.attrs = [];
    this.marks = [];
  }
  block(type, indent = 0, flag = 0, data = '', align = 0) {
    this.parts.push(RS);
    this.n++;
    this.attrs.push(
      (T[type] | (Math.min(indent, 8) << 8) | (flag << 16) | (align << 24)) >>> 0,
      data ? this.doc.intern(data) : 0,
    );
  }
  put(s, marks) {
    if (!s) return;
    const a = this.n;
    this.parts.push(s);
    this.n += s.length;
    if (marks)
      for (const k in marks)
        if (marks[k]) this.marks.push(a, this.n, M[k], k === 'link' ? this.doc.intern(marks[k]) : marks[k]);
  }
  atom(kind, value) {
    const a = this.n;
    this.parts.push(OBJ);
    this.n++;
    this.marks.push(a, this.n, M.link, this.doc.intern(`atom:${kind}|${value}`));
  }
  done() {
    return { text: this.parts.join(''), attrs: this.attrs, marks: this.marks };
  }
}

/** An address with a scheme that a page should not follow. Browsers skip control characters in one. */
const unsafe = (u) => /^(?!https?:|mailto:|tel:)[a-z][a-z0-9+.-]*:/i.test(u.replace(/[\x00-\x20]+/g, ''));
/** An address that came with the text: as it is, or nothing when it is not safe. */
const kept = (u) => (unsafe(u) ? '' : u.trim());
/** An address that someone typed, where `example.com` means a site. */
const safeUrl = (u) =>
  /^(#|\/|\?)/.test(u.trim()) || /^[a-z][a-z0-9+.-]*:/i.test(u.trim()) ? kept(u) : 'https://' + u.trim();
const clean = (s) => s.replace(/[\x00-\x08\x1e\x1f\u200b\ufeff\ufffc]/g, '');
const ALIGN = ['', 'center', 'right', 'justify'];

function fromHTML(doc, html) {
  const f = new Frag(doc);
  const root = new DOMParser().parseFromString(html, 'text/html').body;
  const blocky =
    /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|HR|TABLE|TR|SECTION|ARTICLE|FIGURE|IMG|HEADER|FOOTER|MAIN|DL|DT|DD)$/;
  let open = false;
  let space = true;
  let deepNow = 0;
  const start = (type, i, flag, data, al) => {
    f.block(type, (type === 'toggle' ? 0 : deepNow) + (i ?? 0), flag, data, al);
    open = true;
    space = true;
  };
  const styled = (el, m) => {
    const t = el.tagName;
    const s = el.style;
    const w = s.fontWeight;
    m = { ...m };
    if (t === 'B' && w === 'normal') return m;
    if (/^(B|STRONG)$/.test(t) || w === 'bold' || +w >= 600) m.bold = 1;
    if (/^(I|EM|CITE)$/.test(t) || s.fontStyle === 'italic') m.italic = 1;
    const deco = s.textDecorationLine || s.textDecoration || '';
    if (t === 'U' || t === 'INS' || deco.includes('underline')) m.underline = 1;
    if (/^(S|DEL|STRIKE)$/.test(t) || deco.includes('line-through')) m.strike = 1;
    if (/^(CODE|KBD|SAMP|TT)$/.test(t)) m.code = 1;
    if (t === 'MARK') m.highlight = +el.dataset.color || 1;
    if (t === 'SUP') m.script = 1;
    if (t === 'SUB') m.script = 2;
    if (el.dataset.ink) m.color = +el.dataset.ink;
    if (el.dataset.size) m.size = +el.dataset.size;
    if (el.dataset.font) m.font = +el.dataset.font;
    else if (t !== 'CODE' && s.fontFamily && el.tagName === 'SPAN') m.font = nearFont(s.fontFamily);
    if (t === 'A' && el.getAttribute('href')) m.link = kept(el.getAttribute('href'));
    return m;
  };
  const inline = (node, m, ctx) => {
    for (const c of node.childNodes) walk(c, m, ctx);
  };
  const walk = (c, m, ctx) => {
    deepNow = ctx.deep ?? 0;
    if (c.nodeType === 3) {
      let s = clean(c.data).replace(/[ \t\r\n\f]+/g, ' ');
      if (space) s = s.replace(/^ /, '');
      if (!s) return;
      if (!open) start(ctx.type ?? 'paragraph', ctx.indent ?? 0);
      space = s.endsWith(' ');
      f.put(s, m);
      return;
    }
    if (c.nodeType !== 1) return;
    const t = c.tagName;
    if (/^(STYLE|SCRIPT|META|LINK|TITLE|HEAD|TEMPLATE|NOSCRIPT|BUTTON|SVG|XML|O:P)$/i.test(t)) return;
    if (t === 'BR') {
      if (open) f.put('\n', m);
      space = true;
      return;
    }
    if (t === 'IMG') {
      const src = c.getAttribute('src') || '';
      if (/^(https?:|data:image\/)/.test(src)) start('image', 0, 0, src);
      open = false;
      return;
    }
    if (c.dataset.embed) {
      start('embed', 0, 0, c.dataset.embed);
      open = false;
      return;
    }
    if (c.dataset.atom?.startsWith('atom:')) {
      if (!open) start(ctx.type ?? 'paragraph', ctx.indent ?? 0);
      const [kind, value] = c.dataset.atom.slice(5).split(/\|(.*)/s);
      f.atom(kind, value);
      space = false;
      return;
    }
    if (t === 'DETAILS') {
      const deep = ctx.deep ?? 0;
      const sum = c.querySelector(':scope > summary');
      start('toggle', deep, c.open ? 0 : 1);
      if (sum) inline(sum, m, ctx);
      open = false;
      for (const k of c.childNodes) if (k !== sum) walk(k, {}, { deep: deep + 1 });
      open = false;
      return;
    }
    if (!blocky.test(t)) return inline(c, styled(c, m), ctx);
    const css = c.getAttribute('style') ?? '';
    const word = t === 'P' && /mso-list:\s*l\d+\s+level(\d)/.exec(css);
    if (word) {
      // Word copies a list as paragraphs, each with its bullet or number written out.
      const mark = [...c.querySelectorAll('span')].find((x) =>
        /mso-list:\s*ignore/i.test(x.getAttribute('style') ?? ''),
      );
      const [, sign] = /^\s*(\w+)[.)]/.exec(mark?.textContent ?? '') ?? [];
      const how =
        !sign || /^\d+$/.test(sign)
          ? ''
          : /^[ivx]+$/.test(sign)
            ? 'i'
            : /^[IVX]+$/.test(sign)
              ? 'I'
              : /[a-z]/.test(sign)
                ? 'a'
                : 'A';
      mark?.remove();
      open = false;
      start(sign ? 'number' : 'bullet', +word[1] - 1, 0, how);
      inline(c, styled(c, m), ctx);
      open = false;
      space = true;
      return;
    }
    open = false;
    const al = Math.max(0, ALIGN.indexOf(c.style.textAlign));
    if (/^H[1-6]$/.test(t)) {
      start('heading' + Math.min(+t[1], 3), 0, 0, '', al);
      inline(c, {}, ctx);
    } else if (t === 'UL' || t === 'OL') {
      inline(c, m, {
        ...ctx,
        depth: (ctx.depth ?? -1) + 1,
        list: t === 'OL' ? 'number' : c.dataset.type === 'taskList' ? 'todo' : 'bullet',
        count: t === 'OL' ? countOf(c.getAttribute('type')) : '',
      });
    } else if (t === 'LI') {
      const box = c.querySelector(
        ':scope > input[type=checkbox], :scope > label > input[type=checkbox], :scope > p > input[type=checkbox]',
      );
      const todo = box || c.dataset.checked !== undefined;
      start(
        todo ? 'todo' : (ctx.list ?? 'bullet'),
        ctx.depth ?? 0,
        todo && (box?.checked || c.dataset.checked === 'true') ? 1 : 0,
        todo ? '' : ctx.count,
      );
      for (const k of c.childNodes) {
        // The first paragraph of an item is the item itself.
        if (k.nodeType === 1 && /^(P|DIV|LABEL)$/.test(k.tagName)) inline(k, styled(k, m), ctx);
        else walk(k, m, ctx);
      }
    } else if (t === 'BLOCKQUOTE') {
      inline(c, m, { ...ctx, type: 'quote' });
    } else if (t === 'PRE') {
      const lang = (c.querySelector('code')?.className.match(/language-([\w+-]+)/) || [])[1] || '';
      start('code', 0, 0, lang);
      f.put(clean(c.textContent).replace(/\r\n?/g, '\n').replace(/\n$/, ''));
    } else if (t === 'HR') {
      start('rule');
    } else if (t === 'TR') {
      htmlRow(f, c, m, {
        inline,
        walk,
        deep: ctx.deep ?? 0,
        set: (o, sp) => {
          open = o;
          space = sp;
        },
      });
    } else {
      // An empty paragraph is a blank line that someone left. One that holds a line break is markup.
      if (/^(P|DT|DD)$/.test(t) && (c.textContent.trim() || (!c.textContent.includes('\n') && !c.querySelector('img'))))
        start(c.dataset.callout !== undefined ? 'callout' : (ctx.type ?? 'paragraph'), 0, 0, '', al);
      inline(c, styled(c, m), ctx);
    }
    open = false;
    space = true;
  };
  inline(root, {}, {});
  return f.done();
}

/** One table row. Merged cells keep an empty cell in every place they cover, so columns line up. */
function htmlRow(f, tr, m, { inline, walk, set, deep }) {
  const table = tr.closest('table');
  const cov = (table.cov ??= []);
  const spans = [];
  let col = 0;
  f.block('row', deep);
  const at = f.attrs.length - 1;
  const put = (cell) => {
    if (col) f.put(US);
    if (cell) cellLines(cell);
    col++;
  };
  const cellLines = (cell) => {
    let lines = 0;
    const line = (mark) => {
      if (lines++) f.put('\n');
      if (mark) f.put(LINE[mark]);
      set(true, true);
    };
    let fresh = true;
    const go = (node, list) => {
      for (const k of node.childNodes) {
        const t = k.nodeType === 1 ? k.tagName : '';
        if (t === 'UL' || t === 'OL') {
          go(k, t === 'OL' ? 'number' : 'bullet');
          fresh = true;
        } else if (t === 'LI') {
          const c = k.dataset.checked;
          line(c !== undefined ? (c === 'true' ? 'done' : 'todo') : (list ?? 'bullet'));
          for (const x of k.childNodes)
            if (x.nodeType === 1 && /^(UL|OL)$/.test(x.tagName)) go(x, x.tagName === 'OL' ? 'number' : 'bullet');
            else if (x.nodeType === 1 && /^(P|DIV|LABEL)$/.test(x.tagName)) inline(x, m, {});
            else walk(x, m, {});
          fresh = true;
        } else if (/^(P|DIV|H[1-6]|BLOCKQUOTE)$/.test(t)) {
          line(t[0] === 'H' ? 'heading3' : t === 'BLOCKQUOTE' ? 'quote' : '');
          inline(k, m, {});
          fresh = true;
        } else {
          if (k.nodeType === 3 && !k.data.trim() && fresh) continue;
          if (fresh) line('');
          fresh = false;
          walk(k, m, {});
        }
      }
    };
    go(cell);
  };
  for (const cell of tr.children) {
    while (cov[col] > 0) {
      cov[col]--;
      put(null);
    }
    const w = Math.min(+cell.getAttribute('colspan') || 1, 60);
    const h = Math.min(+cell.getAttribute('rowspan') || 1, 60);
    const c0 = col;
    if (w > 1 || h > 1) spans.push([c0, w, h]);
    put(cell);
    for (let i = 1; i < w; i++) put(null);
    if (h > 1) for (let i = 0; i < w; i++) cov[c0 + i] = h - 1;
  }
  while (cov[col] > 0) {
    cov[col]--;
    put(null);
  }
  const wide = [...tr.children].flatMap((x) => (x.getAttribute('colwidth') ?? '').split(',').map(Number));
  if (wide.length === col && wide.every((x) => x > 0)) table.wide = wide;
  const n = f.attrs.lastTable !== table && ![...tr.children].some((x) => x.tagName === 'TH');
  f.attrs.lastTable = table;
  const data = formatRow({
    w: table.wide?.length === col ? table.wide : null,
    m: new Map(spans.map(([c, w, h]) => [c, [w, h]])),
    n,
  });
  if (data) f.attrs[at] = f.doc.intern(data);
}
/** A row's data: `w` column widths, `m` merged cells, `n` no header look. */
const parseRow = (s) => {
  const r = { w: null, m: new Map(), n: false };
  for (const p of (s || '').split(';')) {
    const v = p.slice(2).split(',').map(Number);
    if (p.startsWith('w=') && v.every((x) => x > 0)) r.w = v;
    if (p.startsWith('m=') && v.length === 3 && v[0] >= 0 && v[0] < 1000 && v[1] > 0 && v[2] > 0)
      r.m.set(v[0], [Math.min(v[1], 60), Math.min(v[2], 60)]);
    if (p === 'n=1') r.n = true;
  }
  return r;
};
const formatRow = (r) =>
  [
    r.w ? 'w=' + r.w.map((x) => +x.toFixed(3)).join(',') : '',
    ...[...(r.m ?? [])].filter(([, [w, h]]) => w > 1 || h > 1).map(([c, [w, h]]) => `m=${c},${w},${h}`),
    r.n ? 'n=1' : '',
  ]
    .filter(Boolean)
    .join(';');

/** The style of a numbered list, when it is not plain 1, 2, 3. */
const countOf = (t) => (t && t !== '1' && Object.hasOwn(COUNTS, t) ? t : '');

/** Reads the JSON that Tiptap and ProseMirror save. */
function fromJSON(doc, json) {
  const f = new Frag(doc);
  const names = {
    bold: 'bold',
    italic: 'italic',
    underline: 'underline',
    strike: 'strike',
    code: 'code',
    highlight: 'highlight',
  };
  const text = (nodes) => {
    for (const n of nodes ?? []) {
      if (n.type === 'hardBreak') f.put('\n');
      else if (n.type === 'mention')
        f.atom('mention', (n.attrs?.label ?? n.attrs?.id ?? '') + '|' + (n.attrs?.id ?? ''));
      else if (n.type === 'inlineMath') f.atom('math', n.attrs?.latex ?? '');
      else if (n.type === 'atom') f.atom(String(n.attrs?.kind ?? '').replace(/\|/g, ''), String(n.attrs?.value ?? ''));
      else if (n.type === 'emoji') f.put(n.attrs?.emoji ?? `:${n.attrs?.name ?? ''}:`);
      else if (n.type === 'text') {
        const m = {};
        for (const k of n.marks ?? []) {
          if (k.type === 'link') m.link = kept(String(k.attrs?.href ?? ''));
          else if (k.type === 'superscript') m.script = 1;
          else if (k.type === 'subscript') m.script = 2;
          else if (k.type === 'textStyle') {
            m.color = nearInk(k.attrs?.color);
            m.size = nearSize(k.attrs?.fontSize);
            m.font = nearFont(k.attrs?.fontFamily);
          } else if (names[k.type]) m[names[k.type]] = 1;
        }
        f.put(clean(n.text), m);
      }
    }
  };
  const al = (n) => Math.max(0, ALIGN.indexOf(n.attrs?.textAlign ?? ''));
  const walk = (n, ctx) => {
    const kids = n.content ?? [];
    switch (n.type) {
      case 'paragraph':
        f.block(ctx.type ?? 'paragraph', ctx.deep ?? 0, 0, '', al(n));
        return text(kids);
      case 'heading':
        f.block('heading' + Math.min(n.attrs?.level ?? 1, 3), ctx.deep ?? 0, 0, '', al(n));
        return text(kids);
      case 'codeBlock':
        f.block('code', ctx.deep ?? 0, 0, n.attrs?.language ?? '');
        return text(kids);
      case 'embed':
        return f.block('embed', ctx.deep ?? 0, 0, JSON.stringify(n.attrs ?? {}));
      case 'blockMath':
        return f.block('embed', ctx.deep ?? 0, 0, JSON.stringify({ kind: 'math', tex: n.attrs?.latex ?? '' }));
      case 'details': {
        const sum = kids.find((k) => k.type === 'detailsSummary');
        f.block('toggle', ctx.deep ?? 0, n.attrs?.open ? 0 : 1);
        text(sum?.content);
        const inside = kids.filter((k) => k !== sum).flatMap((k) => k.content ?? []);
        // Tiptap needs a paragraph in there even when nothing is.
        if (inside.length === 1 && inside[0].type === 'paragraph' && !inside[0].content) return;
        return inside.forEach((x) => walk(x, { deep: (ctx.deep ?? 0) + 1 }));
      }
      case 'horizontalRule':
        return f.block('rule', ctx.deep ?? 0);
      case 'image':
        return f.block('image', ctx.deep ?? 0, 0, n.attrs?.src ?? '');
      case 'blockquote':
        return kids.forEach((k) => walk(k, { ...ctx, type: 'quote' }));
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return kids.forEach((k) =>
          walk(k, {
            ...ctx,
            depth: (ctx.depth ?? -1) + 1,
            list: { bulletList: 'bullet', orderedList: 'number', taskList: 'todo' }[n.type],
            count: n.type === 'orderedList' ? countOf(n.attrs?.type) : '',
          }),
        );
      case 'listItem':
      case 'taskItem':
        return kids.forEach((k, i) => {
          if (i === 0 && k.type === 'paragraph') {
            f.block(ctx.list ?? 'bullet', (ctx.deep ?? 0) + (ctx.depth ?? 0), n.attrs?.checked ? 1 : 0, ctx.count);
            text(k.content);
          } else walk(k, ctx);
        });
      case 'table':
        ctx = { ...ctx, cov: [] };
        return kids.forEach((k, i) => walk(k, { ...ctx, first: !i }));
      case 'tableRow': {
        const cov = ctx.cov ?? [];
        const m = new Map();
        let w = null;
        let col = 0;
        f.block('row', ctx.deep ?? 0);
        const at = f.attrs.length - 1;
        const put = (c) => {
          if (col++) f.put(US);
          let k = 0;
          const line = (mark) => {
            if (k++) f.put('\n');
            if (mark) f.put(LINE[mark]);
          };
          const go = (x, list) => {
            if (/List$/.test(x.type))
              return (x.content ?? []).forEach((y) =>
                go(y, { bulletList: 'bullet', orderedList: 'number', taskList: 'todo' }[x.type]),
              );
            if (/Item$/.test(x.type))
              return (x.content ?? []).forEach((y, i) => {
                if (i === 0) {
                  line(list === 'todo' && x.attrs?.checked ? 'done' : list);
                  text(y.content);
                } else go(y);
              });
            line(x.type === 'heading' ? 'heading3' : '');
            text(x.content);
          };
          (c?.content ?? []).forEach((x) => go(x));
        };
        for (const c of kids) {
          while (cov[col] > 0) {
            cov[col]--;
            put(null);
          }
          const cs = Math.min(c.attrs?.colspan ?? 1, 60);
          const rs = Math.min(c.attrs?.rowspan ?? 1, 60);
          const c0 = col;
          if (cs > 1 || rs > 1) m.set(c0, [cs, rs]);
          if (c.attrs?.colwidth)
            c.attrs.colwidth.forEach((x, i) => {
              (w ??= [])[c0 + i] = x || 100;
            });
          put(c);
          for (let i = 1; i < cs; i++) put(null);
          if (rs > 1) for (let i = 0; i < cs; i++) cov[c0 + i] = rs - 1;
        }
        while (cov[col] > 0) {
          cov[col]--;
          put(null);
        }
        if (w) for (let i = 0; i < col; i++) w[i] ??= 100;
        const data = formatRow({ m, w, n: ctx.first && !!kids.length && !kids.some((c) => c.type === 'tableHeader') });
        if (data) f.attrs[at] = doc.intern(data);
        return;
      }
      default:
        return kids.forEach((k) => walk(k, ctx));
    }
  };
  walk(json, {});
  return f.done();
}

export const INKS = ['', '#c8170d', '#1d49c9', '#0b7a53', '#8a35b5', '#a35a00', '#6d6563'];
export const SIZES = ['', '0.85em', '1.3em', '1.7em'];
/** Fonts for a stretch of text, as [name, CSS]. */
export const FONTS = [
  ['Default', ''],
  ['Sans', 'ui-sans-serif, system-ui, sans-serif'],
  ['Georgia', 'Georgia, serif'],
  ['Times', "'Times New Roman', Times, serif"],
  ['Arial', 'Arial, Helvetica, sans-serif'],
  ['Verdana', 'Verdana, sans-serif'],
  ['Courier', "'Courier New', Courier, monospace"],
  ['Comic', "'Comic Sans MS', cursive"],
];
const nearFont = (css) => {
  const first = (x) => x.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
  const f = first(css ?? '');
  if (!f) return 0;
  const i = FONTS.findIndex(([n, c], k) => k && (n.toLowerCase() === f || first(c) === f));
  return i > 0
    ? i
    : /mono|courier|consolas|menlo/.test(f)
      ? 6
      : /georgia|garamond|cambria|book/.test(f)
        ? 2
        : /times/.test(f)
          ? 3
          : 0;
};
/** How a numbered list counts. */
export const COUNTS = {
  1: (n) => String(n),
  '01': (n) => String(n).padStart(2, '0'),
  a: (n) => letters(n),
  A: (n) => letters(n).toUpperCase(),
  i: (n) => roman(n),
  I: (n) => roman(n).toUpperCase(),
  word: (n) => WORDS[n] ?? String(n),
  symbol: (n) => '*†‡§'[(n - 1) % 4].repeat(Math.ceil(n / 4)),
};
const WORDS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  );
const letters = (n) => (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(97 + ((n - 1) % 26));
const roman = (n) => {
  if (n > 3999) return String(n);
  let s = '';
  const all = [
    1000,
    'm',
    900,
    'cm',
    500,
    'd',
    400,
    'cd',
    100,
    'c',
    90,
    'xc',
    50,
    'l',
    40,
    'xl',
    10,
    'x',
    9,
    'ix',
    5,
    'v',
    4,
    'iv',
    1,
    'i',
  ];
  for (let i = 0; i < all.length; i += 2) for (; n >= all[i]; n -= all[i]) s += all[i + 1];
  return s;
};
const nearInk = (c) => {
  const x =
    /^#?([0-9a-f]{6})$/i.exec(c ?? '')?.[1] ??
    /rgb\((\d+), ?(\d+), ?(\d+)\)/
      .exec(c ?? '')
      ?.slice(1)
      .map((n) => (+n).toString(16).padStart(2, '0'))
      .join('');
  if (!x) return 0;
  const v = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = v(x);
  let best = 0;
  let d0 = 1e9;
  INKS.forEach((k, i) => {
    const b = v((k || '#17120f').slice(1));
    const d = a.reduce((t, y, j) => t + (y - b[j]) ** 2, 0);
    if (d < d0) {
      d0 = d;
      best = i;
    }
  });
  return best;
};
const nearSize = (z) => {
  const n = parseFloat(z ?? '');
  if (!n) return 0;
  const e = /em$/.test(z) ? n : n / 16;
  return e < 0.93 ? 1 : e > 1.5 ? 3 : e > 1.15 ? 2 : 0;
};

/** Someone else's caret, with only the fields it may have: `p` comes from another computer. */
const guest = (was, p) => ({
  el: was?.el,
  pin: 'pin' in p ? p.pin : was?.pin,
  name: String(p.name ?? was?.name ?? '').slice(0, 60),
  color: p.color ?? was?.color,
});
const colour = (c) =>
  typeof c === 'string' && (CSS.supports('color', c) || /^var\(--[\w-]+\)$/.test(c)) ? c : 'currentColor';

/** The object in a block's data, whatever someone put there. */
const object = (s) => {
  try {
    return Object(JSON.parse(s));
  } catch {
    return {};
  }
};

/** Writes the JSON that Tiptap and ProseMirror read. */
/** `changes` keeps deleted words that wait for a review, and marks them and the new ones. */
function toJSON(doc, { changes = false } = {}) {
  const root = [];
  let out = root;
  const lists = [];
  const listName = { 4: 'bulletList', 5: 'orderedList', 6: 'taskList' };
  let quote = null;
  let table = null;
  const toggles = [];
  const spans = (d) => {
    const r = [];
    let at = 0;
    for (let i = 0; i < d.spans.length; i += 6) {
      const s = d.text.slice(at, (at += d.spans[i]));
      const state = d.spans[i + 4];
      if (state === 2 && !changes) continue;
      const b = d.spans[i + 1];
      const look = d.spans[i + 5];
      const link = b & 32 ? doc.string(d.spans[i + 2]) : '';
      if (link.startsWith('atom:')) {
        const [kind, v] = link.slice(5).split(/\|(.*)/s);
        for (const c of s)
          if (c === OBJ)
            r.push(
              kind === 'math'
                ? { type: 'inlineMath', attrs: { latex: v } }
                : kind !== 'mention'
                  ? { type: 'atom', attrs: { kind, value: v ?? '' } }
                  : { type: 'mention', attrs: { id: v.split('|')[1] || v, label: v.split('|')[0] } },
            );
        continue;
      }
      const marks = [];
      if (changes && (state === 1 || state === 2))
        marks.push({ type: state === 1 ? 'insertion' : 'deletion', attrs: { author: doc.signer(d.spans[i + 3]) } });
      if (link && !unsafe(link)) marks.push({ type: 'link', attrs: { href: link } });
      if (b & 1792)
        marks.push({
          type: 'textStyle',
          attrs: {
            ...(b & 256 ? { color: INKS[lookAt(look, 8)] } : {}),
            ...(b & 512 ? { fontSize: SIZES[lookAt(look, 9)] } : {}),
            ...(b & 1024 ? { fontFamily: FONTS[lookAt(look, 10)]?.[1] } : {}),
          },
        });
      if (b & 1) marks.push({ type: 'bold' });
      if (b & 2) marks.push({ type: 'italic' });
      if (b & 4) marks.push({ type: 'underline' });
      if (b & 8) marks.push({ type: 'strike' });
      if (b & 16) marks.push({ type: 'code' });
      if (b & 64) marks.push({ type: 'highlight' });
      if (b & 128) marks.push({ type: lookAt(look, 7) === 1 ? 'superscript' : 'subscript' });
      (d.type === T.code || d.type === T.row ? [s] : s.split(/(\n)/)).forEach((p) => {
        if (p === '\n' && d.type !== T.row && d.type !== T.code) r.push({ type: 'hardBreak' });
        else if (p) r.push(marks.length ? { type: 'text', marks, text: p } : { type: 'text', text: p });
      });
    }
    return r;
  };
  const para = (c, d) => ({
    type: 'paragraph',
    ...(d?.align ? { attrs: { textAlign: ALIGN[d.align] } } : {}),
    ...(c.length ? { content: c } : {}),
  });
  /** Splits one cell's content into the blocks it stands for. */
  const cellBlocks = (nodes) => {
    const lines = [[]];
    for (const n of nodes) {
      if (n.type !== 'text') {
        lines[lines.length - 1].push(n);
        continue;
      }
      n.text.split('\n').forEach((t, i) => {
        if (i) lines.push([]);
        if (t) lines[lines.length - 1].push({ ...n, text: t });
      });
    }
    const res = [];
    for (const l of lines) {
      const k = l[0]?.type === 'text' && l[0].text.charCodeAt(0) < 9 ? LINES[l[0].text.charCodeAt(0)] : '';
      if (k) {
        l[0] = { ...l[0], text: l[0].text.slice(1) };
        if (!l[0].text) l.shift();
      }
      const type = { bullet: 'bulletList', number: 'orderedList', todo: 'taskList', done: 'taskList' }[k];
      if (!type) {
        res.push(k === 'heading3' ? { type: 'heading', attrs: { level: 3 }, content: l } : para(l));
        continue;
      }
      if (res[res.length - 1]?.type !== type) res.push({ type, content: [] });
      res[res.length - 1].content.push(
        type === 'taskList'
          ? { type: 'taskItem', attrs: { checked: k === 'done' }, content: [para(l)] }
          : { type: 'listItem', content: [para(l)] },
      );
    }
    return res;
  };
  for (let id = 0; id !== null; id = doc.next(id)) {
    const d = doc.describe(id, changes);
    const c = spans(d);
    while (toggles.length && d.indent <= toggles[toggles.length - 1].indent) {
      out = toggles.pop().out;
      quote = table = null;
      lists.length = 0;
    }
    const indent = d.indent - (toggles.length ? toggles[toggles.length - 1].indent + 1 : 0);
    if (d.type !== T.quote) quote = null;
    if (d.type !== T.row) table = null;
    if (!listName[d.type]) lists.length = 0;
    if (listName[d.type]) {
      while (lists.length > indent + 1) lists.pop();
      if (lists.length === indent + 1 && lists[indent].type !== listName[d.type]) lists.pop();
      while (lists.length < indent + 1) {
        const l = { type: listName[d.type], content: [] };
        if (d.type === T.number && d.data) l.attrs = { type: doc.string(d.data) };
        const p = lists[lists.length - 1];
        if (p) {
          if (!p.content.length)
            p.content.push(
              p.type === 'taskList'
                ? { type: 'taskItem', attrs: { checked: false }, content: [para([])] }
                : { type: 'listItem', content: [para([])] },
            );
          p.content[p.content.length - 1].content.push(l);
        } else out.push(l);
        lists.push(l);
      }
      lists[indent].content.push(
        d.type === T.todo
          ? { type: 'taskItem', attrs: { checked: d.flag === 1 }, content: [para(c)] }
          : { type: 'listItem', content: [para(c)] },
      );
    } else if (d.type >= 1 && d.type <= 3)
      out.push({
        type: 'heading',
        attrs: { ...(d.align ? { textAlign: ALIGN[d.align] } : {}), level: d.type },
        content: c,
      });
    else if (d.type === T.quote) {
      if (!quote) out.push((quote = { type: 'blockquote', content: [] }));
      quote.content.push(para(c));
    } else if (d.type === T.code)
      out.push({ type: 'codeBlock', attrs: { language: doc.string(d.data) || null }, content: c });
    else if (d.type === T.rule) out.push({ type: 'horizontalRule' });
    else if (d.type === T.image) out.push({ type: 'image', attrs: { src: doc.string(d.data) } });
    else if (d.type === T.toggle) {
      const body = [];
      out.push({
        type: 'details',
        attrs: { open: !(d.flag & 1) },
        content: [
          { type: 'detailsSummary', content: c },
          { type: 'detailsContent', content: body },
        ],
      });
      toggles.push({ indent: d.indent, out });
      out = body;
    } else if (d.type === T.embed) {
      const x = object(doc.string(d.data));
      out.push(x.kind === 'math' ? { type: 'blockMath', attrs: { latex: x.tex ?? '' } } : { type: 'embed', attrs: x });
    } else if (d.type === T.row) {
      const r = parseRow(doc.string(d.data));
      const kind = table || r.n ? 'tableCell' : 'tableHeader';
      if (!table) out.push((table = { type: 'table', content: [], cov: [] }));
      const cells = [[]];
      for (const x of c) {
        if (x.type !== 'text') {
          cells[cells.length - 1].push(x);
          continue;
        }
        x.text.split(US).forEach((p, i) => {
          if (i) cells.push([]);
          if (p) cells[cells.length - 1].push({ ...x, text: p });
        });
      }
      const row = [];
      let skip = 0;
      cells.forEach((x, i) => {
        if (skip) return void skip--;
        if (table.cov[i] > 0) return void table.cov[i]--;
        const [w, h] = r.m.get(i) ?? [1, 1];
        const attrs = {
          ...(w > 1 || h > 1 ? { colspan: w, rowspan: h } : {}),
          ...(r.w ? { colwidth: r.w.slice(i, i + w).map((v) => Math.round(v)) } : {}),
        };
        row.push({ type: kind, ...(Object.keys(attrs).length ? { attrs } : {}), content: cellBlocks(x) });
        skip = w - 1;
        if (h > 1) for (let k = 0; k < w; k++) table.cov[i + k] = h - 1;
      });
      table.content.push({ type: 'tableRow', content: row });
    } else out.push(para(c, d));
  }
  const tidy = (n) => {
    delete n.cov;
    if (n.type === 'detailsContent' && !n.content.length) n.content.push({ type: 'paragraph' });
    n.content?.forEach(tidy);
    return n;
  };
  return tidy({ type: 'doc', content: root });
}

// ── editor ──────────────────────────────────────────────────────────────────────────────────

const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform);
const OVER = 700;
const lit = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function' ? CSS.highlights : null;
export const painted = (name) => {
  if (!lit) return null;
  if (!lit.has(name)) lit.set(name, new Highlight());
  return lit.get(name);
};

/** An editor without a page, for servers, workers and tests. It has the part of an Editor that is not
 *  about the screen, so everything that takes an editor, such as `sync` and the AI functions, takes
 *  one of these too. */
export class Desk {
  constructor({ engine, doc, content, author } = {}) {
    this.doc = doc ?? new Doc(engine, author);
    this.listeners = {};
    this.peers = new Map();
    this.past = null;
    this.sent = 0;
    if (content !== undefined) {
      this.setContent(content);
      this.doc.e.r_forget(this.doc.h);
    }
    this.sent = this.state.versions;
  }
  get state() {
    return (this.st ??= this.doc.state());
  }
  on(name, f) {
    (this.listeners[name] ??= new Set()).add(f);
    return () => this.listeners[name].delete(f);
  }
  emit(name, x) {
    this.listeners[name]?.forEach((f) => f(x, this));
  }
  run(f) {
    if (this.gone) return;
    this.doc.tick();
    f(this.doc);
    this.changed();
  }
  changed() {
    this.st = null;
    const n = this.state.versions;
    if (n > this.sent) {
      const from = this.sent;
      this.sent = n;
      this.emit('ops', this.doc.since(from, true));
    }
    if (this.soon) return;
    this.soon = true;
    queueMicrotask(() => {
      this.soon = false;
      if (this.gone) return;
      this.emit('change', this);
      this.emit('select', this);
    });
  }
  receive(bytes) {
    if (this.gone) return 1;
    const code = this.doc.apply(bytes);
    this.st = null;
    this.sent = this.state.versions;
    this.changed();
    return code;
  }
  /** Takes in edits made here under another author, by a model or on a branch, and passes them on to
   *  everyone connected. `receive` is for edits that came from them. */
  merge(bytes) {
    const code = this.receive(bytes);
    if (code === 0) this.emit('ops', bytes);
    return code;
  }
  peer(key, p) {
    if (p) this.peers.set(key, guest(this.peers.get(key), p));
    else this.peers.delete(key);
  }
  setContent(c) {
    const d = this.doc;
    const put = c && read(d, c);
    d.tick();
    d.group(() => {
      d.selectAll();
      d.removeBlocks();
      if (put) put();
    });
    d.select(0, 0);
    this.changed();
  }
  getHTML() {
    return this.doc.export('html');
  }
  getMarkdown() {
    return this.doc.export('markdown');
  }
  getText() {
    return this.doc.export('text');
  }
  getJSON(o) {
    return toJSON(this.doc, o);
  }
  destroy() {
    this.gone = true;
    this.doc.e.r_free(this.doc.h);
  }
}
/** Reads Markdown, HTML or Tiptap JSON, and returns what puts it where the caret is. A mistake in it
 *  shows here, before anything has changed. HTML needs a browser, for its parser. */
const read = (d, c) => {
  if (typeof c === 'object') {
    const f = fromJSON(d, c);
    return () => d.drop(f);
  }
  if (/^\s*<(?!!--embed |details\b[^>]*>\s*<summary>[^\n]*<\/summary>\s*\n)[a-z!]/i.test(c)) {
    const f = fromHTML(d, c);
    return () => d.drop(f);
  }
  return () => d.markdown(c);
};

/** Turns `Mod-Shift-x` style names into what a key event says. */
const keyName = (e) =>
  ((e.ctrlKey && !mac) || (e.metaKey && mac) ? 'Mod-' : e.ctrlKey ? 'Ctrl-' : '') +
  (e.altKey ? 'Alt-' : '') +
  (e.shiftKey ? 'Shift-' : '') +
  (e.key.length === 1 ? e.key.toLowerCase() : e.key);

export class Editor {
  /**
   * @param {object} o
   * @param {HTMLElement} o.element where the page goes; it becomes the scroller
   * @param {WebAssembly.Module} [o.engine] from `loadEngine()`
   * @param {Doc} [o.doc] an existing document to show
   * @param {string|object} [o.content] Markdown, HTML, or Tiptap JSON
   * @param {object[]} [o.extensions] `{ keys, rules, commands, embeds, atoms, onChange }`
   */
  constructor({ element, engine, doc, content, author, editable = true, placeholder = '', extensions = [] }) {
    this.doc = doc ?? new Doc(engine, author);
    this.editable = editable;
    this.placeholder = placeholder;
    this.scroller = element;
    element.classList.add('blooddocs');
    const root = (this.root = document.createElement('div'));
    root.className = 'rb-page';
    root.contentEditable = editable ? 'true' : 'false';
    root.spellcheck = false;
    root.setAttribute('role', 'textbox');
    root.setAttribute('aria-multiline', 'true');
    root.setAttribute('aria-label', 'Document');
    element.append(root);
    this.overlay = document.createElement('div');
    this.overlay.className = 'rb-over';
    element.append(this.overlay);
    this.views = new Map();
    this.gaps = [];
    this.listeners = {};
    this.keys = new Map();
    this.rules = [];
    this.embeds = {};
    this.atoms = {};
    this.commands = {};
    this.peers = new Map();
    this.sent = 0;
    this.kept = 0;
    this.latency = 0;
    this.showAuthors = false;
    this.color = () => null;
    this.ac = new AbortController();
    this.ro = new ResizeObserver((es) => this.resized(es));
    // Every extension is known before the first one starts, because starting one can already draw.
    const all = [base, ...extensions];
    for (const x of all) this.know(x);
    for (const x of all) x.setup?.(this);
    this.listen();
    this.fit();
    if (content !== undefined) {
      this.setContent(content);
      this.forget();
    }
    this.draw();
    this.keep();
  }

  use(x) {
    this.know(x);
    // Blocks that were waiting for this extension are drawn again.
    if (x.embeds || x.atoms) for (const v of this.views.values()) v.ver = v.shape = -1;
    x.setup?.(this);
    if (x.embeds || x.atoms) this.draw();
    return this;
  }
  know(x) {
    for (const k in x.keys ?? {}) this.keys.set(k, x.keys[k]);
    this.rules.unshift(...(x.rules ?? []));
    Object.assign(this.commands, x.commands);
    Object.assign(this.embeds, x.embeds);
    Object.assign(this.atoms, x.atoms);
    if (x.onChange) this.on('change', x.onChange);
    if (x.onSelect) this.on('select', x.onSelect);
  }
  on(name, f) {
    (this.listeners[name] ??= new Set()).add(f);
    return () => this.listeners[name].delete(f);
  }
  emit(name, x) {
    this.listeners[name]?.forEach((f) => f(x, this));
  }
  destroy() {
    if (this.gone) return;
    clearTimeout(this.keeping);
    if (this.past != null) {
      this.past = null;
      this.doc.goto(this.doc.state().versions);
    }
    this.save();
    this.gone = true;
    this.emit('destroy', this);
    this.ac.abort();
    this.ro.disconnect();
    for (const v of this.views.values()) this.unpaint(v);
    this.root.remove();
    this.overlay.remove();
    this.ground?.remove();
    this.doc.e.r_free(this.doc.h);
  }

  // ── content

  /** Replaces everything. Takes Markdown, HTML, or Tiptap JSON. */
  setContent(c) {
    const put = c && read(this.doc, c);
    this.doc.tick();
    this.doc.group(() => {
      this.doc.selectAll();
      this.doc.removeBlocks();
      if (put) put();
    });
    this.doc.select(0, 0);
    this.scroller.scrollTop = 0;
    this.changed();
  }
  put(c) {
    read(this.doc, c)();
  }
  /** Makes the text as it is now the start of the undo history. */
  forget() {
    this.doc.e.r_forget(this.doc.h);
    this.st = null;
  }
  getHTML() {
    return this.doc.export('html');
  }
  getMarkdown() {
    return this.doc.export('markdown');
  }
  getText() {
    return this.doc.export('text');
  }
  getJSON(o) {
    return toJSON(this.doc, o);
  }

  // ── running commands

  /** Runs `f` on the document, then draws, moves the caret and tells listeners. */
  run(f, { reveal = true, focus = true } = {}) {
    if (this.gone || (this.past !== undefined && this.past !== null)) return;
    const t = performance.now();
    this.doc.tick();
    this.snap();
    try {
      f(this.doc);
      this.unfold();
      this.changed(focus, reveal);
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) return this.recover(e);
      throw e;
    }
    this.latency = performance.now() - t;
    this.emit('timed', this.latency);
  }
  /** Opens the closed toggles around the caret, so that nobody types where they cannot see. */
  unfold() {
    const { doc } = this;
    const id = doc.state().focus;
    let i = doc.info(id);
    if (!i.folded) return;
    const s = doc.state();
    let deep = i.indent;
    for (let p = doc.prev(id); p !== null && deep > 0; p = doc.prev(p)) {
      i = doc.info(p);
      if (i.indent >= deep) continue;
      deep = i.indent;
      if (i.type === T.toggle && i.flag & 1) {
        doc.select(p, 0);
        doc.setAttr(2, 0);
      }
    }
    doc.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
  }
  /** Gives each letter from block `id` on a color and draws it, quickly enough to do on every frame. One
   *  call is one edit: it can be undone, it has a place in the versions, and it syncs. See `Doc.paint`. */
  paint(id, palette, cells, o) {
    if (this.gone || this.past != null) return 0;
    this.doc.tick();
    const n = this.doc.paint(id, palette, cells, o);
    this.st = null;
    this.draw();
    if (this.listeners.ops) {
      const v = this.state.versions;
      if (v > this.sent) this.emit('ops', this.doc.since(this.sent, true));
      this.sent = v;
    }
    this.resting ??= setTimeout(() => {
      this.resting = null;
      if (this.gone) return;
      this.emit('change', this);
      this.keep();
    }, 300);
    return n;
  }
  /** In a table cell, a caret never stands before the mark that makes its line a list item. */
  snap() {
    const s = this.state;
    if (s.type !== T.row || !s.empty) return;
    const t = this.views.get(s.focus)?.text;
    const o = s.focusOffset;
    if (!t || !(t.charCodeAt(o) < 9) || (o && t[o - 1] !== '\n' && t[o - 1] !== US)) return;
    this.doc.select(s.focus, o + 1);
    this.st = null;
  }
  changed(focus = false, reveal = false) {
    this.st = null;
    this.draw();
    if (focus) this.showCaret(reveal);
    const n = this.state.versions;
    // Small edits are set aside at once, large ones when things are quiet.
    const chars = this.state.chars;
    if (n > this.kept && n - this.kept < 64 && Math.abs(chars - (this.size0 ?? 0)) < 20000) {
      (this.journal ??= []).push(this.doc.since(this.kept));
      this.kept = n;
    }
    this.size0 = chars;
    this.pin = this.doc.pin();
    if (this.listeners.ops) {
      if (n > this.sent) {
        const from = this.sent;
        this.sent = n;
        this.emit('ops', this.doc.since(from, true));
      }
    }
    if (!this.soon) {
      this.soon = true;
      requestAnimationFrame(() => {
        this.soon = false;
        if (this.gone) return;
        this.emit('change', this);
        this.emit('select', this);
        this.keep();
      });
    }
  }
  get state() {
    return (this.st ??= this.doc.state());
  }
  exec(name, ...a) {
    return this.commands[name](this, ...a);
  }

  /** Brings in ops from another copy. */
  receive(bytes) {
    if (this.gone) return 1;
    // An input method is writing in the page: its block must not change under it.
    if (this.composing) return ((this.late ??= []).push(bytes), 0);
    const code = this.doc.apply(bytes);
    if (this.past != null) this.doc.goto(this.past);
    this.st = null;
    this.sent = this.state.versions;
    this.changed(this.focused, false);
    return code;
  }
  /** Brings in what waited for an input method to finish. */
  caughtUp() {
    const late = this.late ?? [];
    this.late = null;
    for (const b of late) this.receive(b);
  }
  /** Takes in edits made here under another author, by a model or on a branch, and passes them on to
   *  everyone connected. `receive` is for edits that came from them. */
  merge(bytes) {
    const code = this.receive(bytes);
    if (code === 0) this.emit('ops', bytes);
    return code;
  }

  /** Saves soon, and every so often while someone keeps typing. */
  keep() {
    this.keeping ??= setTimeout(() => {
      this.keeping = null;
      this.save();
    }, 400);
  }
  /** Sets new edits aside, so that a crash of the engine costs nothing, and tells who stores them. */
  save() {
    if (this.gone || this.past != null) return;
    const n = this.doc.state().versions;
    if (n > this.kept) (this.journal ??= []).push(this.doc.since(this.kept));
    if (n > (this.saved ?? 0)) this.emit('save', this.journal);
    this.kept = this.saved = n;
  }
  recover(e) {
    const d = new Doc(this.doc.module, 1 + Math.floor(Math.random() * 0xfffffff0));
    for (const b of this.journal ?? []) d.apply(b);
    this.doc = d;
    this.kept = this.sent = d.state().versions;
    this.fit(true);
    for (const v of this.views.values()) this.unpaint(v);
    this.views.clear();
    this.shown = [];
    const a = this.pin && d.findPin(this.pin[0], this.pin[1]);
    const b = this.pin && d.findPin(this.pin[2], this.pin[3]);
    if (a && b) d.select(a.id, a.offset, b.id, b.offset);
    this.changed(this.focused, true);
    this.emit('recovered', e);
  }

  // ── versions

  /** Shows version `v` read-only; `null` goes back to now. */
  goto(v) {
    const n = this.doc.state().versions;
    this.past = v === null || v >= n ? null : v;
    this.doc.goto(v ?? n);
    this.root.contentEditable = this.editable && this.past === null ? 'true' : 'false';
    this.st = null;
    this.draw();
    this.emit('past', this.past);
  }
  restore(v) {
    this.past = null;
    this.root.contentEditable = this.editable ? 'true' : 'false';
    this.run((d) => d.restore(v), { focus: false });
    this.emit('past', null);
  }

  // ── drawing

  /** Tells the engine how wide the page is and roughly how tall each kind of block will be. */
  fit(force) {
    // Letters may have moved, with another font for example, and painted colors have to follow.
    if (force) this.fonts = (this.fonts ?? 0) + 1;
    const cs = getComputedStyle(this.root);
    const w = this.root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if ((!force && Math.abs(w - (this.width ?? 0)) < 1) || w <= 0) return;
    this.width = w;
    const fs = parseFloat(cs.fontSize);
    const m = TYPES.map((t) => {
      const k = { heading1: 2, heading2: 1.71, heading3: 1.2, code: 0.86 }[t] ?? 1;
      const lh = { heading1: 1.15, heading2: 1.16, heading3: 1.3, code: 1.7 }[t] ?? 1.6;
      const pad =
        {
          paragraph: 12,
          heading1: 28,
          heading2: 46,
          heading3: 28,
          bullet: 6,
          number: 6,
          todo: 6,
          quote: 8,
          code: 82,
          rule: 12,
          row: 21,
          image: 340,
          callout: 36,
          embed: 260,
        }[t] ?? 12;
      const cw = t === 'code' ? 0.6 : 0.475;
      return [
        fs * k * cw,
        fs * k * lh,
        pad,
        { bullet: 28, number: 28, todo: 28, quote: 22, code: 36, callout: 36, toggle: 28 }[t] ?? 0,
      ];
    });
    this.doc.metrics(w, m.flat());
    // That put guesses back everywhere. The browser only reports sizes that change, so ask it again
    // for every block on the page.
    for (const v of this.views.values()) {
      v.measured = false;
      if (!v.el?.isConnected) continue;
      this.ro.unobserve(v.el);
      this.ro.observe(v.el);
    }
  }

  gap(i) {
    let g = this.gaps[i];
    if (!g) {
      g = this.gaps[i] = document.createElement('div');
      g.className = 'rb-gap';
      g.contentEditable = 'false';
      g.setAttribute('aria-hidden', 'true');
      g.h = 0;
    }
    return g;
  }

  draw() {
    if (this.gone) return;
    const { doc, scroller, root, views } = this;
    const top = root.offsetTop + (this.padTop ??= parseFloat(getComputedStyle(root).paddingTop));
    const vh = scroller.clientHeight || 800;
    const st = scroller.scrollTop;
    // Whatever is at the top of the screen should stay there.
    let hold = null;
    for (const v of this.shown ?? [])
      if (v.y + v.h > st - top) {
        hold = v;
        break;
      }
    const dy = hold ? hold.y - st : 0;

    const over = this.over ?? OVER;
    const w = doc.window(st - top - over, st - top + vh + over);
    const list = [];
    for (let i = 0, k = 2; i < w[1]; i++, k += 6)
      list.push({ id: w[k], row: w[k + 4], ver: w[k + 1], shape: w[k + 2], num: w[k + 3], pv: w[k + 5] });
    // Both ends of the selection stay on the page however far away they are, so the browser's own
    // selection spans everything in between.
    const s = this.state;
    const ends = s.anchor === s.focus ? [s.anchor] : [s.anchor, s.focus];
    // So does the top of a merged cell that reaches into view.
    const cov = list.length && (list[0].shape & 255) === T.row ? this.covered(list[0].id) : [];
    for (const c of cov) if (c && !ends.includes(c.id)) ends.push(c.id);
    for (const id of ends) {
      if (list.some((x) => x.id === id) || doc.info(id).folded) continue;
      const row = doc.row(id);
      const y = doc.top(id);
      const p = doc.window(y + 0.01, y + 0.02);
      const j = p[2] === id ? 2 : 8;
      if (p[j] === id) list.push({ id, row, ver: p[j + 1], shape: p[j + 2], num: p[j + 3], pv: p[j + 5] });
    }
    if (list.length > w[1]) list.sort((a, b) => a.row - b.row);

    this.spans(list, cov);
    const want = [];
    const shown = [];
    let g = 0;
    let edge = 0;
    let last = null;
    for (const x of list) {
      let v = views.get(x.id);
      if (!v) {
        v = { id: x.id, ver: -1, el: null, y: 0, h: 0, text: '', leaves: [], cells: null };
        views.set(x.id, v);
      }
      if (v.ver !== x.ver || v.shape !== x.shape || v.num !== x.num || v.cov !== x.cov || v.who !== this.showAuthors)
        this.render(v, x);
      if (v.pv !== x.pv || v.pver !== x.ver) {
        v.pv = x.pv;
        v.pver = x.ver;
        v.tint = x.pv || this.tinted ? doc.painted(x.id) : null;
        if (v.tint) this.tinted = true;
      }
      if (last === null || x.row !== last.row + 1) {
        const y = doc.top(x.id);
        want.push(this.size(this.gap(g++), y - edge));
        edge = y;
      }
      v.y = edge;
      v.row = x.row;
      const nx = doc.next(x.id);
      edge = nx === null ? doc.height() : doc.top(nx);
      v.h = edge - v.y;
      want.push(v.el);
      shown.push(v);
      last = x;
    }
    want.push(this.size(this.gap(g++), doc.height() - edge));
    const keep = new Set(want);
    for (let n = root.firstChild; n;) {
      const nx = n.nextSibling;
      if (!keep.has(n)) n.remove();
      n = nx;
    }
    let cur = root.firstChild;
    for (const n of want)
      if (n === cur) cur = cur.nextSibling;
      else root.insertBefore(n, cur);
    for (const [id, v] of views)
      if (!keep.has(v.el)) {
        this.ro.unobserve(v.el);
        this.unpaint(v);
        views.delete(id);
      }
    this.shown = shown;
    this.emit('blocks', shown);
    if (this.tinted) this.wash();
    this.opening(shown);
    this.stretch(shown);
    if (hold && views.has(hold.id)) {
      const d = views.get(hold.id).y - dy - st;
      if (Math.abs(d) > 0.5) scroller.scrollTop = st + d;
    }
    if (this.lost) {
      this.lost = false;
      if (this.focused && !this.composing && !this.dragging) this.showCaret();
    }
    this.hint();
    this.paintHits();
    this.drawPeers();
    this.emit('draw', this);
  }
  /** Marks the title of the document and up to two paragraphs under it, so that a page can set them
   *  apart. They keep the mark while the title is off the screen, and with it their height. */
  opening(shown) {
    const { doc } = this;
    let n = -1;
    if (shown[0]?.row < 3) {
      n = 0;
      if (doc.info(doc.at(0)).type === T.heading1)
        for (let id = doc.next(doc.at(0)); n < 2 && id !== null && doc.info(id).type === T.paragraph; id = doc.next(id))
          n++;
    }
    for (const v of shown)
      if (v.row <= n || v.opens) {
        v.opens = v.row <= n;
        const c = v.el.classList;
        c.toggle('rb-top', v.row === 0);
        c.toggle('rb-lead', v.row > 0 && v.opens);
        c.toggle('rb-lead-end', v.row > 0 && v.row === n);
      }
  }
  size(g, h) {
    if (g.h !== h) {
      g.h = h;
      g.style.height = Math.max(0, h) + 'px';
    }
    return g;
  }
  /** What merged cells above row `id` cover in it: for each column, the origin and the rows left. */
  covered(id) {
    const up = [];
    let p = this.doc.prev(id);
    for (let i = 0; p !== null && i < 60; i++, p = this.doc.prev(p)) {
      const n = this.doc.info(p);
      if (n.type !== T.row) break;
      up.push([p, n.data]);
    }
    let cov = [];
    for (const [q, data] of up.reverse()) cov = this.under(cov, q, data);
    return cov;
  }
  /** Carries the cover from one row to the next. */
  under(cov, id, data) {
    const out = cov.map((c) => (c && c.left > 1 ? { ...c, left: c.left - 1 } : null));
    if (data)
      for (const [c, [w, h]] of parseRow(this.doc.string(data)).m)
        if (h > 1) for (let i = 0; i < w; i++) out[c + i] = { id, left: h - 1 };
    return out;
  }
  /** Gives every row in the list the cover it is drawn with. */
  spans(list, cov) {
    let last = null;
    for (const x of list) {
      if ((x.shape & 255) !== T.row) {
        last = null;
        x.cov = '';
        continue;
      }
      if (!last || last.row + 1 !== x.row)
        cov = x === list[0] ? cov : ((x.shape >>> 8) & 255) === T.row ? this.covered(x.id) : [];
      x.cov = cov.some(Boolean) ? cov.map((c) => (c ? 1 : 0)).join('') : '';
      cov = this.under(cov, x.id, this.doc.info(x.id).data);
      last = x;
    }
  }
  /** Sizes cells merged across rows, and makes the last row taller when their text needs it. */
  stretch(shown) {
    for (const v of shown) {
      if (!v.tall) continue;
      for (const c of v.tall) {
        let end = v.id;
        for (let i = 1; i < c.rows; i++) {
          const n = this.doc.next(end);
          if (n === null || this.doc.info(n).type !== T.row) break;
          end = n;
        }
        const z = this.views.get(end);
        if (!z?.el?.isConnected || end === v.id) {
          const nx = this.doc.next(end);
          c.el.style.height = (nx === null ? this.doc.height() : this.doc.top(nx)) - v.y + 'px';
          continue;
        }
        const had = z.extra ?? 0;
        if (c.pad === undefined) {
          const cs = getComputedStyle(c.el);
          c.pad = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce(
            (n, k) => n + parseFloat(cs[k]),
            0,
          );
        }
        const h = z.el.getBoundingClientRect().bottom - had - c.el.getBoundingClientRect().top;
        const extra = Math.max(0, c.el.firstChild.getBoundingClientRect().height + c.pad - h);
        c.el.style.height = h + extra + 'px';
        if (Math.abs(extra - had) > 0.5) {
          z.extra = extra;
          z.el.style.paddingBottom = extra ? extra + 'px' : '';
        }
      }
    }
  }
  /** The browser measured some blocks: correct the engine's guess, still before anything is painted. */
  resized(es) {
    let hit = false;
    for (const e of es) {
      const v = e.target.view;
      if (!v || !this.views.has(v.id) || !e.target.isConnected) continue;
      const h = (e.borderBoxSize?.[0]?.blockSize ?? e.target.offsetHeight) + (v.lead ?? 0);
      if (Math.abs(h - v.h) > 0.1 || !v.measured) {
        v.measured = true;
        this.doc.measured(v.id, h);
        hit = hit || Math.abs(h - v.h) > 0.1;
      }
    }
    if (!hit) return;
    this.sizing = true;
    this.draw();
    this.sizing = false;
  }
  /** Blocks that appear while sizes are being handled are watched from the next frame, because a
   *  browser reports an error when it is asked for more sizes in the middle of that. */
  watch(el) {
    if (!this.sizing) return this.ro.observe(el);
    (this.unseen ??= []).push(el);
    if (this.unseen.length === 1)
      requestAnimationFrame(() => {
        const l = this.unseen;
        this.unseen = null;
        for (const x of l) if (x.isConnected && !this.gone) this.ro.observe(x);
      });
  }

  render(v, x) {
    const d = this.doc.describe(v.id, this.showAuthors);
    const same =
      v.el &&
      v.shape === x.shape &&
      v.num === x.num &&
      v.cov === x.cov &&
      v.flag === d.flag &&
      v.data === d.data &&
      v.align === d.align &&
      v.who === this.showAuthors &&
      v.fresh === d.fresh &&
      v.locked === d.locked;
    v.ver = x.ver;
    if (v.frozen) return; // an input method is typing here; the page already shows the text
    if (same && d.type !== T.row && this.patch(v, d)) return;
    // The nodes that hold the caret are about to be replaced, and the browser drops it at the start.
    if (v.el && (v.id === this.state.focus || v.id === this.state.anchor)) this.lost = true;
    const type = d.type;
    if (!v.el || v.type !== type) {
      const el = document.createElement(
        { 1: 'h1', 2: 'h2', 3: 'h3', 7: 'blockquote', 8: 'pre', 11: 'figure', 13: 'figure', 14: 'div' }[type] ??
          (type === 0 ? 'p' : 'div'),
      );
      el.view = v;
      if (v.el) {
        this.ro.unobserve(v.el);
        v.el.replaceWith(el);
      }
      v.el = el;
      v.measured = false;
      this.watch(el);
    }
    const el = v.el;
    const pt = (x.shape >>> 8) & 255;
    const nt = (x.shape >>> 16) & 255;
    Object.assign(v, {
      shape: x.shape,
      num: x.num,
      cov: x.cov,
      align: d.align,
      tall: null,
      flag: d.flag,
      data: d.data,
      who: this.showAuthors,
      type,
      fresh: d.fresh,
      locked: d.locked,
    });
    el.className =
      `rb rb-${TYPES[type] ?? 'embed'}` +
      (pt !== type ? ' rb-first' : '') +
      (nt !== type ? ' rb-last' : '') +
      (d.flag & 1 ? ' rb-on' : '') +
      (d.fresh & 1 ? ' rb-new' : '') +
      (d.fresh & 2 ? ' rb-recast' : '') +
      (d.locked ? ' rb-locked' : '');
    if (d.locked) el.setAttribute('aria-readonly', 'true');
    else el.removeAttribute('aria-readonly');
    el.style.textAlign = ALIGN[d.align] ?? '';
    if (d.indent) el.style.setProperty('--in', d.indent);
    else el.style.removeProperty('--in');
    if (type === T.number) el.dataset.n = (COUNTS[d.data ? this.doc.string(d.data) : 1] ?? COUNTS[1])(v.num);
    else if (type === T.bullet) el.dataset.n = '';
    let body = el;
    el.textContent = '';
    if (type === T.todo) {
      const b = document.createElement('button');
      b.className = 'rb-check';
      b.type = 'button';
      b.contentEditable = 'false';
      b.tabIndex = -1;
      b.setAttribute('role', 'checkbox');
      b.setAttribute('aria-checked', d.flag ? 'true' : 'false');
      b.setAttribute('aria-label', 'Done');
      body = document.createElement('span');
      body.className = 'rb-in';
      el.append(b, body);
    } else if (type === T.toggle) {
      const b = document.createElement('button');
      b.className = 'rb-twist';
      b.type = 'button';
      b.contentEditable = 'false';
      b.tabIndex = -1;
      b.setAttribute('aria-expanded', d.flag & 1 ? 'false' : 'true');
      b.setAttribute('aria-label', 'Show or hide what is inside');
      body = document.createElement('span');
      body.className = 'rb-in';
      el.append(b, body);
    } else if (type === T.code) {
      const l = document.createElement('span');
      l.className = 'rb-lang';
      l.contentEditable = 'false';
      l.textContent = (v.lang = this.doc.string(d.data)) || 'text';
      const b = document.createElement('button');
      b.className = 'rb-copy';
      b.type = 'button';
      b.contentEditable = 'false';
      b.tabIndex = -1;
      b.textContent = 'Copy';
      body = document.createElement('code');
      el.append(l, b, body);
    }
    v.body = body;
    if (solid(type)) {
      el.contentEditable = 'false';
      v.leaves = [];
      v.text = '';
      v.cells = null;
      if (type === T.rule) el.append(document.createElement('hr'));
      else if (type === T.image) {
        const i = new Image();
        i.alt = '';
        i.draggable = false;
        i.src = this.doc.string(d.data);
        el.append(i);
      } else this.embed(v, this.doc.string(d.data));
      return;
    }
    this.fill(v, d);
  }
  embed(v, data) {
    const x = object(data);
    const make = Object.hasOwn(this.embeds, x.kind) && this.embeds[x.kind];
    v.el.append(
      make
        ? make(x, (next) => this.on1(v.id, (d) => d.setAttr(3, d.intern(JSON.stringify({ ...x, ...next })))), this)
        : document.createTextNode(x.kind ?? 'Unknown block'),
    );
  }

  /** Same pieces, new words: change only the text nodes that differ. */
  patch(v, d) {
    const n = d.spans.length;
    if (v.atoms || !v.spans || v.spans.length !== n || !d.text || !v.text !== !d.text) return false;
    for (let i = 0; i < n; i += 6) for (let j = 1; j < 6; j++) if (v.spans[i + j] !== d.spans[i + j]) return false;
    if (d.text.endsWith('\n') !== v.text.endsWith('\n')) return false;
    let at = 0;
    let o = 0;
    let vis = '';
    for (let i = 0, k = 0; i < n; i += 6, k++) {
      const s = d.text.slice(at, (at += d.spans[i]));
      const l = v.leaves[k];
      if (l.n.data !== s) l.n.data = s;
      l.o = l.n.o = o;
      if (d.spans[i + 4] !== 2) {
        l.len = s.length;
        o += s.length;
        vis += s;
      }
    }
    v.spans = d.spans;
    v.text = vis;
    if (v.type === T.code) this.paintCode(v);
    return true;
  }

  fill(v, d) {
    const { spans, text } = d;
    const row = d.type === T.row;
    v.leaves = [];
    v.cells = v.boxes = null;
    v.atoms = false;
    v.spans = row ? null : spans;
    let host = v.body;
    let vis = '';
    let o = 0;
    let at = 0;
    let box = null;
    let count = 0;
    const line = () => {
      host = document.createElement('div');
      host.className = 'rb-ln';
      v.cells[v.cells.length - 1].in.append(host);
      box = { el: host, o, len: 0, pre: 0, cell: v.cells.length - 1 };
      v.boxes.push(box);
    };
    const shut = () => {
      if (!box) return;
      box.len = o - box.o;
      if (!box.el.lastChild || box.el.lastChild.nodeName === 'BUTTON') box.el.append(document.createElement('br'));
    };
    const cell = () => {
      const el = document.createElement('div');
      const inner = document.createElement('div');
      el.className = 'rb-cell';
      el.append(inner);
      v.cells.push({ el, in: inner, o, len: 0 });
      v.body.append(el);
      count = 0;
      line();
    };
    /** The first character of a line in a cell can make the line a list item. */
    const mark = (c) => {
      const k = LINES[c.charCodeAt(0)];
      if (box.pre || box.o !== o || !k) return;
      box.pre = 1;
      box.o = o + 1;
      box.el.classList.add('rb-l' + k);
      if (k === 'number') box.el.dataset.n = ++count;
      if (k === 'todo' || k === 'done') {
        const b = document.createElement('button');
        b.className = 'rb-check';
        b.type = 'button';
        b.contentEditable = 'false';
        b.tabIndex = -1;
        b.setAttribute('role', 'checkbox');
        b.setAttribute('aria-checked', String(k === 'done'));
        b.setAttribute('aria-label', 'Done');
        b.at = o;
        box.el.prepend(b);
      }
    };
    if (row) {
      v.cells = [];
      v.boxes = [];
      cell();
    }
    for (let i = 0; i < spans.length; i += 6) {
      const s = text.slice(at, (at += spans[i]));
      const [bits, link, who, state, look] = spans.subarray(i + 1, i + 6);
      const gone = state === 2;
      const obj = bits & 32 && s.includes(OBJ) ? this.doc.string(link) : '';
      const parts = row ? s.split(/([\x01-\x08\n\x1f])/) : obj.startsWith('atom:') ? [...s] : [s];
      for (const p of parts) {
        if (!p) continue;
        if (row && p.length === 1 && (p < '\x09' || p === '\n' || p === US)) {
          if (gone) continue;
          if (p === US || p === '\n') {
            shut();
            if (p === US) v.cells[v.cells.length - 1].len = o - v.cells[v.cells.length - 1].o;
            o++;
            if (p === US) cell();
            else line();
          } else {
            mark(p);
            o++;
          }
          vis += p;
          continue;
        }
        if (p === OBJ && obj.startsWith('atom:')) {
          const a = this.atom(obj);
          v.atoms = true;
          v.leaves.push({ n: a, atom: true, o, len: gone ? 0 : 1, gone });
          host.append(this.wrap(a, bits & ~32, 0, who, state, look));
          if (!gone) {
            o++;
            vis += p;
          }
          continue;
        }
        const n = document.createTextNode(p);
        n.o = o;
        v.leaves.push({ n, o, len: gone ? 0 : p.length, gone });
        host.append(this.wrap(n, bits, link, who, state, look));
        if (!gone) {
          o += p.length;
          vis += p;
        }
      }
    }
    v.text = vis;
    if (row) {
      shut();
      const c = v.cells[v.cells.length - 1];
      c.len = o - c.o;
      this.lay(v, parseRow(this.doc.string(d.data)));
    } else if (!vis || vis.endsWith('\n')) v.body.append(document.createElement('br'));
    // Browsers will not put a caret after an object that ends a line.
    else if (v.leaves[v.leaves.length - 1]?.atom) v.body.append(document.createTextNode('\u200b'));
    if (d.type === T.code) this.paintCode(v);
  }
  /** Places a row's cells: widths, merged cells, and the ones a cell above covers. */
  lay(v, r) {
    const n = v.cells.length;
    v.el.style.gridTemplateColumns = r.w
      ? v.cells.map((_, i) => `minmax(0,${r.w[i] ?? 100}fr)`).join(' ')
      : `repeat(${n}, minmax(0, 1fr))`;
    v.el.classList.toggle('rb-plain', r.n);
    const hide = new Set([...(v.cov ?? '')].flatMap((c, i) => (c === '1' ? [i] : [])));
    const tall = [];
    v.cells.forEach((c, i) => {
      let [w, h] = hide.has(i) ? [1, 1] : (r.m.get(i) ?? [1, 1]);
      w = Math.min(w, n - i);
      for (let k = 1; k < w; k++) hide.add(i + k);
      c.el.style.gridColumn = `${i + 1} / span ${w}`;
      c.el.style.gridRow = 1;
      c.off = hide.has(i);
      c.el.hidden = c.off;
      c.w = w;
      c.h = h;
      if (h > 1) {
        // Out of the flow, so that it can reach over the rows below without stretching its own.
        c.el.classList.add('rb-tall');
        c.el.style.cssText += 'position:absolute;top:0;left:0;right:0;z-index:1;box-sizing:border-box';
        tall.push({ el: c.el, rows: h });
      }
    });
    v.tall = tall.length ? tall : null;
    v.el.classList.toggle('rb-has-tall', !!tall.length);
    v.el.style.position = 'relative';
    v.el.style.zIndex = tall.length ? 1 : '';
  }
  /** Draws an object inside a line. Extensions add kinds with `atoms`. */
  atom(s) {
    const [kind, value] = s.slice(5).split(/\|(.*)/s);
    const e = document.createElement('span');
    e.className = 'rb-atom rb-atom-' + kind.replace(/\W/g, '');
    e.contentEditable = 'false';
    const f = Object.hasOwn(this.atoms, kind) && this.atoms[kind];
    if (f) f(e, value ?? '', this);
    else e.textContent = '@' + (value ?? '').split('|')[0];
    return e;
  }
  wrap(n, bits, link, who, state, look) {
    let x = n;
    const w = (tag, f) => {
      const e = document.createElement(tag);
      f?.(e);
      e.append(x);
      x = e;
    };
    if (bits & 16) w('code');
    if (bits & 128) w(lookAt(look, 7) === 1 ? 'sup' : 'sub');
    if (bits & 8) w('s');
    if (bits & 4) w('u');
    if (bits & 2) w('em');
    if (bits & 1) w('strong');
    if (bits & 1792)
      w('span', (e) => {
        if (bits & 256) e.className = 'rb-ink' + lookAt(look, 8);
        if (bits & 512) e.style.fontSize = SIZES[lookAt(look, 9)] ?? '';
        if (bits & 1024) e.style.fontFamily = FONTS[lookAt(look, 10)]?.[1] ?? '';
      });
    if (bits & 64) w('mark', (e) => (e.dataset.color = lookAt(look, 6)));
    if (bits & 32)
      w('a', (e) => {
        const to = kept(this.doc.string(link));
        if (to) e.href = to;
        e.rel = 'noopener noreferrer';
        e.target = '_blank';
      });
    if (this.showAuthors) {
      const c = this.color(this.authorAt(who));
      if (c)
        w('span', (e) => {
          e.className = 'rb-by';
          e.style.setProperty('--by', c);
        });
    }
    if (state === 1) w('ins');
    if (state === 2) w('del', (e) => (e.contentEditable = 'false'));
    if (state === 3) w('span', (e) => (e.className = 'rb-restyled'));
    return x;
  }
  authorAt(i) {
    if (!this.gids || this.gids.length <= i * 2) this.gids = this.doc.have();
    return this.gids[i * 2];
  }

  // ── colours that need no extra elements

  /** Where the letters of a block are, line by line: `{ y, h, from, x }`, with the left edge of each
   *  letter and the right edge of the last one in `x`. */
  measure(v) {
    const box = v.body.getBoundingClientRect();
    const lines = [];
    const r = document.createRange();
    let line = null;
    for (const l of v.leaves) {
      if (!l.len || l.atom) continue;
      const n = l.n;
      for (let i = 0; i < l.len; i++) {
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const q = r.getClientRects();
        const c = q[q.length - 1];
        if (!c) continue;
        if (!line || c.top > line.top + line.h * 0.6) {
          line = { top: c.top, y: c.top - box.top, h: c.height, from: l.o + i, x: [] };
          lines.push(line);
        }
        // Letters that share a shape have the same place, and a gap between two words belongs to the first.
        line.x[l.o + i - line.from] = c.left - box.left;
        line.x[l.o + i - line.from + 1] = c.right - box.left;
      }
    }
    return lines;
  }
  /** Draws painted colors on a canvas behind the page. The letters are never touched, so a new picture
   *  costs no layout and no new text, however many letters it has. */
  wash() {
    const list = this.shown.filter((v) => v.tint);
    let c = this.ground;
    if (!list.length) {
      c?.remove();
      this.ground = null;
      return;
    }
    if (!c) {
      c = this.ground = document.createElement('canvas');
      c.className = 'rb-under';
      c.setAttribute('aria-hidden', 'true');
      this.scroller.prepend(c);
    }
    // Reads come first, so that the browser does one layout for all of them.
    const home = this.scroller.getBoundingClientRect();
    const zero = home.top - this.scroller.scrollTop;
    let y0 = Infinity;
    let y1 = 0;
    for (const v of list) {
      const { el, body } = v;
      const a = el.getBoundingClientRect();
      v.up = a.top - zero;
      v.tallness = a.height;
      const at = `${this.width} ${v.tallness.toFixed(1)} ${this.fonts ?? 0} ${v.text}`;
      if (v.at !== at) {
        v.at = at;
        v.lines = this.measure(v);
        const b = body.getBoundingClientRect();
        v.in = [b.left - home.left, b.top - a.top];
      }
      y0 = Math.min(y0, v.up);
      y1 = Math.max(y1, v.up + v.tallness);
    }
    y0 = Math.floor(y0);
    const w = this.scroller.clientWidth;
    const h = Math.ceil(Math.min(y1 - y0, 6000));
    const k = Math.min(devicePixelRatio || 1, 2);
    if (c.w !== w || c.h !== h || c.k !== k || c.y !== y0) {
      Object.assign(c, { w, h, k, y: y0, width: Math.round(w * k), height: Math.round(h * k) });
      c.style.cssText = `top:${y0}px;width:${w}px;height:${h}px`;
      c.g = c.getContext('2d');
    }
    const g = c.g;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    let last = 0;
    for (const v of list) {
      const t = v.tint;
      const left = v.in[0];
      const top = v.up - y0 + v.in[1];
      const floor = v.up - y0 + v.tallness;
      let i = 0;
      let end = t[0];
      for (let n = 0; n < v.lines.length; n++) {
        const { from, x, y, h } = v.lines[n];
        const a = v.lines[n - 1];
        const b = v.lines[n + 1];
        // Lines meet halfway, so that a picture has no gaps in it.
        const t0 = Math.round(Math.max(v.up - y0, top + (a ? (a.y + a.h + y) / 2 : y)) * k) / k;
        const t1 = Math.round(Math.min(floor, top + (b ? (b.y + y + h) / 2 : y + h)) * k) / k;
        const stop = from + x.length - 1;
        let p = from;
        while (p < stop && i < t.length) {
          if (p >= end) {
            i += 2;
            end += t[i];
            continue;
          }
          const e = Math.min(end, stop);
          const ink = t[i + 1];
          if (ink) {
            if (ink !== last) g.fillStyle = '#' + ((last = ink) & 0xffffff).toString(16).padStart(6, '0');
            g.fillRect(left + x[p - from], t0, x[e - from] - x[p - from], t1 - t0);
          }
          p = e;
        }
      }
    }
  }
  unpaint(v) {
    for (const [h, r] of v.paint ?? []) h.delete(r);
    v.paint = null;
    for (const [h, r] of v.hits ?? []) h.delete(r);
    v.hits = null;
  }
  rangeIn(v, a, b) {
    const x = this.point(v.id, a, true);
    const y = this.point(v.id, b);
    if (!x || !y) return null;
    return new StaticRange({ startContainer: x[0], startOffset: x[1], endContainer: y[0], endOffset: y[1] });
  }
  paintCode(v) {
    for (const [h, r] of v.paint ?? []) h.delete(r);
    v.paint = [];
    if (!lit || !v.text || v.text.length > 60000) return;
    const d = this.doc;
    const lang = v.lang ?? '';
    // How a language starts a comment: with //, with # or with --.
    const style = /^(py|python|sh|bash|zsh|rb|ruby|ya?ml|toml|r|perl|elixir|make|makefile|dockerfile)$/i.test(lang)
      ? 1
      : /^(sql|lua|haskell|hs|elm|ada)$/i.test(lang)
        ? 2
        : 0;
    const n = d.withText(v.text, (p, k) => d.e.r_tokens(p, k, style, d.pOut, d.nOut));
    const o = d.out.slice(0, n);
    for (let i = 0; i < n; i += 3) {
      const h = painted('rb-t' + o[i + 2]);
      const r = this.rangeIn(v, o[i], o[i + 1]);
      if (r) {
        h.add(r);
        v.paint.push([h, r]);
      }
    }
  }
  /** Finds text and lights up every match. Returns how many there are. */
  search(s, exact = false) {
    this.query = s ? { s, exact } : null;
    this.hits = null;
    if (s) {
      const a = this.doc.find(s, exact);
      const by = new Map();
      for (let i = 0; i < a.length; i += 2) {
        const l = by.get(a[i]);
        if (l) l.push(a[i + 1]);
        else by.set(a[i], [a[i + 1]]);
      }
      this.hits = { all: a, by, n: s.length, at: -1 };
    }
    for (const v of this.views.values()) v.hitVer = null;
    this.paintHits();
    return this.hits ? this.hits.all.length / 2 : 0;
  }
  /** Goes to a match, `step` away from the current one. */
  hit(step) {
    const h = this.hits;
    if (!h?.all.length) return -1;
    const n = h.all.length / 2;
    if (h.at < 0) {
      const y = this.scroller.scrollTop;
      const first = this.shown.find((v) => v.y + v.h > y)?.row ?? 0;
      let i = 0;
      while (i < n - 1 && this.doc.row(h.all[i * 2]) < first) i += n > 4000 ? 16 : 1;
      h.at = Math.min(i, n - 1);
    } else h.at = (h.at + step + n) % n;
    const id = h.all[h.at * 2];
    const o = h.all[h.at * 2 + 1];
    this.doc.select(id, o, id, o + h.n);
    this.st = null;
    this.draw();
    this.reveal(true);
    this.draw();
    for (const v of this.views.values()) v.hitVer = null;
    this.paintHits();
    this.emit('select', this);
    return h.at;
  }
  paintHits() {
    if (!lit) return;
    const h = this.hits;
    for (const v of this.shown ?? []) {
      if (v.hitVer === v.ver && !(v.hits && !h)) continue;
      v.hitVer = v.ver;
      for (const [k, r] of v.hits ?? []) k.delete(r);
      v.hits = null;
      const l = h?.by.get(v.id);
      if (!l) continue;
      v.hits = [];
      const cur = h.at >= 0 && h.all[h.at * 2] === v.id ? h.all[h.at * 2 + 1] : -1;
      for (const o of l) {
        if (o + h.n > v.text.length) continue;
        const k = painted(o === cur ? 'rb-hit-on' : 'rb-hit');
        const r = this.rangeIn(v, o, o + h.n);
        if (r) {
          k.add(r);
          v.hits.push([k, r]);
        }
      }
    }
  }

  // ── other people's carets

  /** Shows or moves someone's caret. `pin` comes from their `doc.pin()`; null removes it. */
  peer(key, p) {
    if (p) this.peers.set(key, guest(this.peers.get(key), p));
    else {
      this.peers.get(key)?.el?.remove();
      this.peers.delete(key);
    }
    this.drawPeers();
  }
  drawPeers() {
    if (!this.peers.size) return;
    const box = this.overlay.getBoundingClientRect();
    for (const p of this.peers.values()) {
      const at = p.pin && this.doc.findPin(p.pin[2], p.pin[3]);
      const v = at && this.views.get(at.id);
      if (!v) {
        if (p.el) p.el.hidden = true;
        continue;
      }
      if (!p.el) {
        p.el = document.createElement('div');
        p.el.className = 'rb-peer';
        const n = document.createElement('span');
        p.el.append(n);
        this.overlay.append(p.el);
      }
      p.el.firstChild.textContent = p.name;
      p.el.style.setProperty('--by', colour(p.color));
      const r = this.rect(at.id, at.offset);
      p.el.hidden = false;
      p.el.style.transform = `translate(${r.left - box.left}px, ${r.top - box.top}px)`;
      p.el.style.height = r.height + 'px';
    }
  }

  // ── caret

  /** The line of a table cell that holds offset `off`. */
  boxAt(v, off) {
    let b = v.boxes[0];
    for (const x of v.boxes) if (x.o - x.pre <= off) b = x;
    return b;
  }
  cellAt(v, off) {
    return this.boxAt(v, off).cell;
  }
  /** The place in the page for an offset in a block. `fore` prefers the start of the next piece. */
  point(id, off, fore) {
    const v = this.views.get(id);
    if (!v?.el) return null;
    let ls = v.leaves;
    let host = v.body ?? v.el;
    if (v.boxes) {
      const b = this.boxAt(v, off);
      off = Math.max(off, b.o);
      ls = ls.filter((l) => l.o >= b.o && l.o + l.len <= b.o + b.len && b.el.contains(l.n));
      host = b.el;
    }
    const spot = (l, k) => {
      if (!l.atom) return [l.n, k];
      const p = l.n.parentNode;
      return [p, [...p.childNodes].indexOf(l.n) + (k ? 1 : 0)];
    };
    let end = null;
    for (const l of ls) {
      if (l.gone) continue;
      if (off >= l.o && (fore ? off < l.o + l.len : off <= l.o + l.len)) return spot(l, off - l.o);
      end = l;
    }
    return end ? spot(end, end.len) : [host, host.firstChild?.nodeName === 'BUTTON' ? 1 : 0];
  }
  /** Block and offset for a place in the page. */
  where(node, off) {
    if (!this.root.contains(node)) return null;
    if (node === this.root) {
      const c = this.root.childNodes[off];
      if (!c) {
        const l = this.shown[this.shown.length - 1];
        return { id: l.id, off: l.text.length };
      }
      node = c;
      off = 0;
    }
    let top = node;
    while (top.parentNode !== this.root) top = top.parentNode;
    let v = top.view;
    if (!v) {
      const n = top.nextSibling?.view;
      if (n) return { id: n.id, off: 0 };
      v = top.previousSibling?.view;
      return v ? { id: v.id, off: v.text.length } : null;
    }
    if (node.nodeType === 3 && node.o !== undefined) {
      const l = v.leaves.find((x) => x.n === node);
      return { id: v.id, off: node.o + (l?.gone ? 0 : Math.min(off, l?.len ?? 0)) };
    }
    const obj = (node.nodeType === 1 ? node : node.parentElement).closest('.rb-atom');
    if (obj) {
      const l = v.leaves.find((x) => x.n === obj);
      if (l) return { id: v.id, off: l.o + (off ? l.len : 0) };
    }
    if (!v.leaves.length && !v.boxes) return { id: v.id, off: 0 };
    let box = null;
    if (v.boxes) {
      box = v.boxes.find((b) => b.el === node || b.el.contains(node));
      if (!box) {
        const k = v.cells.findIndex((c) => c.el === node || c.el.contains(node));
        const own = v.boxes.filter((b) => (k < 0 ? !v.cells[b.cell].off : b.cell === k));
        box = off && node !== v.el ? own[own.length - 1] : own[0];
        if (!box) return { id: v.id, off: 0 };
        return { id: v.id, off: off && node !== v.el ? box.o + box.len : box.o };
      }
      if (!box.len) return { id: v.id, off: box.o };
    }
    const r = document.createRange();
    r.setStart(node, Math.min(off, node.nodeType === 3 ? node.length : node.childNodes.length));
    let best = box ? box.o : 0;
    for (const l of v.leaves) {
      if (l.gone || (box && !box.el.contains(l.n))) continue;
      const cmp = l.atom
        ? r.comparePoint(l.n.parentNode, [...l.n.parentNode.childNodes].indexOf(l.n))
        : r.comparePoint(l.n, 0);
      if (cmp >= 0) break;
      best = l.o + l.len;
    }
    return { id: v.id, off: best };
  }
  range(id, off) {
    const p = this.point(id, off);
    const r = document.createRange();
    if (p) r.setStart(p[0], p[1]);
    r.collapse(true);
    return r;
  }
  rect(id, off) {
    const r = this.range(id, off);
    const l = r.getClientRects();
    if (l.length) return l[l.length - 1];
    const v = this.views.get(id);
    const el = r.startContainer.nodeType === 1 ? r.startContainer : v.el;
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight) || 24;
    return new DOMRect(b.left + (parseFloat(cs.paddingLeft) || 0), b.top + (parseFloat(cs.paddingTop) || 0), 0, lh);
  }
  showCaret(reveal) {
    const s = this.state;
    const a = this.point(s.anchor, s.anchorOffset);
    const f = this.point(s.focus, s.focusOffset);
    if (!this.focused) this.root.focus({ preventScroll: true });
    const d = document.getSelection();
    if (a && f && (d.anchorNode !== a[0] || d.anchorOffset !== a[1] || d.focusNode !== f[0] || d.focusOffset !== f[1]))
      d.setBaseAndExtent(a[0], a[1], f[0], f[1]);
    this.mine = true;
    if (reveal) this.reveal();
  }
  reveal(center) {
    const s = this.state;
    const v = this.views.get(s.focus);
    if (!v) return;
    const sc = this.scroller;
    const top = this.root.offsetTop + this.padTop - sc.scrollTop;
    const pad = this.margin ?? 60;
    // Nothing to measure when the whole block is comfortably on screen.
    if (!center && v.measured && v.y + top > pad && v.y + v.h + top < sc.clientHeight - pad) return;
    const r = this.rect(s.focus, s.focusOffset);
    const b = sc.getBoundingClientRect();
    const y0 = r.top - b.top;
    const y1 = r.bottom - b.top;
    if (center && (y0 < pad || y1 > b.height - pad)) sc.scrollTop += y0 - b.height * 0.38;
    else if (y0 < pad) sc.scrollTop += y0 - pad;
    else if (y1 > b.height - pad) sc.scrollTop += y1 - b.height + pad;
  }
  focus(where) {
    if (where === 'end') {
      const id = this.doc.at(this.state.blocks - 1);
      this.doc.select(id, this.doc.info(id).length);
      this.st = null;
      this.draw();
    }
    this.showCaret(true);
  }
  get focused() {
    return this.root.getRootNode().activeElement === this.root;
  }
  readCaret() {
    const d = document.getSelection();
    if (!d.anchorNode || !this.root.contains(d.anchorNode) || !this.root.contains(d.focusNode)) return false;
    const a = this.where(d.anchorNode, d.anchorOffset);
    const f = d.isCollapsed ? a : this.where(d.focusNode, d.focusOffset);
    if (!a || !f) return false;
    const s = this.state;
    if (s.anchor === a.id && s.anchorOffset === a.off && s.focus === f.id && s.focusOffset === f.off) return false;
    this.doc.select(a.id, a.off, f.id, f.off);
    this.st = null;
    return true;
  }
  /** The empty block with the caret says what you can do there. */
  hint() {
    const s = this.state;
    const v = this.views.get(s.focus);
    const only = s.blocks === 1 && s.chars === 0;
    const el = v && !v.text && s.empty && (v.type < 9 || v.type === T.toggle) && (only || this.focused) ? v.el : null;
    if (this.hinted && this.hinted !== el) delete this.hinted.dataset.ph;
    if (el)
      el.dataset.ph = only
        ? this.placeholder
        : ({ 1: 'Heading 1', 2: 'Heading 2', 3: 'Heading 3', 14: 'Toggle', 0: this.tip ?? '' }[v.type] ?? '');
    this.hinted = el;
  }

  // ── input

  listen() {
    const { root, scroller } = this;
    // A block may hold its own fields and buttons. What happens in them is theirs.
    // Such a field may already be gone from the page when its own handler replaced it, so ask the event.
    const own = (e) =>
      e.target !== root &&
      /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.nodeName) &&
      !e.target.matches('.rb-check, .rb-twist, .rb-copy');
    const on = (t, n, f, o) =>
      t.addEventListener(n, t === root ? (e) => own(e) || f(e) : f, { signal: this.ac.signal, ...o });
    let queued = false;
    on(
      scroller,
      'scroll',
      () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          this.draw();
        });
      },
      { passive: true },
    );
    const size = new ResizeObserver(() => {
      this.padTop = undefined;
      this.fit();
      this.draw();
    });
    size.observe(scroller);
    this.ac.signal.addEventListener('abort', () => size.disconnect());
    on(document, 'selectionchange', () => {
      if (!this.focused || this.dragging) return;
      if (this.readCaret()) {
        if (!this.views.has(this.state.focus) || !this.composing) this.hint();
        this.emit('select', this);
      }
    });
    on(root, 'focus', () => {
      this.hint();
      this.emit('focus', this);
    });
    on(root, 'blur', () => {
      this.hint();
      this.emit('blur', this);
    });
    on(root, 'beforeinput', (e) => this.beforeInput(e));
    on(root, 'input', (e) => this.afterInput(e));
    on(root, 'compositionstart', () => {
      this.readCaret();
      // Inside one block the browser replaces the selection itself, and we read the result.
      const s0 = this.state;
      if (s0.from !== s0.to) this.run((d) => d.remove(true), { reveal: false });
      this.composing = true;
      const v = this.views.get(this.state.focus);
      if (v) v.frozen = true;
      this.held = v;
    });
    on(root, 'compositionend', () => {
      this.composing = false;
      const v = this.held;
      this.held = null;
      if (!v) return;
      this.absorb(v);
      this.readCaret();
      v.frozen = false;
      this.adopt(v);
      this.changed(true, true);
      this.typed();
      this.caughtUp();
    });
    on(root, 'keydown', (e) => this.key(e));
    on(root, 'copy', (e) => this.copy(e));
    on(root, 'cut', (e) => {
      this.copy(e);
      if (this.editable && !this.state.empty) this.run((d) => d.remove(true));
    });
    on(root, 'paste', (e) => {
      e.preventDefault();
      if (!this.editable || this.past != null) return;
      this.paste(e.clipboardData, this.plainPaste);
      this.plainPaste = false;
    });
    on(root, 'mousedown', (e) => {
      const c = this.editable && e.target.closest?.('.rb-check');
      if (c) {
        e.preventDefault();
        const { id } = c.closest('.rb').view;
        if (c.at === undefined) this.on1(id, (d) => d.setAttr(2, d.info(id).flag ? 0 : 1));
        else
          this.on1(id, (d) => {
            const done = d.describe(id).text[c.at] === LINE.done;
            d.select(id, c.at, id, c.at + 1);
            d.insert(done ? LINE.todo : LINE.done);
          });
      }
      const tw = e.target.closest?.('.rb-twist');
      if (tw) {
        e.preventDefault();
        this.exec('twist', tw.closest('.rb').view.id);
      }
      const cp = e.target.closest?.('.rb-copy');
      if (cp) {
        e.preventDefault();
        const said = (s) => {
          cp.textContent = s;
          setTimeout(() => (cp.textContent = 'Copy'), 1400);
        };
        navigator.clipboard?.writeText(this.doc.text(cp.closest('.rb').view.id)).then(
          () => said('Copied'),
          () => said('Not allowed here'),
        );
        return;
      }
      const at = e.target.closest?.('.rb-atom');
      if (at && e.button === 0) {
        const p = this.where(at, 0);
        if (p) setTimeout(() => this.emit('atom', { ...p, el: at }));
      }
      const v = e.target.closest?.('.rb')?.view;
      if (v && solid(v.type) && !e.target.closest('button,input,select,textarea,a')) {
        e.preventDefault();
        this.doc.select(v.id, 0);
        this.st = null;
        this.showCaret();
        this.emit('select', this);
      }
    });
    on(root, 'click', (e) => {
      // The page is being edited, so a click puts the caret in a link. With Ctrl or ⌘ it opens.
      const a = e.target.closest?.('a[href]');
      if (a && this.root.contentEditable === 'true' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        window.open(a.href, '_blank', 'noopener');
      }
    });
    on(root, 'dragstart', () => {
      this.dragSel = this.state;
    });
    on(root, 'dragend', () => {
      this.dragSel = null;
    });
    on(root, 'drop', (e) => this.dropped(e));
  }

  /** Runs `f` with block `id` selected, then puts the selection back. */
  on1(id, f, out) {
    this.run(
      (d) => {
        const p = d.pin();
        d.select(id, 0);
        f(d);
        const a = d.findPin(p[0], p[1]);
        const b = d.findPin(p[2], p[3]);
        if (out !== undefined && (d.info(a?.id ?? out).folded || d.info(b?.id ?? out).folded))
          d.select(out, d.info(out).length);
        else if (a && b) d.select(a.id, a.offset, b.id, b.offset);
      },
      { focus: this.focused, reveal: false },
    );
  }

  beforeInput(e) {
    const t = e.inputType;
    this.loose = null;
    // WebKit sends the keys of a list in an embedded block here too.
    if (!this.focused) return e.preventDefault();
    if (this.composing || /omposition/.test(t) || !e.cancelable) {
      // Some phone keyboards do not let a page stop these. Let the browser act, then do it properly.
      if (t === 'insertParagraph' || t === 'insertLineBreak' || /^delete/.test(t)) {
        if (!this.composing) this.readCaret();
        this.loose = { t, s: this.state };
      }
      return;
    }
    e.preventDefault();
    if (this.past != null) return;
    this.readCaret();
    const s = this.state;
    const data = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
    if (t === 'insertText') {
      // iOS turns two spaces into a full stop, and macOS swaps e for é, by naming a range to replace.
      const r = s.empty && e.getTargetRanges()[0];
      const a = r && !r.collapsed && this.where(r.startContainer, r.startOffset);
      const b = a && this.where(r.endContainer, r.endOffset);
      this.run((d) => {
        if (a && b) d.select(a.id, a.off, b.id, b.off);
        d.insert(clean(data), 1);
      });
      return this.typed(data);
    }
    if (t === 'insertReplacementText') {
      const r = e.getTargetRanges()[0];
      const a = r && this.where(r.startContainer, r.startOffset);
      const b = r && this.where(r.endContainer, r.endOffset);
      return this.run((d) => {
        if (a && b) d.select(a.id, a.off, b.id, b.off);
        d.insert(clean(data));
      });
    }
    if (t === 'insertParagraph') return this.exec('enter');
    if (t === 'insertLineBreak') return this.run((d) => d.insert('\n'));
    if (t.startsWith('delete')) {
      const back = !/Forward/.test(t);
      if (!s.empty) return this.run((d) => d.remove(true));
      const v = this.views.get(s.focus);
      const o = s.focusOffset;
      if (this.edge(back)) return;
      let a = o;
      const r = e.getTargetRanges()[0];
      if (r) {
        const p = back ? this.where(r.startContainer, r.startOffset) : this.where(r.endContainer, r.endOffset);
        a = p && p.id === s.focus ? p.off : back ? 0 : v.text.length;
      }
      if (a === o) a = near(v.text, o, back);
      // Firefox takes a family emoji apart one person at a time.
      else if (back && o - a < 4 && /\u200d/.test(v.text.slice(near(v.text, o, true), o)))
        a = Math.min(a, near(v.text, o, true));
      return this.run((d) => {
        d.select(s.focus, Math.min(a, o), s.focus, Math.max(a, o));
        d.remove(true);
      });
    }
    const f = {
      formatBold: 'bold',
      formatItalic: 'italic',
      formatUnderline: 'underline',
      formatStrikeThrough: 'strike',
    }[t];
    if (f) return this.exec('toggle', f);
    if (t === 'historyUndo') return this.exec('undo');
    if (t === 'historyRedo') return this.exec('redo');
    if (/^insert/.test(t) && data) this.run((d) => d.insert(clean(data)));
  }
  /** Deletes across the edge of a block, a cell or a line in a cell. False when the caret is not at one. */
  edge(back) {
    const s = this.state;
    const v = this.views.get(s.focus);
    const o = s.focusOffset;
    if (!s.empty || !v) return false;
    if (v.boxes) {
      const b = this.boxAt(v, o);
      if (back ? o > b.o : o < b.o + b.len) return false;
      const near = v.text[back ? b.o - 1 : o];
      if (near === undefined || near === US) return true;
      let from = back ? b.o - 1 : o;
      let to = from + 1;
      if (!back && v.text.charCodeAt(to) < 9) to++;
      this.run((d) => {
        d.select(s.focus, from, s.focus, to);
        d.remove(true);
      });
      return true;
    }
    if (back ? o > 0 : o < v.text.length) return false;
    this.run((d) => d.remove(back));
    return true;
  }
  /** Input we could not stop (input methods, some phone keyboards): read what the page now says. */
  afterInput() {
    const v = this.composing ? this.held : this.views.get(this.state.focus);
    if (!v) return;
    const l = this.loose;
    this.loose = null;
    if (l) {
      const { s } = l;
      const back = !/Forward/.test(l.t);
      const cross =
        l.t[0] === 'i' ||
        s.from !== s.to ||
        (s.empty && (back ? s.focusOffset === 0 : s.focusOffset === v.text.length));
      if (cross || !v.el.isConnected) {
        // The browser split or joined blocks by itself. Put the page back, then make the same edit here.
        this.composing = false;
        this.held = null;
        for (const x of this.views.values()) {
          x.frozen = false;
          x.ver = x.shape = -1;
          x.spans = null;
        }
        this.doc.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
        this.st = null;
        this.changed(true);
        if (l.t === 'insertParagraph') this.exec('enter');
        else if (l.t === 'insertLineBreak') this.run((d) => d.insert('\n'));
        else this.run((d) => d.remove(back));
        return this.caughtUp();
      }
    }
    this.absorb(v);
    if (!this.composing) {
      this.adopt(v);
      this.changed(true, true);
      this.typed();
    }
  }
  /** After the browser wrote into a block: keeps its text nodes when they already say what the
   *  document says, because replacing them makes phone keyboards lose the word they are on. */
  adopt(v) {
    const d = this.doc.describe(v.id, this.showAuthors);
    const n = d.spans.length / 6;
    let at = 0;
    let same =
      !this.showAuthors && !v.cells && !v.atoms && v.type !== T.code && v.leaves.length === n && v.type === d.type;
    for (let i = 0; same && i < n; i++) {
      const to = at + d.spans[i * 6];
      if (
        d.spans[i * 6 + 4] ||
        v.leaves[i].n.data !== d.text.slice(at, to) ||
        (v.spans?.[i * 6 + 1] ?? d.spans[i * 6 + 1]) !== d.spans[i * 6 + 1]
      )
        same = false;
      at = to;
    }
    if (same && n) {
      v.spans = d.spans;
      v.text = d.text;
      v.ver = d.ver;
    } else {
      v.ver = v.shape = -1;
      v.spans = null;
    }
  }
  absorb(v) {
    let now = '';
    v.leaves = [];
    const read = (n) => {
      if (n.nodeType === 1 && n.classList.contains('rb-atom')) {
        v.leaves.push({ n, atom: true, o: now.length, len: 1 });
        now += OBJ;
      } else if (n.nodeType === 3) {
        // The browser may have replaced text nodes, so number them again.
        const t = clean(n.data);
        n.o = now.length;
        v.leaves.push({ n, o: now.length, len: t.length });
        now += t;
      } else if (n.nodeName === 'BR') {
        if (n.nextSibling) now += '\n';
      } else if (n.nodeType === 1 && !n.classList.contains('rb-check') && n.nodeName !== 'DEL')
        n.childNodes.forEach(read);
    };
    if (v.boxes) {
      v.boxes.forEach((b, i) => {
        if (i) now += b.cell !== v.boxes[i - 1].cell ? US : '\n';
        if (b.pre) now += v.text[b.o - 1];
        b.o = now.length;
        b.el.childNodes.forEach(read);
        b.len = now.length - b.o;
      });
    } else v.body.childNodes.forEach(read);
    const old = v.text;
    if (now === old) return;
    let a = 0;
    // In a run of equal letters the text alone cannot say which one is new. The caret can.
    const sel = document.getSelection();
    const c = v.el.contains(sel.focusNode) ? this.where(sel.focusNode, sel.focusOffset)?.off : undefined;
    const most = c === undefined ? Infinity : c - Math.max(0, now.length - old.length);
    while (a < old.length && a < now.length && a < most && old[a] === now[a]) a++;
    let b = 0;
    while (b < old.length - a && b < now.length - a && old[old.length - 1 - b] === now[now.length - 1 - b]) b++;
    v.text = now;
    const was = v.frozen;
    v.frozen = true;
    this.doc.tick();
    this.doc.select(v.id, a, v.id, old.length - b);
    const add = now.slice(a, now.length - b);
    if (add) this.doc.insert(add, 1);
    else this.doc.remove(true);
    this.st = null;
    this.changed();
    v.frozen = was;
  }

  /** Lets the shortcuts that watch your typing act on what you just wrote. */
  typed() {
    const s = this.state;
    const v = this.views.get(s.focus);
    if (!v || !s.empty || v.type === T.code) return;
    // In a table cell the rules read one line, not the whole row.
    const box = v.boxes && this.boxAt(v, s.focusOffset);
    const base = box ? box.o : 0;
    const from = Math.max(base, s.focusOffset - 1000);
    const before = v.text.slice(from, s.focusOffset);
    for (const r of this.rules) {
      if (r.start && from !== base) continue;
      if (r.start && (box ? box.pre : v.type !== 0 && r.start !== 'any')) continue;
      const m = before.match(r.match);
      if (m && r.run(this, m, { id: s.focus, off: s.focusOffset, type: v.type, base }) !== false) return;
    }
  }

  key(e) {
    if (e.isComposing || e.keyCode === 229) return;
    const k = keyName(e);
    if (this.intercept?.(k, e)) return e.preventDefault();
    if (k === 'Mod-Shift-v') this.plainPaste = true;
    // The browser reports a moved caret a little later; do not act on the old one.
    this.readCaret();
    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
      const v = this.views.get(this.state.focus);
      const sc = this.scroller;
      // The browser moves the caret line by line, so the lines around it have to be on the page.
      if (v && (v.y + v.h < sc.scrollTop - OVER / 2 || v.y > sc.scrollTop + sc.clientHeight + OVER / 2)) {
        this.reveal(true);
        this.draw();
      }
    }
    if (this.past != null) return;
    const f = this.keys.get(k);
    if (f && f(this, e) !== false) e.preventDefault();
  }

  copy(e) {
    if (this.root.contentEditable !== 'true') this.readCaret();
    if (this.state.empty) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', this.doc.export('text', true));
    e.clipboardData.setData('text/html', '<meta charset="utf-8">' + this.doc.export('html', true));
  }
  paste(data, plain) {
    const file = [...(data.files ?? [])].find((f) => f.type.startsWith('image/'));
    const html = data.getData('text/html');
    const text = clean(data.getData('text/plain')).replace(/\r\n?/g, '\n');
    if (file && !html) return this.exec('imageFile', file);
    this.readCaret();
    const s = this.state;
    const raw = plain || s.type === T.code || s.type === T.row;
    if (!raw && !s.empty && s.from === s.to && /^https?:\/\/\S+$/.test(text)) return this.exec('link', text);
    this.run((d) => {
      if (raw) {
        if (s.type === T.code) d.insert(text);
        else if (s.type === T.row) d.insert(text.replace(/\n+$/, ''));
        else d.drop(lines(d, text));
      } else if (html && !/data-vscode|vscode-/.test(html.slice(0, 400))) d.drop(fromHTML(d, html));
      else if (/^(#{1,6} |[-*+] |\d+[.)] |> |```|\|.+\|)|\*\*[^*\n]{1,500}\*\*|\[[^[\]\n]{1,500}\]\(/m.test(text))
        d.markdown(text);
      else d.drop(lines(d, text));
    });
  }
  dropped(e) {
    e.preventDefault();
    if (!this.editable) return;
    const p = document.caretPositionFromPoint?.(e.clientX, e.clientY);
    const r = p ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const at = p ? this.where(p.offsetNode, p.offset) : r && this.where(r.startContainer, r.startOffset);
    if (!at) return;
    const src = this.dragSel;
    this.dragSel = null;
    const html = e.dataTransfer.getData('text/html');
    const text = e.dataTransfer.getData('text/plain');
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    this.doc.group(() =>
      this.run((d) => {
        d.select(at.id, at.off);
        if (src && !src.empty && !e.altKey) {
          const pin = d.pin();
          d.select(src.anchor, src.anchorOffset, src.focus, src.focusOffset);
          d.remove(true);
          const q = d.findPin(pin[2], pin[3]);
          if (q) d.select(q.id, q.offset);
        }
        if (file) return;
        if (html) d.drop(fromHTML(d, html));
        else if (text) d.drop(lines(d, clean(text)));
      }),
    );
    if (file) this.exec('imageFile', file);
  }
}

const lines = (d, text) => {
  const f = new Frag(d);
  for (const l of text.split('\n')) {
    f.block('paragraph');
    f.put(l);
  }
  return f.done();
};
const seg =
  typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const near = (s, o, back) => {
  if (!seg) return back ? o - 1 : o + 1;
  if (!back)
    return (
      o +
      (seg
        .segment(s.slice(o, o + 32))
        [Symbol.iterator]()
        .next().value?.segment.length ?? 1)
    );
  const from = Math.max(0, o - 32);
  let last = o - 1;
  for (const g of seg.segment(s.slice(from, o))) last = from + g.index;
  return last;
};

// ── the built-in extension: everything here is made with the public API ─────────────────────

const around = (name, d1, value) => (ed, m, at) => {
  const inner = m[m.length - 1];
  if (!inner || /^\s|\s$/.test(inner)) return false;
  const whole = d1.length * 2 + inner.length;
  const a = at.off - whole;
  ed.doc.group(() =>
    ed.run((d) => {
      d.select(at.id, at.off - d1.length, at.id, at.off);
      d.remove(true);
      d.select(at.id, a, at.id, a + d1.length);
      d.remove(true);
      d.select(at.id, a, at.id, a + inner.length);
      d.mark(name, value ?? 1);
      d.select(at.id, a + inner.length);
      d.mark(name, 0);
    }),
  );
};
const turn = (type, more) => (ed, m, at) => {
  if (at.type === T.row) {
    const name = typeof type === 'function' ? 'heading3' : type;
    if (!LINE[name]) return false;
    ed.run((d) => {
      d.select(at.id, at.base, at.id, at.off);
      d.insert(LINE[name === 'todo' && m[1] === 'x' ? 'done' : name]);
    });
    return true;
  }
  ed.doc.group(() =>
    ed.run((d) => {
      d.select(at.id, 0, at.id, at.off);
      d.remove(true);
      d.setAttr(0, T[typeof type === 'function' ? type(m) : type]);
      more?.(d, m);
    }),
  );
};
const move = (ed, dir) => {
  const s = ed.state;
  if (dir < 0) {
    const p = ed.doc.prev(s.from);
    if (p === null) return;
    ed.run((d) => d.moveTo(p));
  } else {
    const n = ed.doc.next(s.to);
    if (n === null) return;
    ed.run((d) => d.moveTo(d.next(n)));
  }
};
/** Moves between the cells of a table; past the last one, adds a row. */
const cellTo = (ed, step) => {
  const s = ed.state;
  const v = ed.views.get(s.focus);
  let i = ed.cellAt(v, s.focusOffset);
  do i += step;
  while (v.cells[i]?.off);
  const go = (id, c) => ed.run((d) => d.select(id, c.o, id, c.o + c.len));
  if (v.cells[i]) return go(s.focus, v.cells[i]);
  const n = step > 0 ? ed.doc.next(s.focus) : ed.doc.prev(s.focus);
  if (n === null || ed.doc.info(n).type !== T.row) return step > 0 ? ed.exec('rowBelow') : undefined;
  ed.run((d) => d.select(n, 0));
  const w = ed.views.get(n);
  const live = w.cells.filter((c) => !c.off);
  const c = step > 0 ? live[0] : live[live.length - 1];
  if (c) go(n, c);
};
/** The table around the caret: its rows, and the rectangle of cells the selection touches. */
const tableAt = (ed) => {
  const s = ed.state;
  const { doc } = ed;
  if (doc.info(s.from).type !== T.row || doc.info(s.to).type !== T.row) return null;
  let id = s.from;
  while (doc.prev(id) !== null && doc.info(doc.prev(id)).type === T.row) id = doc.prev(id);
  const rows = [];
  for (; id !== null && doc.info(id).type === T.row; id = doc.next(id))
    rows.push({ id, text: doc.text(id).split(US), data: parseRow(doc.string(doc.info(id).data)) });
  const col = (r, off) => {
    let n = 0;
    let i = 0;
    for (; i < r.text.length - 1 && off > n + r.text[i].length; i++) n += r.text[i].length + 1;
    return i;
  };
  const r1 = rows.findIndex((r) => r.id === s.from);
  const r2 = rows.findIndex((r) => r.id === s.to);
  if (r2 < r1) return null;
  const a = col(rows[r1], s.fromOffset);
  const b = col(rows[r2], s.toOffset);
  return { rows, r1, r2, c1: Math.min(a, b), c2: Math.max(a, b), n: Math.max(...rows.map((r) => r.text.length)) };
};
/** A cell's text with its marks, in pieces. */
const cellRich = (d, r, i) => {
  let at = 0;
  let from = 0;
  for (let k = 0; k < i; k++) from += r.text[k].length + 1;
  const to = from + r.text[i].length;
  const out = [];
  for (const x of d.rich(r.id)) {
    const s = x.s.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (s) out.push({ s, marks: x.marks });
    at += x.s.length;
  }
  return out;
};
/** Writes a row back: its cells, then its widths and merges. `rich` has the pieces of cells that move. */
const writeRow = (d, r, text, data, rich = {}) => {
  if (text) {
    let o = 0;
    // One cell at a time, and only the ones that changed, so that other people's typing survives.
    text.forEach((t, i) => {
      const old = r.text[i] ?? '';
      if (t !== old) {
        d.select(r.id, o, r.id, o + old.length);
        if (t && rich[i]) {
          const f = new Frag(d);
          f.block('paragraph');
          for (const x of rich[i]) f.put(x.s, x.marks);
          d.drop(f.done());
        } else if (t) d.insert(t);
        else if (old) d.remove(true);
      }
      o += t.length + 1;
    });
    r.text = text;
  }
  if (data) {
    const s = formatRow(data);
    if (s !== formatRow(r.data)) {
      d.select(r.id, 0);
      d.setAttr(3, d.intern(s));
    }
    r.data = data;
  }
};
export const table = { at: tableAt };

export const base = {
  keys: {
    Enter: (ed) => ed.exec('enter'),
    'Shift-Enter': (ed) => ed.run((d) => d.insert('\n')),
    'Mod-Enter': (ed) => {
      const s = ed.state;
      if (s.type === T.todo) return ed.run((d) => d.setAttr(2, d.info(s.focus).flag ? 0 : 1));
      if (s.type === T.toggle) return ed.exec('twist', s.focus);
      ed.exec('after');
    },
    'Mod-b': (ed) => ed.exec('toggle', 'bold'),
    'Mod-i': (ed) => ed.exec('toggle', 'italic'),
    'Mod-u': (ed) => ed.exec('toggle', 'underline'),
    'Mod-e': (ed) => ed.exec('toggle', 'code'),
    'Mod-Shift-s': (ed) => ed.exec('toggle', 'strike'),
    'Mod-Shift-h': (ed) => ed.exec('toggle', 'highlight'),
    'Mod-\\': (ed) => ed.run((d) => d.clearMarks()),
    'Mod-z': (ed) => ed.exec('undo'),
    'Mod-Shift-z': (ed) => ed.exec('redo'),
    'Mod-y': (ed) => ed.exec('redo'),
    ...(mac && { 'Ctrl-z': (ed) => ed.exec('undo'), 'Ctrl-Shift-z': (ed) => ed.exec('redo') }),
    'Mod-a': (ed) => {
      const s = ed.state;
      const n = ed.doc.info(s.focus).length;
      // In a code block the first press takes the block, the second the document.
      if (s.type === T.code && !(s.from === s.to && s.fromOffset === 0 && s.toOffset === n))
        return ed.run((d) => d.select(s.focus, 0, s.focus, n), { reveal: false });
      ed.run((d) => d.selectAll(), { reveal: false });
    },
    'Mod-Alt-0': (ed) => ed.exec('type', 'paragraph'),
    'Mod-Alt-1': (ed) => ed.exec('type', 'heading1'),
    'Mod-Alt-2': (ed) => ed.exec('type', 'heading2'),
    'Mod-Alt-3': (ed) => ed.exec('type', 'heading3'),
    'Mod-Shift-7': (ed) => ed.exec('type', 'number'),
    'Mod-Shift-8': (ed) => ed.exec('type', 'bullet'),
    'Mod-Shift-9': (ed) => ed.exec('type', 'todo'),
    'Mod-Shift-l': (ed) => ed.exec('align', 0),
    'Mod-Shift-e': (ed) => ed.exec('align', 1),
    'Mod-Shift-r': (ed) => ed.exec('align', 2),
    'Mod-Shift-j': (ed) => ed.exec('align', 3),
    'Alt-ArrowUp': (ed) => move(ed, -1),
    'Alt-ArrowDown': (ed) => move(ed, 1),
    Tab: (ed) => {
      if (ed.state.type === T.row) return cellTo(ed, 1);
      if (ed.state.type === T.code) return ed.run((d) => d.insert('  '));
      ed.exec('indent', 1);
    },
    'Shift-Tab': (ed) => (ed.state.type === T.row ? cellTo(ed, -1) : ed.exec('indent', -1)),
    [mac ? 'Mod-ArrowUp' : 'Mod-Home']: (ed) => ed.run((d) => d.select(0, 0)),
    [mac ? 'Mod-ArrowDown' : 'Mod-End']: (ed) => ed.focus('end'),
    ArrowRight: (ed) => edge(ed, 1),
    ArrowLeft: (ed) => edge(ed, -1),
    ArrowDown: (ed) => skip(ed, 1),
    ArrowUp: (ed) => skip(ed, -1),
    Backspace: (ed) => (onAtom(ed) === false ? ed.edge(true) : true),
    Delete: (ed) => (onAtom(ed) === false ? ed.edge(false) : true),
  },
  rules: [
    { match: /^(#{1,3}) $/, start: true, run: turn((m) => 'heading' + m[1].length) },
    { match: /^[-*] $/, start: true, run: turn('bullet') },
    { match: /^(\d+)[.)] $/, start: true, run: turn('number') },
    { match: /^\[( |x)?\] $/, start: 'any', run: turn('todo', (d, m) => m[1] === 'x' && d.setAttr(2, 1)) },
    { match: /^> $/, start: true, run: turn('quote') },
    { match: /^! $/, start: true, run: turn('callout') },
    { match: /^\+ $/, start: true, run: turn('toggle') },
    {
      match: /(?:^|[^$\w])\$([^$\s](?:[^$]*[^$\s])?)\$$/,
      run: (ed, m, at) => ed.exec('object', 'math', m[1], at.off - m[1].length - 2, at.off),
    },
    {
      match: /(->|<-|=>|\(c\)|\(r\)|\(tm\)|\.\.\.)$/i,
      run: (ed, m, at) =>
        ed.run((d) => {
          d.select(at.id, at.off - m[1].length, at.id, at.off);
          d.insert(
            { '->': '→', '<-': '←', '=>': '⇒', '(c)': '©', '(r)': '®', '(tm)': '™', '...': '…' }[m[1].toLowerCase()],
          );
        }),
    },
    { match: /^```(\w*) $/, start: true, run: turn('code', (d, m) => m[1] && d.setAttr(3, d.intern(m[1]))) },
    { match: /^---$/, start: true, run: (ed) => ed.exec('rule') },
    { match: /(?:^|[^*])\*\*([^*]+)\*\*$/, run: around('bold', '**') },
    { match: /(?:^|[^*])\*([^*\s][^*]*)\*$/, run: around('italic', '*') },
    { match: /(?:^|[^\w_])_([^_\s][^_]*)_$/, run: around('italic', '_') },
    { match: /~~([^~]+)~~$/, run: around('strike', '~~') },
    { match: /==([^=]+)==$/, run: around('highlight', '==') },
    { match: /`([^`]+)`$/, run: around('code', '`') },
    {
      match: /\[([^\]]+)\]\(([^)\s]+)\)$/,
      run: (ed, m, at) => {
        const url = safeUrl(m[2]);
        if (!url) return false;
        const a = at.off - m[0].length;
        ed.doc.group(() =>
          ed.run((d) => {
            d.select(at.id, a, at.id, at.off);
            d.insert(m[1]);
            d.select(at.id, a, at.id, a + m[1].length);
            d.mark('link', d.intern(url));
            d.select(at.id, a + m[1].length);
          }),
        );
      },
    },
  ],
  commands: {
    undo: (ed) => ed.run((d) => d.undo()),
    redo: (ed) => ed.run((d) => d.redo()),
    toggle: (ed, name, value = 1) =>
      ed.run((d) => d.mark(name, d.markAt(name) === value ? 0 : value), { reveal: false }),
    /** Gives a mark a value, such as `set('color', 2)`. 0 takes it off. */
    set: (ed, name, value) => ed.run((d) => d.mark(name, value), { reveal: false }),
    link: (ed, url) => ed.run((d) => d.mark('link', url ? d.intern(safeUrl(url)) : 0)),
    /** Makes the line of a table cell a list item, a to-do or a heading, or plain again. */
    line: (ed, name) => {
      const s = ed.state;
      const v = ed.views.get(s.focus);
      const b = ed.boxAt(v, s.focusOffset);
      const c = LINE[/^heading/.test(name) ? 'heading3' : name] ?? '';
      const now = b.pre ? v.text[b.o - 1] : '';
      ed.run((d) => {
        d.select(s.focus, b.o - b.pre, s.focus, b.o);
        if (c && c !== now) d.insert(c);
        else d.remove(true);
        d.select(s.focus, s.focusOffset - b.pre + (c && c !== now ? 1 : 0));
      });
    },
    align: (ed, n) => ed.run((d) => d.setAttr(4, n), { reveal: false }),
    /** Opens or closes a toggle. A caret inside comes out when it closes. */
    twist: (ed, id) =>
      ed.on1(
        id,
        (d) => {
          const shut = !(d.info(id).flag & 1);
          d.setAttr(2, shut ? 1 : 0);
        },
        id,
      ),
    /** Puts an object in the line: a formula, a mention, or a kind of your own. */
    object: (ed, kind, value, from, to) =>
      ed.doc.group(() =>
        ed.run((d) => {
          if (from !== undefined) d.select(d.state().focus, from, d.state().focus, to);
          d.insert(OBJ);
          const { focus, focusOffset } = d.state();
          d.select(focus, focusOffset - 1, focus, focusOffset);
          d.mark('link', d.intern(`atom:${kind}|${value}`));
          d.select(focus, focusOffset);
        }),
      ),
    /** Changes the kind of the selected blocks; the same kind twice goes back to a paragraph. */
    type: (ed, name, data) =>
      ed.state.type === T.row
        ? ed.exec('line', name)
        : ed.doc.group(() =>
            ed.run((d) => {
              const same = ed.state.type === T[name] && !data;
              d.setAttr(0, same ? 0 : T[name]);
              if (data !== undefined) d.setAttr(3, d.intern(data));
            }),
          ),
    indent: (ed, by) => {
      const s = ed.state;
      const i = ed.doc.info(s.from);
      if (by > 0) {
        const p = ed.doc.prev(s.from);
        const pi = p === null ? null : ed.doc.info(p);
        const listy = (t) => t >= 4 && t <= 6;
        if (listy(i.type) && !(pi && listy(pi.type) && pi.indent >= i.indent)) return;
      }
      ed.run((d) => d.setAttr(1, 0, by > 0 ? 1 : 2));
    },
    enter: (ed) => {
      const s = ed.state;
      const v = ed.views.get(s.focus);
      const m = s.empty && v?.type === 0 && s.focusOffset === v.text.length && v.text.match(/^```(\w*)$/);
      if (m)
        return turn('code', (d) => m[1] && d.setAttr(3, d.intern(m[1])))(ed, m, { id: s.focus, off: s.focusOffset });
      // Two blank lines at the end of a code block leave it.
      if (s.type === T.code && s.empty && v && s.focusOffset === v.text.length && /\n\n$/.test(v.text)) {
        return ed.doc.group(() =>
          ed.run((d) => {
            d.select(s.focus, v.text.length - 2, s.focus, v.text.length);
            d.remove(true);
            after(ed, d);
          }),
        );
      }
      if (s.type === T.row) {
        const b = v.boxes && ed.boxAt(v, s.focusOffset);
        const mark = b?.pre ? v.text[b.o - 1] : '';
        if (mark && !b.len)
          return ed.run((d) => {
            d.select(s.focus, b.o - 1, s.focus, b.o);
            d.remove(true);
          });
        return ed.run((d) => d.insert('\n' + (mark === LINE.done ? LINE.todo : mark)));
      }
      ed.run((d) => d.enter());
    },
    after: (ed) => ed.doc.group(() => ed.run((d) => after(ed, d))),
    rule: (ed) =>
      ed.doc.group(() =>
        ed.run((d) => {
          const s = d.state();
          const n = d.info(s.focus).length;
          d.select(s.focus, 0, s.focus, n);
          d.remove(true);
          d.setAttr(0, T.rule);
          const x = d.next(s.focus);
          if (x === null || solid(d.info(x).type) || d.info(x).type === T.row) after(ed, d);
          else d.select(x, 0);
        }),
      ),
    insertMarkdown: (ed, md) => ed.run((d) => d.markdown(md)),
    image: (ed, src) => ed.run((d) => d.drop({ text: RS, attrs: [T.image, d.intern(src)], marks: [] })),
    /** How the numbered list at the caret counts: a key of `COUNTS`. */
    count: (ed, how) => {
      const { doc } = ed;
      const { indent } = doc.info(ed.state.focus);
      const mine = (id) => id !== null && doc.info(id).type === T.number;
      let a = ed.state.focus;
      while (mine(doc.prev(a))) a = doc.prev(a);
      ed.run((d) => {
        const s = d.state();
        d.group(() => {
          for (let id = a; mine(id); id = d.next(id))
            if (d.info(id).indent === indent) {
              d.select(id, 0);
              d.setAttr(3, how === '1' ? 0 : d.intern(how));
            }
        });
        d.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
      });
    },
    embed: (ed, data) =>
      ed.run((d) => d.drop({ text: RS, attrs: [T.embed, d.intern(JSON.stringify(data))], marks: [] })),
    imageFile: (ed, file) => {
      const r = new FileReader();
      r.onload = () => ed.exec('image', r.result);
      r.readAsDataURL(file);
    },
    table: (ed, rows = 3, cols = 3) =>
      ed.run((d) => {
        const f = new Frag(d);
        for (let i = 0; i < rows; i++) {
          f.block('row');
          f.put(US.repeat(cols - 1));
        }
        const at = d.state().focus;
        if (d.next(at) === null) f.block('paragraph');
        d.drop(f.done());
        const first = d.info(at).type === T.row ? at : d.next(at);
        d.select(first, 0);
      }),
    rowBelow: (ed) => {
      const t = tableAt(ed);
      if (!t) return;
      ed.doc.group(() =>
        ed.run((d) => {
          const at = t.rows[t.r2];
          // A merged cell that the new row lands inside grows with it.
          for (let i = 0; i <= t.r2; i++) {
            const m = new Map(t.rows[i].data.m);
            let hit = false;
            for (const [c, [w, h]] of m)
              if (h > 1 && i + h - 1 > t.r2) {
                m.set(c, [w, h + 1]);
                hit = true;
              }
            if (hit) writeRow(d, t.rows[i], null, { ...t.rows[i].data, m });
          }
          d.select(at.id, d.info(at.id).length);
          const data = formatRow({ w: at.data.w });
          d.e.r_insert(
            d.h,
            ...text16(d, RS + US.repeat(t.n - 1)),
            ...u32(d, [T.row, data ? d.intern(data) : 0]),
            0,
            0,
            0,
          );
          d.select(d.next(at.id), 0);
        }),
      );
    },
    /** Adds a column after the caret's, or with `-1` removes the selected ones, in every row. */
    column: (ed, by) => {
      const t = tableAt(ed);
      if (!t) return;
      const s = ed.state;
      const k = by > 0 ? 1 : t.c2 - t.c1 + 1;
      if (by < 0 && k >= t.n) return ed.exec('removeTable');
      const at = by > 0 ? t.c2 + 1 : t.c1;
      ed.doc.group(() =>
        ed.run((d) => {
          for (const r of t.rows) {
            const m = new Map();
            for (const [c, [w, h]] of r.data.m) {
              if (by > 0) m.set(c >= at ? c + 1 : c, [c < at && c + w > at ? w + 1 : w, h]);
              else {
                const lost = Math.max(0, Math.min(c + w, at + k) - Math.max(c, at));
                if (w - lost > 0) m.set(c >= at ? Math.max(at, c - k) : c, [w - lost, h]);
              }
            }
            const w = r.data.w && [...r.data.w];
            if (w) by > 0 ? w.splice(at, 0, w[t.c2] ?? 100) : w.splice(at, k);
            const o = r.text.slice(0, at).join(US).length + (at ? 1 : 0);
            d.select(r.id, 0);
            d.setAttr(0, 0);
            if (by > 0) {
              d.select(r.id, Math.min(o, d.info(r.id).length) - (at < r.text.length ? 1 : 0));
              d.insert(US);
            } else {
              // Taking a column out hides one separator too, which the plain delete protects.
              const len = r.text.slice(at, at + k).join(US).length;
              d.select(r.id, at ? o - 1 : o, r.id, o + len + (at ? 0 : 1));
              d.remove(true);
            }
            d.select(r.id, 0);
            d.setAttr(0, T.row);
            writeRow(d, r, null, { ...r.data, w, m });
          }
          d.select(s.focus, Math.min(s.focusOffset, d.info(s.focus).length));
        }),
      );
    },
    /** Sets the width of every column, as shares of the whole. */
    widths: (ed, id, w) => {
      ed.doc.select(id, 0);
      ed.st = null;
      const t = tableAt(ed);
      ed.doc.group(() =>
        ed.run(
          (d) => {
            for (const r of t.rows) writeRow(d, r, null, { ...r.data, w });
            d.select(id, 0);
          },
          { reveal: false, focus: false },
        ),
      );
    },
    /** Joins the selected cells into one. Their text ends up in it, a line each. */
    mergeCells: (ed) => {
      const t = tableAt(ed);
      if (!t || (t.r1 === t.r2 && t.c1 === t.c2)) return;
      let { r1, r2, c1, c2 } = t;
      // A merged cell at the edge of the selection comes in whole.
      for (let again = true; again;) {
        again = false;
        t.rows.forEach((r, i) => {
          for (const [c, [w, h]] of r.data.m) {
            if (i > r2 || i + h - 1 < r1 || c > c2 || c + w - 1 < c1) continue;
            const n = [Math.min(r1, i), Math.max(r2, i + h - 1), Math.min(c1, c), Math.max(c2, c + w - 1)];
            if (n[0] !== r1 || n[1] !== r2 || n[2] !== c1 || n[3] !== c2) {
              [r1, r2, c1, c2] = n;
              again = true;
            }
          }
        });
      }
      r2 = Math.min(r2, t.rows.length - 1);
      ed.doc.group(() =>
        ed.run((d) => {
          const all = [];
          const rich = [];
          for (let i = r1; i <= r2; i++)
            for (let c = c1; c <= c2; c++)
              if (t.rows[i].text[c]) {
                if (all.length) rich.push({ s: '\n', marks: {} });
                rich.push(...cellRich(d, t.rows[i], c));
                all.push(t.rows[i].text[c]);
              }
          for (let i = r1; i <= r2; i++) {
            const r = t.rows[i];
            const text = r.text.map((x, c) => (c < c1 || c > c2 ? x : i === r1 && c === c1 ? all.join('\n') : ''));
            const m = new Map([...r.data.m].filter(([c]) => c < c1 || c > c2));
            if (i === r1) m.set(c1, [c2 - c1 + 1, r2 - r1 + 1]);
            writeRow(d, r, text, { ...r.data, m }, { [c1]: rich });
          }
          const o = t.rows[r1].text.slice(0, c1).join(US).length + (c1 ? 1 : 0);
          d.select(t.rows[r1].id, o);
        }),
      );
    },
    splitCell: (ed) => {
      const t = tableAt(ed);
      if (!t) return;
      const r = t.rows[t.r1];
      const m = new Map(r.data.m);
      if (!m.delete(t.c1)) return;
      const s = ed.state;
      ed.doc.group(() =>
        ed.run((d) => {
          writeRow(d, r, null, { ...r.data, m });
          d.select(s.focus, s.focusOffset);
        }),
      );
    },
    headerRow: (ed) => {
      const t = tableAt(ed);
      const s = ed.state;
      if (t)
        ed.doc.group(() =>
          ed.run((d) => {
            writeRow(d, t.rows[0], null, { ...t.rows[0].data, n: !t.rows[0].data.n });
            d.select(s.focus, s.focusOffset);
          }),
        );
    },
    removeTable: (ed) => {
      const t = tableAt(ed);
      if (t)
        ed.doc.group(() =>
          ed.run((d) => {
            const z = t.rows[t.rows.length - 1].id;
            d.select(t.rows[0].id, 0, z, d.info(z).length);
            d.removeBlocks();
          }),
        );
    },
    /** Deletes the selected rows. A cell merged across them gets shorter, and one that starts in them moves down. */
    removeRow: (ed) => {
      const t = tableAt(ed);
      if (!t) return;
      if (t.r2 - t.r1 + 1 >= t.rows.length) return ed.exec('removeTable');
      ed.doc.group(() =>
        ed.run((d) => {
          const k = t.r2 - t.r1 + 1;
          t.rows.forEach((r, i) => {
            const m = new Map(r.data.m);
            let hit = false;
            for (const [c, [w, h]] of r.data.m) {
              const lost = Math.max(0, Math.min(i + h, t.r2 + 1) - Math.max(i, t.r1));
              if (!lost) continue;
              hit = true;
              if (i < t.r1) m.set(c, [w, h - lost]);
              else if (i + h > t.r2 + 1) {
                const to = t.rows[t.r2 + 1];
                writeRow(
                  d,
                  to,
                  to.text.map((x, q) => (q === c ? r.text[c] : x)),
                  { ...to.data, m: new Map([...to.data.m, [c, [w, h - lost]]]) },
                  { [c]: cellRich(d, r, c) },
                );
              }
            }
            if (hit && i < t.r1) writeRow(d, r, null, { ...r.data, m });
          });
          if (t.r1 === 0 && t.rows[0].data.n) writeRow(d, t.rows[k], null, { ...t.rows[k].data, n: true });
          d.select(t.rows[t.r1].id, 0, t.rows[t.r2].id, d.info(t.rows[t.r2].id).length);
          d.removeBlocks();
        }),
      );
    },
    removeBlock: (ed) => ed.run((d) => d.removeBlocks()),
    duplicate: (ed) =>
      ed.run((d) => {
        const s = d.state();
        const n = d.info(s.to).length;
        d.select(s.from, 0, s.to, n);
        const md = d.export('html', true);
        const one = s.from === s.to && d.info(s.from).type === 0;
        d.select(s.to, n);
        d.drop(fromHTML(d, one ? `<p></p><p>${md}</p>` : md));
      }),
  },
};

const text16 = (d, s) => {
  const p = d.pIn;
  const v = new Uint16Array(d.e.memory.buffer, p, s.length);
  for (let i = 0; i < s.length; i++) v[i] = s.charCodeAt(i);
  return [p, s.length];
};
const u32 = (d, a) => {
  d.out.set(a, 0);
  return [d.pOut, a.length];
};
/** Starts an empty paragraph below the caret's block. */
const after = (ed, d) => {
  const s = d.state();
  d.select(s.to, d.info(s.to).length);
  d.e.r_insert(d.h, ...text16(d, RS), ...u32(d, [0, 0]), 0, 0, 0);
  d.select(d.next(s.to), 0);
};
const atomAt = (ed, id) => id !== null && solid(ed.doc.info(id).type);
/** Left and right at the edge of a block, and onto blocks with no text. */
const edge = (ed, dir) => {
  const s = ed.state;
  if (!s.empty) return false;
  const n = ed.doc.info(s.focus).length;
  if (dir > 0 ? s.focusOffset < n : s.focusOffset > 0) return false;
  const to = ed.doc.seen(s.focus, dir);
  if (to === null) return false;
  ed.run((d) => d.select(to, dir > 0 ? 0 : d.info(to).length));
};
const skip = (ed, dir) => {
  const s = ed.state;
  if (!s.empty) return false;
  const to = ed.doc.seen(s.focus, dir);
  if (to === null) return false;
  if (!atomAt(ed, s.focus)) {
    if (!atomAt(ed, to)) return false;
    const v = ed.views.get(s.focus);
    const r = ed.rect(s.focus, s.focusOffset);
    const b = v.el.getBoundingClientRect();
    if (dir > 0 ? b.bottom - r.bottom > r.height : r.top - b.top > r.height) return false;
  }
  ed.run((d) => d.select(to, 0));
};
const onAtom = (ed) => {
  const s = ed.state;
  if (!s.empty || !atomAt(ed, s.focus)) return false;
  ed.exec('removeBlock');
};
