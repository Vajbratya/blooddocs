/** Blocks and objects for documents that do more: footnotes, variables, locked templates, charts,
 *  diagrams, media, page breaks and whiteboards. Each one is an extension for `new Editor`. */
import { table } from './blooddocs.js';

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in props) k in e && !k.startsWith('aria') ? (e[k] = props[k]) : e.setAttribute(k, props[k]);
  e.append(...kids.flat().filter((x) => x != null));
  return e;
};

// ── footnotes ─────────────────────────────────────────────────────────────────────────────

/** Every object of one kind in the text, in order: `[{ id, off, value }]`. */
export const atomsOf = (doc, kind) => {
  const out = [];
  const seen = new Set();
  const hits = doc.find('\ufffc', true);
  for (let i = 0; i < hits.length; i += 2) {
    const id = hits[i];
    if (seen.has(id)) continue;
    seen.add(id);
    let at = 0;
    for (const { s, marks } of doc.rich(id)) {
      const m = /^atom:([^|]*)\|?([\s\S]*)$/.exec(marks.link ?? '');
      if (m && m[1] === kind)
        for (let k = 0; k < s.length; k++) if (s[k] === '\ufffc') out.push({ id, off: at + k, value: m[2] });
      at += s.length;
    }
  }
  return out;
};
/** Puts another value in the object at `off`. */
export const setAtom = (ed, { id, off }, kind, value) =>
  ed.run(
    (d) => {
      d.select(id, off, id, off + 1);
      d.mark('link', d.intern(`atom:${kind}|${value}`));
      d.select(id, off + 1);
    },
    { focus: false, reveal: false },
  );

class Notes {
  constructor({ edit }) {
    this.edit = edit;
  }
  setup(ed) {
    this.ed = ed;
    ed.notes = this;
    this.box = el('ol', { className: 'rb-notes rb-notes-end', contentEditable: 'false' });
    ed.on('draw', () => this.draw());
  }
  list() {
    const { doc } = this.ed;
    const v = doc.state().versions + ':' + this.ed.past;
    if (this.v === v && this.doc === doc) return this.all;
    this.v = v;
    this.doc = doc;
    return (this.all = atomsOf(doc, 'note').map((n, i) => ({ ...n, n: i + 1 })));
  }
  add(text = '') {
    this.ed.exec('object', 'note', text);
    const s = this.ed.state;
    const n = this.list().find((x) => x.id === s.focus && x.off === s.focusOffset - 1);
    if (n && !text) this.edit?.(n, this.ed);
    return n;
  }
  set(n, text) {
    setAtom(this.ed, n, 'note', text);
  }
  row(n) {
    return el(
      'li',
      { title: 'Edit this footnote', onclick: () => this.ed.editable && this.edit?.(n, this.ed) },
      el('b', {}, String(n.n)),
      n.value || 'Empty footnote',
    );
  }
  draw() {
    const { ed } = this;
    const l = this.list();
    const by = new Map();
    for (const n of l) (by.get(n.id) ?? by.set(n.id, []).get(n.id)).push(n);
    for (const v of ed.shown) {
      const mine = by.get(v.id);
      if (mine) v.el.querySelectorAll('.rb-atom-note').forEach((e, i) => (e.textContent = mine[i]?.n ?? '?'));
    }
    // On pages every sheet shows its own.
    const show = l.length && !ed.pages?.on;
    if (!show) return this.box.remove();
    const key = JSON.stringify(l.map((n) => n.value));
    if (key !== this.key) this.box.replaceChildren(...l.map((n) => this.row(n)));
    this.key = key;
    if (!this.box.isConnected) ed.root.after(this.box);
  }
  get atoms() {
    return {
      note: (e, value) => {
        e.textContent = '?';
        e.title = value;
        e.setAttribute('role', 'doc-noteref');
      },
    };
  }
}
/** Footnotes that number themselves. `editor.notes.add('Text')` puts one at the caret. `edit(note, editor)`
 *  is called when someone clicks one. */
