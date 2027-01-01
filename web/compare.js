/** Compares a document with another version of it, and offers the difference as suggestions. */
import { Desk, Frag, TYPES } from './blooddocs.js';
import { diff } from './ai.js';

const ROW = TYPES.indexOf('row');
const US = /\x1f/g;

const blocks = (doc) => {
  const l = [];
  for (let id = 0; id !== null; id = doc.next(id)) {
    const { type, indent, flag, data, align } = doc.info(id);
    const rich = doc.rich(id);
    const b = { id, type, indent, flag, align, data: doc.string(data), rich, text: rich.map((x) => x.s).join('') };
    b.key = JSON.stringify([type, indent, flag, align, b.data, rich]);
    l.push(b);
  }
  return l;
};

/** How much two blocks have in common, from 0 to 1. */
const like = (a, b) => {
  if (a.key === b.key) return 1;
  if (a.type === ROW || b.type === ROW) {
    if (a.type !== b.type || a.text.match(US)?.length !== b.text.match(US)?.length) return 0;
  }
  const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const x = (a.words ??= words(a.text));
  const y = (b.words ??= words(b.text));
  if (!x.length && !y.length) return a.type === b.type && !a.data && !b.data ? 0.5 : 0;
  const n = new Map();
  for (const w of x) n.set(w, (n.get(w) ?? 0) + 1);
  let same = 0;
  for (const w of y) if (n.get(w) > 0) (same++, n.set(w, n.get(w) - 1));
  return (2 * same) / (x.length + y.length);
};

/** The best pairs of two lists, in order: equal blocks first, then ones that read alike. */
const pairs = (a, b) => {
  const out = [];
  const go = (i, j, x, y) => {
    while (i < x && j < y && a[i].key === b[j].key) out.push([i++, j++]);
    const end = [];
    while (x > i && y > j && a[x - 1].key === b[y - 1].key) end.push([--x, --y]);
    const n = x - i;
    const m = y - j;
    if (n && m) {
      if (n * m <= 250000) {
        const t = new Float32Array((n + 1) * (m + 1));
        const at = (p, q) => p * (m + 1) + q;
        const s = new Float32Array(n * m);
        for (let p = n - 1; p >= 0; p--)
          for (let q = m - 1; q >= 0; q--) {
            const v = like(a[i + p], b[j + q]);
            s[p * m + q] = v >= 0.4 ? v : 0;
            t[at(p, q)] = Math.max(
              t[at(p + 1, q)],
              t[at(p, q + 1)],
              s[p * m + q] ? s[p * m + q] + t[at(p + 1, q + 1)] : 0,
            );
          }
        for (let p = 0, q = 0; p < n && q < m;) {
          const v = s[p * m + q];
          if (v && t[at(p, q)] === Math.fround(v + t[at(p + 1, q + 1)])) out.push([i + p++, j + q++]);
          else if (t[at(p, q)] === t[at(p + 1, q)]) p++;
          else q++;
        }
      } else {
        // Too much for a table: blocks that occur once in both hold the rest in place.
        const once = (l, from, to) => {
          const c = new Map();
          for (let k = from; k < to; k++) c.set(l[k].key, c.has(l[k].key) ? -1 : k);
          return c;
        };
        const B = once(b, j, y);
        const l = [...once(a, i, x)].filter(([k, p]) => p >= 0 && B.get(k) >= 0).map(([k, p]) => [p, B.get(k)]);
        // The longest run of them that keeps its order.
        const top = [];
        const from = [];
        l.forEach(([, q], k) => {
          let lo = 0;
          let hi = top.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (l[top[mid]][1] < q) lo = mid + 1;
            else hi = mid;
          }
          from[k] = lo ? top[lo - 1] : -1;
          top[lo] = k;
        });
        const keep = [];
        for (let k = top.at(-1) ?? -1; k >= 0; k = from[k]) keep.unshift(l[k]);
        let [p, q] = [i, j];
        if (keep.length)
          for (const [u, v] of [...keep, [x, y]]) {
            go(p, q, u, v);
            if (u < x) out.push([u, v]);
            [p, q] = [u + 1, v + 1];
          }
      }
    }
    for (const e of end.reverse()) out.push(e);
  };
  go(0, 0, a.length, b.length);
  // Nothing can come before the first block, so the two first ones always belong together.
  return [[0, 0], ...out.filter(([i, j]) => i && j)];
};