export const notes = (o = {}) => new Notes(o);

// ── variables and templates ───────────────────────────────────────────────────────────────

const CHECKS = {
  text: () => true,
  number: (v) => /^-?\d+([.,]\d+)?$/.test(v),
  date: (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)),
  email: (v) => /^\S+@\S+\.\S+$/.test(v),
};
class Variables {
  constructor({ edit }) {
    this.edit = edit;
  }
  setup(ed) {
    this.ed = ed;
    ed.variables = this;
    ed.on('draw', () => this.draw());
  }
  /** The value of every variable, by name. */
  get values() {
    const { doc } = this.ed;
    const v = doc.state().versions;
    if (this.v !== v || this.doc !== doc) {
      this.v = v;
      this.doc = doc;
      this.now = Object.fromEntries([...doc.map('v:')].map(([k, x]) => [k.slice(2), x]));
    }
    return this.now;
  }
  /** The names in the text, with the rules they were made with: `[{ name, type, options }]`. */
  list() {
    const m = new Map();
    for (const { value } of atomsOf(this.ed.doc, 'var')) {
      const [name, type = 'text', options = ''] = value.split('|');
      if (!m.has(name)) m.set(name, { name, type, options: options ? options.split(',') : [] });
    }
    return [...m.values()];
  }
  add(name, { type = 'text', options = [] } = {}) {
    this.ed.exec('object', 'var', [name.replace(/\|/g, ' '), type, options.join(',')].join('|').replace(/\|+$/, ''));
  }
  /** Whether a value fits the rules of a variable. */
  valid(name, value) {
    const f = this.list().find((x) => x.name === name);
    if (!f || value === '') return true;
    if (f.type === 'choice') return f.options.includes(value);
    const own = f.type.startsWith('/') && /^\/(.*)\/$/.exec(f.type);
    return own ? new RegExp(`^(?:${own[1]})$`).test(value) : (CHECKS[f.type] ?? CHECKS.text)(value);
  }
  /** Sets a value everywhere it stands, for everyone. False when it does not fit. */
  set(name, value) {
    if (!this.valid(name, value)) return false;
    this.ed.run((d) => d.put('v:' + name, value), { focus: false, reveal: false });
    return true;
  }
  draw() {
    const now = this.values;
    for (const v of this.ed.shown)
      for (const e of v.el.querySelectorAll('.rb-atom-var')) {
        const x = now[e.dataset.name];
        const t = x === undefined || x === '' ? e.dataset.name : String(x);
        if (e.textContent !== t) e.textContent = t;
        e.classList.toggle('rb-blank', x === undefined || x === '');
      }
  }
  get atoms() {
    return {
      var: (e, value) => {
        const [name] = value.split('|');
        e.dataset.name = name;
        e.textContent = name;
        e.title = name;
      },
    };
  }
}
/** Values that stand in many places and change in all of them at once. */
export const variables = (o = {}) => new Variables(o);

/** Turns a document into a form: everything is locked except the variables. */
export const lock = (ed, on = true) => {
  ed.run(
    (d) => {
      d.unlocked(true);
      const s = d.state();
      d.selectAll();
      d.setAttr(6, on ? 1 : 0);
      d.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
      d.unlocked(false);
    },
    { focus: false, reveal: false },
  );
};

// ── small objects ─────────────────────────────────────────────────────────────────────────

/** Reading aids above a word: `editor.exec('object', 'ruby', '漢字|かんじ')`. */
export const ruby = () => ({
  atoms: {
    ruby: (e, value) => {
      const [a, b = ''] = value.split('|');
      e.replaceChildren(el('ruby', {}, a, el('rt', {}, b)));
    },
  },
});
export const pagebreak = () => ({
  commands: { pagebreak: (ed) => ed.exec('embed', { kind: 'pagebreak' }) },
  embeds: { pagebreak: () => el('div', { className: 'rb-break' }, el('span', {}, 'Page break')) },
});

// ── media ─────────────────────────────────────────────────────────────────────────────────

/** What a link plays as: `{ kind: 'video' | 'audio' | 'frame', src }`, or null. */
export const player = (url) => {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const yt =
    host === 'youtu.be'
      ? u.pathname.slice(1)
      : host === 'youtube.com'
        ? (u.searchParams.get('v') ?? /^\/(?:embed|shorts|live)\/([^/]+)/.exec(u.pathname)?.[1])
        : null;
  if (yt && /^[\w-]{6,}$/.test(yt)) return { kind: 'frame', src: 'https://www.youtube-nocookie.com/embed/' + yt };
  const vimeo = host === 'vimeo.com' && /^\/(\d+)/.exec(u.pathname)?.[1];
  if (vimeo) return { kind: 'frame', src: 'https://player.vimeo.com/video/' + vimeo };
  if (host === 'twitch.tv') {
    const v = /^\/videos\/(\d+)/.exec(u.pathname)?.[1];
    const parent = typeof location === 'undefined' ? '' : location.hostname;
    return {
      kind: 'frame',
      src: `https://player.twitch.tv/?${v ? 'video=' + v : 'channel=' + encodeURIComponent(u.pathname.slice(1))}&parent=${parent}&autoplay=false`,
    };
  }
  if (host === 'open.spotify.com')
    return { kind: 'frame', src: 'https://open.spotify.com/embed' + u.pathname, low: true };
  if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(u.pathname)) return { kind: 'video', src: u.href };
  if (/\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(u.pathname)) return { kind: 'audio', src: u.href };
  return null;
};
/** YouTube, Vimeo, Twitch, Spotify, and audio and video files: `editor.exec('embed', { kind: 'media', url })`. */
export const media = () => ({
  embeds: {
    media: ({ url = '' }) => {
      const p = player(url);
      if (!p) return el('div', { className: 'rb-card' }, el('b', {}, 'No player for this address'), url);
      if (p.kind === 'frame')
        return el('iframe', {
          className: 'rb-player' + (p.low ? ' rb-low' : ''),
          src: p.src,
          title: 'Player',
          loading: 'lazy',
          allow: 'fullscreen; encrypted-media; picture-in-picture',
          referrerPolicy: 'strict-origin-when-cross-origin',
        });
      return el(p.kind, {
        className: 'rb-player' + (p.kind === 'audio' ? ' rb-low' : ''),
        src: p.src,
        controls: true,
        preload: 'metadata',
      });
    },
  },
});

// ── charts ────────────────────────────────────────────────────────────────────────────────

const SVG = 'http://www.w3.org/2000/svg';
export const svg = (tag, props = {}, ...kids) => {
  const e = document.createElementNS(SVG, tag);
  for (const k in props) if (props[k] != null) e.setAttribute(k, props[k]);
  e.append(...kids.flat().filter((x) => x != null));
  return e;
};
const HUES = ['var(--red)', 'var(--ink)', '#c98a00', '#0b7a53', '#1d6fb8', '#8a35b5'];
const short = (n) =>
  Math.abs(n) >= 1e6
    ? +(n / 1e6).toFixed(1) + 'M'
    : Math.abs(n) >= 1e4
      ? +(n / 1e3).toFixed(1) + 'k'
      : +n.toFixed(2) + '';