const frag = (doc, b) => {
  const f = new Frag(doc);
  f.block(TYPES[b.type], b.indent, b.flag, b.data, b.align);
  for (const x of b.rich) f.put(x.s, x.marks);
  return f.done();
};

/** Gives the text of block `id` the marks that `y` has. */
const dress = (doc, id, y) => {
  const each = (rich) => rich.flatMap((r) => Array(r.s.length).fill(r.marks));
  const now = each(doc.rich(id));
  const want = each(y.rich);
  const kinds = new Set([...now, ...want].flatMap((m) => Object.keys(m)));
  for (const k of kinds)
    for (let i = 0; i < want.length;) {
      const v = want[i][k];
      let e = i + 1;
      if (now[i]?.[k] === v) {
        i = e;
        continue;
      }
      while (e < want.length && want[e][k] === v && now[e]?.[k] !== v) e++;
      doc.select(id, i, id, e);
      doc.mark(k, v ? (k === 'link' ? doc.intern(v) : v) : 0);
      i = e;
    }
};

/** Turns block `x` of `doc` into `y`, with as few edits as that takes. */
const turn = (doc, x, y) => {
  if (x.key === y.key) return;
  const { id } = x;
  for (const [a, z, t] of diff(x.text, y.text)) {
    doc.select(id, a, id, z);
    if (t) doc.insert(t);
    else doc.remove(true);
  }
  dress(doc, id, y);
  doc.select(id, 0);
  ['type', 'indent', 'flag', 'data', 'align'].forEach((k, i) => {
    if (x[k] !== y[k]) doc.setAttr(i, k === 'data' ? doc.intern(y.data) : y[k]);
  });
};

/** Offers what `content` has different as suggestions by `name`. `content` is Markdown, HTML or Tiptap
 *  JSON, such as `fromDocx` returns. Returns the number of blocks that differ. With `suggest: false` the
 *  document becomes the other version at once, with as few edits as that takes. */
export function compare(ed, content, { name = 'Other version', suggest = true } = {}) {
  const other = new Desk({ engine: ed.doc.module, content });
  const doc = ed.doc.fork();
  doc.tick();
  doc.put('u:' + doc.author, 'as:' + name);
  if (suggest) doc.suggest();
  const a = blocks(doc);
  const b = blocks(other.doc);
  const l = pairs(a, b);
  const of = new Map(l.map(([i, j]) => [j, i]));
  const kept = new Set(l.map(([i]) => i));
  let after = l.length - 1;
  // From the end, so that nothing moves before its turn.
  for (let j = b.length - 1; j >= 0; j--) {
    while (after > 0 && l[after][1] > j) after--;
    if (of.has(j)) turn(doc, a[of.get(j)], b[j]);
    else {
      const { id } = a[l[after][0]];
      doc.add(id, frag(doc, b[j]));
      // Text that lands after a bold word starts out bold.
      dress(doc, doc.next(id), b[j]);
    }
  }
  for (let i = a.length - 1; i > 0; i--)
    if (!kept.has(i)) {
      doc.select(a[i].id, 0, a[i].id, doc.info(a[i].id).length);
      doc.removeBlocks();
    }
  ed.merge(doc.missing(ed.doc.have()));
  other.destroy();
  return ed.doc.list('changes').length;
}

const plain = (json, drop, by) => {
  const go = (n) => {
    if (n.marks) {
      const m = n.marks.find((x) => x.type === 'insertion' || x.type === 'deletion');
      if (m) {
        by.add(m.attrs?.author || 'Unknown');
        if (m.type === drop) return null;
        n = { ...n, marks: n.marks.filter((x) => x !== m) };
      }
    }
    return n.content ? { ...n, content: n.content.map(go).filter(Boolean) } : n;
  };
  return go(json);
};
/** Puts Tiptap JSON in the editor. Its `insertion` and `deletion` marks become suggestions. */
export function load(ed, json) {
  const by = new Set();
  const before = plain(json, 'insertion', by);
  ed.setContent(before);
  if (by.size) compare(ed, plain(json, 'deletion', by), { name: [...by].join(', ') });
}