/** Round steps for an axis that reaches `max`. */
const ticks = (min, max) => {
  const span = max - min || 1;
  const p = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => span / x <= 5);
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 0.001; v += step) out.push(+v.toFixed(10));
  return out;
};
/** Draws `{ type: 'bar' | 'line' | 'pie', labels, series: [{ name, values }] }` as SVG. */
export const drawChart = ({ type = 'bar', labels = [], series = [] }) => {
  const W = 640;
  const H = 320;
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'rb-chart' });
  s.append(svg('title', {}, series.map((x) => x.name).join(', ') || 'Chart'));
  if (!all.length) return (s.append(svg('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle' }, 'No numbers yet')), s);
  const legend = (names) =>
    names.length > 1 || type === 'pie'
      ? names.map((n, i) => [
          svg('rect', {
            x: 8 + (i % 4) * 156,
            y: H - 14 - Math.floor((names.length - 1 - i) / 4) * 0,
            width: 10,
            height: 10,
            rx: 2,
            fill: HUES[i % HUES.length],
          }),
          svg('text', { x: 24 + (i % 4) * 156, y: H - 5 }, String(n).slice(0, 20)),
        ])
      : [];
  if (type === 'pie') {
    const v = series[0].values.map((x) => Math.max(0, x || 0));
    const sum = v.reduce((a, b) => a + b, 0) || 1;
    let a = -Math.PI / 2;
    const at = (r, t) => `${(W / 2 + r * Math.cos(t)).toFixed(2)} ${(140 + r * Math.sin(t)).toFixed(2)}`;
    v.forEach((x, i) => {
      const z = a + (x / sum) * Math.PI * 2 - (x === sum ? 1e-4 : 0);
      s.append(
        svg('path', {
          d: `M${at(62, a)}L${at(126, a)}A126 126 0 ${z - a > Math.PI ? 1 : 0} 1 ${at(126, z)}L${at(62, z)}A62 62 0 ${z - a > Math.PI ? 1 : 0} 0 ${at(62, a)}Z`,
          fill: HUES[i % HUES.length],
          stroke: 'var(--bg)',
          'stroke-width': 2,
        }),
      );
      a = z;
    });
    s.append(...legend(labels).flat());
    return s;
  }
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all);
  const t = ticks(min, max);
  const lo = Math.min(min, t[0]);
  const hi = Math.max(max, t.at(-1));
  const foot = series.length > 1 ? 52 : 28;
  const y = (v) => 14 + (1 - (v - lo) / (hi - lo || 1)) * (H - foot - 14);
  const L = 52;
  const w = (W - L - 8) / labels.length;
  for (const v of t)
    s.append(
      svg('line', { x1: L, x2: W - 8, y1: y(v), y2: y(v), class: v === 0 ? 'rb-zero' : 'rb-grid' }),
      svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, short(v)),
    );
  const skip = Math.ceil(labels.length / 10);
  labels.forEach((n, i) => {
    if (i % skip === 0)
      s.append(
        svg(
          'text',
          { x: L + w * (i + 0.5), y: H - foot + 20, 'text-anchor': 'middle' },
          String(n).slice(0, Math.max(3, Math.floor((w * skip) / 7))),
        ),
      );
  });
  series.forEach(({ values }, k) => {
    const fill = HUES[k % HUES.length];
    if (type === 'line') {
      const p = values
        .map((v, i) => (Number.isFinite(v) ? `${(L + w * (i + 0.5)).toFixed(1)} ${y(v).toFixed(1)}` : null))
        .filter(Boolean);
      s.append(
        svg('path', {
          d: 'M' + p.join('L'),
          fill: 'none',
          stroke: fill,
          'stroke-width': 3,
          'stroke-linejoin': 'round',
        }),
      );
      p.forEach((q) => s.append(svg('circle', { cx: q.split(' ')[0], cy: q.split(' ')[1], r: 4, fill })));
    } else {
      const b = Math.min(46, (w * 0.74) / series.length);
      values.forEach((v, i) => {
        if (!Number.isFinite(v)) return;
        const x = L + w * (i + 0.5) + (k - series.length / 2) * b;
        s.append(
          svg('rect', {
            x: x + 1,
            y: Math.min(y(v), y(0)),
            width: b - 2,
            height: Math.max(1, Math.abs(y(v) - y(0))),
            rx: 2,
            fill,
          }),
        );
        if (labels.length * series.length <= 12)
          s.append(svg('text', { x: x + b / 2, y: Math.min(y(v), y(0)) - 5, 'text-anchor': 'middle' }, short(v)));
      });
    }
  });
  s.append(...legend(series.map((x) => x.name)).flat());
  return s;
};
/** Reads lines such as `Month, Sales, Costs` and `May, 120, 80` as a chart. */
export const readData = (text) => {
  const rows = text
    .trim()
    .split('\n')
    .map((l) => l.split(/[,;\t|]/).map((x) => x.trim()))
    .filter((r) => r.some(Boolean));
  const num = (x) => parseFloat(String(x).replace(/[^\d.-]/g, ''));
  const head = rows.length && rows[0].slice(1).every((x) => Number.isNaN(num(x))) ? rows.shift() : null;
  const n = Math.max(0, ...rows.map((r) => r.length - 1));
  return {
    labels: rows.map((r) => r[0]),
    series: Array.from({ length: n }, (_, k) => ({
      name: head?.[k + 1] || 'Series ' + (k + 1),
      values: rows.map((r) => num(r[k + 1])),
    })),
  };
};

/** A block with a drawing and the text it is made from. A click on the pencil opens the text. */
const twoSides = ({ data, update, ed, key, label, hint, draw, tools = [] }) => {
  const out = el('div', { className: 'rb-drawn' });
  const show = () => draw(out, box.value ?? data[key]);
  const box = el('textarea', {
    rows: 7,
    spellcheck: false,
    value: data[key] ?? hint,
    hidden: true,
    'aria-label': label,
  });
  const pen = el('button', {
    type: 'button',
    textContent: 'Edit',
    onclick: () => ((box.hidden = !box.hidden), !box.hidden && box.focus()),
  });
  let t;
  box.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(show, 200);
  });
  box.addEventListener('blur', () => box.value !== (data[key] ?? '') && update({ [key]: box.value }));
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') box.blur();
    e.stopPropagation();
  });
  show();
  return el(
    'div',
    { className: 'rb-two' },
    out,
    ed.editable ? el('div', { className: 'rb-tools' }, tools, pen) : null,
    box,
  );
};

/** Bar, line and pie charts from a few lines of numbers. */
export const charts = () => ({
  commands: {
    /** Draws the table at the caret, or an example. */
    chart: (ed, type = 'bar') => {
      let text = 'Month, Sales, Costs\nJan, 120, 80\nFeb, 160, 90\nMar, 210, 110';
      const t = ed.state.type === 10 && table.at(ed);
      if (!t) return ed.exec('embed', { kind: 'chart', type, text });
      const plain = (c) =>
        c
          .replace(/[\x00-\x08\n\ufffc]/g, ' ')
          .replace(/,/g, '')
          .trim();
      text = t.rows.map((r) => r.text.map(plain).join(', ')).join('\n');
      ed.run((d) =>
        d.add(t.rows.at(-1).id, {
          text: '\x1e',
          attrs: [13, d.intern(JSON.stringify({ kind: 'chart', type, text }))],
          marks: [],
        }),
      );
    },
  },
  embeds: {
    chart: (data, update, ed) => {
      const types = ['bar', 'line', 'pie'];
      return twoSides({
        data,
        update,
        ed,
        key: 'text',
        label: 'Numbers of the chart',
        hint: '',
        draw: (out, text) => out.replaceChildren(drawChart({ type: data.type, ...readData(text) })),
        tools: types.map((t) =>
          el('button', {
            type: 'button',
            textContent: t[0].toUpperCase() + t.slice(1),
            'aria-pressed': String((data.type ?? 'bar') === t),
            onclick: () => update({ type: t }),
          }),
        ),
      });
    },
  },
});

/** The colours of the page, as Mermaid wants them: worked out, without variables. */
const inks = (at) => {
  const p = el('i');
  at.append(p);
  const c = (v) => {
    p.style.color = `var(--${v})`;
    return getComputedStyle(p).color;
  };
  const [ink, bg, wash, dim, font] = [c('ink'), c('bg'), c('wash'), c('dim'), getComputedStyle(p).fontFamily];
  p.remove();
  return {
    background: bg,
    primaryColor: wash,
    primaryTextColor: ink,
    primaryBorderColor: ink,
    secondaryColor: bg,
    tertiaryColor: bg,
    lineColor: dim,
    textColor: ink,
    edgeLabelBackground: bg,
    fontFamily: font,
  };
};
/** Flowcharts, sequences and the rest of Mermaid. `load` returns Mermaid, or a promise of it, and runs the
 *  first time a diagram is on screen. */
export const diagrams = (load) => {
  let lib = null;
  let n = 0;
  return {
    commands: {
      diagram: (ed) =>
        ed.exec('embed', {
          kind: 'diagram',
          text: 'flowchart LR\n  Draft --> Review\n  Review -->|changes| Draft\n  Review -->|approved| Published',
        }),
    },
    embeds: {
      diagram: (data, update, ed) =>
        twoSides({
          data,
          update,
          ed,
          key: 'text',
          label: 'Mermaid source of the diagram',
          hint: '',
          draw: async (out, text) => {
            const k = (out.k = (out.k ?? 0) + 1);
            try {
              lib ??= Promise.resolve(load()).then((m) => m.default ?? m);
              const m = await lib;
              m.initialize({
                startOnLoad: false,
                securityLevel: 'strict',
                theme: 'base',
                themeVariables: inks(ed.scroller),
              });
              const { svg: s } = await m.render('rb-diagram-' + ++n, text);
              if (k === out.k) out.innerHTML = s;
            } catch (e) {
              if (k === out.k)
                out.replaceChildren(el('pre', {}, text), el('small', {}, String(e?.message ?? e).split('\n')[0]));
              if (!(await Promise.resolve(lib).catch(() => null))) lib = null;
            }
          },
        }),
    },
  };
};

// ── whiteboard ────────────────────────────────────────────────────────────────────────────

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const NOTE = ['#ffe27a', '#ffb3a8', '#b9e4c9', '#bcd7f5'];
/** A board with notes, boxes, circles, arrows and free drawing. Every item is an entry of its own in the
 *  document's map, so several people can draw at once, and the board travels in time with the text. */
export const board = () => ({
  commands: { board: (ed) => ed.exec('embed', { kind: 'board', id: uid(), items: [] }) },
  embeds: {
    board: (data, update, ed) => {
      const W = 900;
      const H = data.h ?? 480;
      const pre = `b:${data.id ?? 'board'}:`;
      let items = [];
      let seen = '';
      let busy = false;
      let changed = false;
      const steps = [];
      /** What the block holds, with every newer entry of the map over it. */
      const read = () => {
        const m = new Map((Array.isArray(data.items) ? data.items : []).map((x, i) => [x.id ?? 'i' + i, x]));
        for (const [k, x] of ed.doc.map(pre)) x ? m.set(k.slice(pre.length), x) : m.delete(k.slice(pre.length));
        items = [...m].map(([id, x]) => ({ ...structuredClone(x), id })).sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
      };
      let tool = 'move';
      let on = null;
      let color = 0;
      const s = svg('svg', {
        viewBox: `0 0 ${W} ${H}`,
        class: 'rb-board',
        tabindex: 0,
        role: 'application',
        'aria-label': 'Whiteboard',
      });
      const put = (id, x) => {
        changed = true;
        ed.run((d) => d.put(pre + id, x), { focus: false, reveal: false });
      };
      const save = (id) => {
        const x = items.find((q) => q.id === id) ?? null;
        steps.push([id, was0]);
        put(id, x && structuredClone(x));
      };
      let was0 = null;
      const before = (x) => (was0 = x ? structuredClone(x) : null);
      const at = (e) => {
        const r = s.getBoundingClientRect();
        return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
      };
      const words = (x) => {
        const f = svg('foreignObject', {
          x: Math.min(x.x, x.x + x.w),
          y: Math.min(x.y, x.y + x.h),
          width: Math.abs(x.w),
          height: Math.abs(x.h),
        });
        f.append(el('div', { className: 'rb-label' + (x.t === 'note' ? ' rb-stick' : '') }, x.s ?? ''));
        return f;
      };
      const shape = (x) => {
        const line = {
          stroke: 'var(--ink)',
          'stroke-width': 2.4,
          fill: 'none',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        };
        const box = {
          x: Math.min(x.x, x.x + x.w),
          y: Math.min(x.y, x.y + x.h),
          width: Math.abs(x.w),
          height: Math.abs(x.h),
        };
        if (x.t === 'note') return [svg('rect', { ...box, rx: 3, fill: NOTE[x.c ?? 0] }), words(x)];
        if (x.t === 'box') return [svg('rect', { ...box, rx: 6, ...line, fill: 'var(--bg)' }), words(x)];
        if (x.t === 'round')
          return [
            svg('ellipse', {
              cx: x.x + x.w / 2,
              cy: x.y + x.h / 2,
              rx: Math.abs(x.w / 2),
              ry: Math.abs(x.h / 2),
              ...line,
              fill: 'var(--bg)',
            }),
            words(x),
          ];
        if (x.t === 'arrow') {
          const a = Math.atan2(x.h, x.w);
          const [ex, ey] = [x.x + x.w, x.y + x.h];
          const tip = [0.45, -0.45]
            .map((d) => `M${ex} ${ey}L${ex - 15 * Math.cos(a + d)} ${ey - 15 * Math.sin(a + d)}`)
            .join('');
          return [
            svg('path', { d: `M${x.x} ${x.y}L${ex} ${ey}${tip}`, ...line }),
            svg('path', { d: `M${x.x} ${x.y}L${ex} ${ey}`, ...line, stroke: 'transparent', 'stroke-width': 18 }),
          ];
        }
        return [
          svg('path', {
            d: 'M' + x.p.map((q) => q.join(' ')).join('L'),
            ...line,
            'stroke-width': 3,
            transform: `translate(${x.x} ${x.y})`,
          }),
          svg('path', {
            d: 'M' + x.p.map((q) => q.join(' ')).join('L'),
            ...line,
            stroke: 'transparent',
            'stroke-width': 18,
            transform: `translate(${x.x} ${x.y})`,
          }),
        ];
      };
      const draw = () => {
        s.replaceChildren(
          ...items.map((x, i) => {
            const g = svg('g', { 'data-i': i, class: i === on ? 'rb-picked' : null }, shape(x));
            if (i === on && x.t !== 'pen' && ed.editable)
              g.append(svg('circle', { cx: x.x + x.w, cy: x.y + x.h, r: 7, class: 'rb-grip', 'data-grip': 1 }));
            return g;
          }),
        );
      };
      const write = (i) => {
        const x = items[i];
        if (!x || x.t === 'arrow' || x.t === 'pen') return;
        const f = s.querySelector(`[data-i="${i}"] .rb-label`);
        if (!f) return;
        // A text area, because the editor around it leaves those alone.
        const t = el('textarea', { className: f.className, value: x.s ?? '', 'aria-label': 'Text' });
        f.replaceWith(t);
        busy = true;
        t.focus();
        t.select();
        t.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === 'Escape') t.blur();
        };
        t.onblur = () => {
          busy = false;
          if ((x.s ?? '') !== t.value) {
            before(x);
            x.s = t.value;
            save(x.id);
          } else draw();
        };
      };
      s.addEventListener('pointerdown', (e) => {
        if (!ed.editable || e.target.matches('textarea')) return;
        e.stopPropagation();
        e.preventDefault();
        s.focus({ preventScroll: true });
        const [x, y] = at(e);
        const g = e.target.closest('[data-i]');
        let go;
        if (tool === 'move') {
          on = g ? +g.dataset.i : null;
          draw();
          if (on === null) return;
          const it = items[on];
          const was = { ...it };
          before(it);
          go = e.target.dataset.grip
            ? (a, b) => ((it.w = Math.max(20, was.w + a - x)), (it.h = Math.max(20, was.h + b - y)))
            : (a, b) => ((it.x = was.x + a - x), (it.y = was.y + b - y));
          if (it.t === 'arrow' && e.target.dataset.grip)
            go = (a, b) => ((it.w = was.w + a - x), (it.h = was.h + b - y));
        } else {
          before(null);
          const it =
            tool === 'pen'
              ? { t: 'pen', x: 0, y: 0, p: [[x, y]] }
              : { t: tool, x, y, w: 1, h: 1, ...(tool === 'note' ? { c: color++ % 4 } : {}) };
          it.id = uid();
          it.z = (items.at(-1)?.z ?? 0) + 1;
          items.push(it);
          on = items.length - 1;
          go = tool === 'pen' ? (a, b) => it.p.push([a, b]) : (a, b) => ((it.w = a - x), (it.h = b - y));
        }
        busy = true;
        s.setPointerCapture(e.pointerId);
        let moved = false;
        const move = (q) => {
          const [a, b] = at(q);
          if (!moved && Math.hypot(a - x, b - y) < 4) return;
          moved = true;
          go(a, b);
          draw();
        };
        const up = () => {
          s.removeEventListener('pointermove', move);
          s.removeEventListener('pointerup', up);
          s.removeEventListener('pointercancel', up);
          busy = false;
          const it = items[on];
          const made = tool !== 'move';
          if (made && tool !== 'pen' && it) {
            if (!moved) [it.w, it.h] = tool === 'arrow' ? [120, 0] : tool === 'note' ? [150, 120] : [160, 90];
            if (tool !== 'arrow') {
              if (it.w < 0) [it.x, it.w] = [it.x + it.w, -it.w];
              if (it.h < 0) [it.y, it.h] = [it.y + it.h, -it.h];
              it.w = Math.max(40, it.w);
              it.h = Math.max(30, it.h);
            }
          }
          const w = made && tool !== 'arrow' && tool !== 'pen';
          if (tool !== 'pen') choose('move');
          draw();
          if (moved || made) save(it.id);
          if (w) write(items.findIndex((q) => q.id === it.id));
        };
        s.addEventListener('pointermove', move);
        s.addEventListener('pointerup', up);
        s.addEventListener('pointercancel', up);
      });
      s.addEventListener('dblclick', (e) => {
        const g = e.target.closest('[data-i]');
        if (g && ed.editable) write(+g.dataset.i);
      });
      s.addEventListener('keydown', (e) => {
        if (e.target.matches('textarea')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          e.stopPropagation();
          const last = steps.pop();
          on = null;
          if (last) put(...last);
          return;
        }
        if (on === null || !['Delete', 'Backspace'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const [gone] = items.splice(on, 1);
        before(gone);
        on = null;
        save(gone.id);
      });
      const names = { move: 'Move', note: 'Note', box: 'Box', round: 'Circle', arrow: 'Arrow', pen: 'Draw' };
      const b = {};
      const choose = (t) => {
        tool = t;
        s.dataset.tool = t;
        for (const k in b) b[k].setAttribute('aria-pressed', String(k === t));
      };
      const bar = el(
        'div',
        { className: 'rb-tools' },
        Object.entries(names).map(
          ([k, v]) => (b[k] = el('button', { type: 'button', textContent: v, onclick: () => choose(k) })),
        ),
      );
      choose('move');
      read();
      draw();
      const box = el('div', { className: 'rb-two rb-white' }, s, ed.editable ? bar : null);
      let shown = false;
      const off = ed.on('draw', () => {
        if (!box.isConnected) return shown && off();
        shown = true;
        if (busy) return;
        const id = on === null ? null : items[on]?.id;
        const now = JSON.stringify([...ed.doc.map(pre)]);
        if (now === seen) return;
        seen = now;
        read();
        on = items.findIndex((x) => x.id === id);
        if (on < 0) on = null;
        draw();
      });
      // The block keeps a copy, so that a board survives as HTML, Markdown and JSON too.
      box.addEventListener('focusout', (e) => {
        if (!changed || box.contains(e.relatedTarget)) return;
        changed = false;
        setTimeout(() => !ed.gone && update({ items }));
      });
      return box;
    },
  },
});
