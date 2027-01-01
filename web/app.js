import { loadEngine, Editor, Doc, painted, TYPES, INKS, FONTS, table } from './blooddocs.js';
import { comments, columns, math } from './extras.js';
import { Store, b64, un64, local as store } from './store.js';
import { live as net } from './live.js';
import { agent, completion, edit, write } from './ai.js';
import * as models from './model.js';
import { sync } from './sync.js';
import { branches, critic, living, mirror, team, teammate } from './recipes.js';
import { EMOJI } from './emoji.js';
import { race, JOBS } from './race.js';
import { choice } from './choice.js';
import {
  atomsOf,
  board,
  charts,
  diagrams,
  lock,
  media,
  notes,
  pagebreak,
  player,
  ruby,
  setAtom,
  variables,
} from './blocks.js';
import { pages, print } from './pages.js';
import { PAPER, setup } from './docx.js';
import { guide, GUIDE_AUTHOR, GUIDE_TIME } from './guide.js';

const $ = (s) => document.querySelector(s);
const h = (tag, p = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in p) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), p[k]);
    else if (k in e && k !== 'list') e[k] = p[k];
    else e.setAttribute(k, p[k]);
  }
  e.append(...kids.flat().filter((x) => x != null));
  return e;
};
const paths = {
  undo: 'M8 6 4 10l4 4M4 10h9a4 4 0 0 1 0 8h-3',
  redo: 'm12 6 4 4-4 4M16 10H7a4 4 0 0 0 0 8h3',
  bold: 'M6 4h5a3 3 0 0 1 0 6H6zM6 10h6a3 3 0 0 1 0 6H6z',
  italic: 'M9 4h6M5 16h6M12 4 8 16',
  underline: 'M6 3v6a4 4 0 0 0 8 0V3M5 17h10',
  strike:
    'M4 10h12M13 6c-1-3-6-2.6-6 .4 0 1.600 1.300 2.400 3 3.600m2.500 1.500c1.500 2.500-.5 4.500-2.700 4.500-2 0-3.300-1-3.600-2.500',
  code: 'm7 6-4 4 4 4m6-8 4 4-4 4',
  link: 'M8.500 11.500a3 3 0 0 0 4.200 0l2.600-2.600a3 3 0 0 0-4.200-4.200L10 5.800m1.500 2.700a3 3 0 0 0-4.200 0l-2.600 2.600a3 3 0 0 0 4.200 4.200L10 14.200',
  highlight: 'm6 12 7-8 3 3-8 7H6zM3 17h9',
  bullet: 'M8 5h9M8 10h9M8 15h9M3.500 5h.01M3.500 10h.01M3.500 15h.01',
  number: 'M9 5h8M9 10h8M9 15h8M3 4l1.500-1v5M3 12.200c2-1.700 3 .3 1.700 1.500L3 15.700h3',
  todo: 'M3 5.500h5v5H3zm1.300 2.600 1 1 1.700-2M11 8h6M3 14.500h5v3H3zM11 16h6',
  quote: 'M4 13c2 0 3-1.500 3-4V6H3v4h4m5 3c2 0 3-1.500 3-4V6h-4v4h4',
  block: 'M3 4h14v12H3zM7 8l-2 2 2 2m6-4 2 2-2 2',
  table: 'M3 4h14v12H3zM3 8h14M9 8v8',
  image: 'M3 4h14v12H3zm0 9 4-4 4 4 2-2 4 4M13 7.500h.01',
  rule: 'M3 10h14',
  play: 'M6 4l10 6-10 6z',
  text: 'M4 5h12M10 5v11',
  h1: 'M3 5v10M9 5v10M3 10h6M13 8l2-1.500V15',
  h2: 'M3 5v10M9 5v10M3 10h6m3-1.500c0-2.500 4-2.500 4 0 0 2-4 3.500-4 6.500h4',
  h3: 'M3 5v10M9 5v10M3 10h6m3-3.500h4L13.500 10c3.500-.5 3.500 5 0 5-1 0-1.700-.5-2-1',
  callout: 'M3 9h7l-1-2.500c-.4-1.500 1.500-2 2.200-.7L13 9h4v6H8c-1.500 0-2-1-2-2',
  color: 'M5 15 10 4l5 11M7 11h6',
  left: 'M3 5h14M3 10h8M3 15h11',
  center: 'M3 5h14M6 10h8M4.500 15h11',
  right: 'M3 5h14M9 10h8M6 15h11',
  justify: 'M3 5h14M3 10h14M3 15h14',
  mic: 'M10 3a2.500 2.500 0 0 1 2.500 2.500v4a2.500 2.500 0 0 1-5 0v-4A2.500 2.500 0 0 1 10 3zM5 9.500a5 5 0 0 0 10 0M10 14.500V17',
  note: 'M3 4h14v10H9l-4 3v-3H3z',
  toggle: 'm4 5 4 3-4 3zM11 8h6M11 14h6',
  math: 'M15 4H6l5 6-5 6h9',
  at: 'M13 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm0 0v1.500a2 2 0 0 0 4 0V10a7 7 0 1 0-3 5.700',
  smile: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM7 12c1.500 2.300 4.500 2.300 6 0M7.800 8h.01M12.200 8h.01',
  pen: 'm4 16 1-4 8-8 3 3-8 8zM11.500 5.500l3 3',
  page: 'M5 3h7l3 3v11H5zM12 3v3h3',
  book: 'M4 4h5a2 2 0 0 1 2 2v10a2 2 0 0 0-2-2H4zm12 0h-3a2 2 0 0 0-2 2v10a2 2 0 0 1 2-2h3z',
  save: 'M10 3v9m-4-4 4 4 4-4M4 16h12',
  open: 'M10 13V4M6 8l4-4 4 4M4 16h12',
  people:
    'M7 9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zm-5 7c0-3 2-5 5-5s5 2 5 5m1-7.200a2.300 2.300 0 1 0-1-4.400M14 11.300c2.400.3 4 2 4 4.700',
  check: 'm4 10 4 4 8-9',
  up: 'm5 12 5-5 5 5',
  down: 'm5 8 5 5 5-5',
  x: 'm5 5 10 10M15 5 5 15',
  grip: 'M7.500 5h.01M12.500 5h.01M7.500 10h.01M12.500 10h.01M7.500 15h.01M12.500 15h.01',
  plus: 'M10 4v12M4 10h12',
  copy: 'M7 7h9v9H7zM13 7V4H4v9h3',
  trash: 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10',
  colplus: 'M3 4h7v12H3zM14 7v6M11.500 10h5',
  colminus: 'M3 4h7v12H3zM12 10h5',
  gauge: 'M3 14a7 7 0 1 1 14 0M10 14l3-5',
};
const ic = (n) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('class', 'ic');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', paths[n]);
  if (n === 'grip') p.setAttribute('stroke-width', 2.6);
  s.append(p);
  return s;
};
const mac = /Mac|iP(hone|ad)/.test(navigator.platform);
const kb = (s) => (mac ? s.replace('Ctrl ', '⌘').replace('Alt ', '⌥').replace('Shift ', '⇧') : s);
const num = (n) => n.toLocaleString('en-US');
const ms = (t) =>
  t < 0.05
    ? 'under 0.1 ms'
    : t < 1
      ? t.toFixed(2) + ' ms'
      : t < 100
        ? t.toFixed(1) + ' ms'
        : t < 1000
          ? Math.round(t) + ' ms'
          : (t / 1000).toFixed(1) + ' s';
let toastT;
const toast = (s) => {
  const t = $('#toast');
  t.textContent = s;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), Math.max(2600, s.length * 55));
};

const engine = await loadEngine(new URL('./blooddocs.wasm', import.meta.url));

// ── people ────────────────────────────────────────────────────────────────────────────────

const me = 1000 + Math.floor(Math.random() * 0xffff0000);
const mine = new Set(JSON.parse(store.get('mine') ?? '[]'));
mine.add(me);
store.set('mine', JSON.stringify([...mine].slice(-200)));
const tints = [
  'light-dark(#1d49c9,#86a5ff)',
  'light-dark(#0b7a53,#5fd3a4)',
  'light-dark(#00748a,#63cbe0)',
  'light-dark(#a35a00,#f2b05e)',
];
const tint = (s) => tints[[...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % tints.length];
const VIOLET = 'light-dark(#9a3fc0,#d79bf0)';
/** Who is here and what they are called. Names come from the reader's own view of the people. */
const people = {
  user: null,
  id: null,
  names: new Map(),
  ask: new Set(),
  name(uid) {
    if (!uid) return 'Guest';
    if (uid === this.id) return 'You';
    if (this.names.has(uid)) return this.names.get(uid) || 'Someone';
    if (this.user && !this.ask.has(uid)) {
      this.ask.add(uid);
      this.t ??= setTimeout(async () => {
        this.t = null;
        const ids = [...this.ask].filter((x) => !this.names.has(x));
        const ps = await this.user.profiles(ids);
        for (const x of ids) this.names.set(x, ps?.[x]?.name || '');
        legend();
        net.draw();
        thread.draw();
      }, 60);
    }
    return 'Someone';
  },
};
let byAuthor = new Map();
/** Who each author is. The side of an author that only suggests is the same person. */
const signers = (doc) => {
  const m = doc.map('u:');
  for (const [k, main] of doc.map('s:')) {
    const id = +k.slice(2);
    if (mine.has(main)) mine.add(id);
    if (m.has('u:' + main) && !m.has('u:' + id)) m.set('u:' + id, m.get('u:' + main));
  }
  return m;
};
/** Models sign as `ai` or `ai:their name`. */
const isAI = (u) => typeof u === 'string' && /^(ai|claude)(:|$)/.test(u);
const nameAI = (u) => u.split(':').slice(1).join(':').slice(0, 40) || 'AI';
/** The person behind one of the document's authors: the document's own map says so. */
const who = (id) => {
  if (id === 0 || id === GUIDE_AUTHOR) return { name: 'Guide', color: 'var(--ink)' };
  const u = byAuthor.get('u:' + id);
  if (isAI(u)) return { name: nameAI(u), color: VIOLET };
  if (mine.has(id) || (u && u === people.id)) return { name: 'You', color: 'var(--red)' };
  return { name: people.name(typeof u === 'string' ? u : null), color: tint(u ?? id) };
};

// ── blocks that live in the guide ─────────────────────────────────────────────────────────

const speeds = [];
/** One element per editor and kind, so that a block keeps its state while it is scrolled away. */
const once = (f) => {
  const has = new WeakMap();
  return (data, update, e) => has.get(e) ?? (has.set(e, f(e)), has.get(e));
};
const meters = new Set();
const speed = once(() => {
  const b = h('b', {}, '–');
  const c = h('canvas');
  const s = h('small', {}, 'Type something and it fills in.');
  const el = h('div', { className: 'speedo' }, b, c, s);
  const draw = () => {
    if (!speeds.length || !c.isConnected) return;
    const l = speeds.slice(-80);
    const w = (c.width = c.clientWidth * devicePixelRatio);
    const H = (c.height = 56 * devicePixelRatio);
    const g = c.getContext('2d');
    const top = Math.max(2, ...l) * 1.1;
    const cs = getComputedStyle(el);
    g.fillStyle = getComputedStyle(b).color;
    const step = w / 80;
    l.forEach((t, i) => g.fillRect(i * step, H - Math.max(2, (t / top) * H), step * 0.66, H));
    const med = [...l].sort((x, y) => x - y)[l.length >> 1];
    b.textContent = med.toFixed(med < 10 ? 1 : 0) + ' ms';
    s.style.color = cs.color;
    s.textContent = `Middle value of your last ${l.length} edits, tallest bar ${ms(Math.max(...l))}. A screen refresh at 120 Hz takes 8.3 ms.`;
  };
  meters.add(draw);
  setTimeout(draw, 50);
  return el;
});

// Measured while this page was being built; replaced as soon as the reader runs it.
const sample = {
  n: 11723,
  words: 562490,
  blooddocs: { open: 34.3, type: 0.6, bold: 7.1, undo: 6.1, save: 36.9 },
  tiptap: { open: 2020, type: 9.4, bold: 8892, undo: 6944, save: 44.1 },
};
let book;
const getBook = () => (book ??= fetch(new URL('./war-and-peace.txt', import.meta.url)).then((r) => r.text()));
const raceBlock = once(() => {
  const rows = {};
  const sel = choice({ id: 'race-size', 'aria-label': 'Document size' }, [
    [1000, 'First 1,000 blocks of War and Peace'],
    [4000, 'First 4,000 blocks', true],
    [99999, 'All 11,723 blocks (page stalls while Tiptap works)'],
  ]);
  const go = h('button', { className: 'go main', id: 'race-go' }, 'Run it here');
  const note = h('p');
  const list = h('div');
  const el = h('div', { className: 'race' }, h('div', { className: 'ctl' }, go, sel), list, note);
  for (const [k, name] of JOBS) {
    const bar = (cls, label) => {
      const i = h('i');
      const t = h('span');
      return [h('div', { className: 'bar ' + cls }, label, h('div', {}, i, t)), i, t];
    };
    const [a, ai, at] = bar('r', 'Blood Docs');
    const [b, bi, bt] = bar('t', 'Tiptap');
    const by = h('strong');
    list.append(h('div', { className: 'job' }, h('div', {}, h('b', {}, name), a, b), by));
    rows[k] = { blooddocs: [ai, at], tiptap: [bi, bt], by, v: {} };
  }
  const show = (w, k, t) => {
    const r = rows[k];
    if (t === null) r.v = {};
    else r.v[w] = t;
    const top = Math.max(...Object.values(r.v), 0.01);
    for (const x of ['blooddocs', 'tiptap']) {
      r[x][0].style.width = x in r.v ? `max(2px, ${(r.v[x] / top) * 100}%)` : '0';
      r[x][1].textContent = x in r.v ? ms(r.v[x]) : '';
    }
    const f = r.v.tiptap / r.v.blooddocs;
    r.by.textContent = f > 1.05 ? (f < 10 ? f.toFixed(1) : num(Math.round(f))) + '×' : '';
  };
  for (const w of ['blooddocs', 'tiptap']) for (const [k] of JOBS) show(w, k, sample[w][k]);
  note.textContent = `All ${num(sample.n)} blocks, ${num(sample.words)} words, measured in Chrome 159 on a 2-core Linux machine. Tiptap runs with its StarterKit. It keeps every block in the page, and Blood Docs keeps only the ones near the screen, which is most of the difference.`;
  go.onclick = async () => {
    go.disabled = sel.disabled = true;
    go.textContent = 'Running';
    try {
      for (const [k] of JOBS) show('', k, null);
      const md = (await getBook()).split('\n\n').slice(0, +sel.value).join('\n\n');
      const host = h('div', { className: 'race-track' }, h('div', { className: 'race-box' }));
      document.body.append(host);
      const e = new Editor({ element: host.firstChild, engine, content: md });
      const json = e.getJSON();
      const { blocks, words } = e.state;
      e.destroy();
      host.remove();
      const r = await race({ engine, json, tell: show });
      note.textContent = `${num(blocks)} blocks, ${num(words)} words, measured just now in this browser. Both wrote ${r.blooddocs.html === r.tiptap.html ? 'the same HTML' : 'HTML'}, ${num(r.blooddocs.html)} characters long.`;
    } catch (e) {
      note.textContent = 'The race stopped: ' + e.message;
    }
    go.disabled = sel.disabled = false;
    go.textContent = 'Run it again';
  };
  return el;
});

// ── the editor and the document on it ─────────────────────────────────────────────────────

let ed;
let side = null;
let act;
/** The page on screen: the guide, the book, or the id of a page someone made. */
let page = '';
let baseV = 0;
/** The model. The page gets one from claude.ai, from `server.js`, or from its reader. */
const hosted = !!window.claude?.use;
const home = window.blooddocsHome ?? {};
const own = () => {
  const m = models.saved();
  return m
    ? models.make(m)
    : home.model
      ? models.make({ url: new URL(home.claude ? 'ai/messages' : 'ai', location.href).href, model: home.model })
      : null;
};
let ai = hosted ? null : own();
/** Takes a page off its own server too. */
const erase = async (id) => {
  const r = await fetch(new URL('live/' + id, location.href), { method: 'DELETE' });
  if (!r.ok) throw new Error('The server kept its copy');
};
const pickModel = () =>
  hosted
    ? toast('AI is not available in this view')
    : models.choose(h, () => {
        ai = own();
        toast(ai ? `${ai.label} is ready` : 'The model was removed');
        ui();
      });
let assets = null;
let files = null;
let voice = null;
const keeper = new Store();
const built = (md) => {
  const d = new Doc(engine, GUIDE_AUTHOR);
  d.tick(GUIDE_TIME);
  d.markdown(md);
  return d.since(0);
};
const guideBytes = built(guide);
const GUIDE = 'guide-' + [...guide].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
const BOOK = 'war-and-peace';
const PLAY = 'play';
const SITE = 'https://vajbratya.github.io/blooddocs/';
/** As much of a text as goes into an address. */
const short = (t) => (t.length > 5000 ? t.slice(0, 5000).replace(/\s+\S*$/, '') : t);
let game = null;
let DOCS = 'docs';
let docsBytes;
let bookBytes;
const katex = () => {
  const css = 'https://cdn.jsdelivr.net/npm/katex@0.16.25/dist/katex.min.css';
  document.head.append(
    h('link', {
      rel: 'stylesheet',
      href: css,
      crossOrigin: 'anonymous',
      integrity: 'sha384-WcoG4HRXMzYzfCgiyfrySxx90XSl2rxY5mnVY5TwtWE6KLrArNKn0T/mOgNL0Mmi',
    }),
  );
  return new Promise((ok, no) =>
    document.head.append(
      h('script', {
        src: css.replace('.css', '.js'),
        crossOrigin: 'anonymous',
        integrity: 'sha384-J+9dG2KMoiR9hqcFao0IBLwxt6zpcyN68IgwzsCSkbreXUjmNVRhPFTssqdSGjwQ',
        onload: () => ok(window.katex),
        onerror: no,
      }),
    ),
  );
};

const mermaid = () => import('https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs');
/** What the editor can do on top of the library. A copy that is only printed needs less. */
const dress = (paper) => [
  ...(paper ? [] : [comments({ me: people.id }), columns(), completion({ model: () => ai }), pages()]),
  notes({ edit: (n, e) => footnote(e, n) }),
  variables(),
  ruby(),
  pagebreak(),
  media(),
  charts(),
  diagrams(mermaid),
  board(),
  math(katex),
  {
    embeds: { speed, race: raceBlock, run: (data) => runBlock(data), ...living(() => ai).embeds },
    atoms: {
      mention: (el, v) => {
        const [label, id] = v.split('|');
        el.textContent = '@' + ((id && people.names.get(id)) || label || 'Someone');
      },
    },
    keys: {
      'Mod-f': () => find.open(),
      'Mod-k': (e) => (e.state.empty ? false : bubble.link()),
      'Mod-s': () => toast($('#saved').textContent || 'Every edit is saved as you type'),
      'Mod-Alt-m': (e) => (e.state.empty ? false : bubble.note()),
      'Mod-j': () => bubble.ask(),
    },
    commands: {
      imageFile: async (e, f) => {
        // The artifact stores pictures itself when this person may add files. Otherwise the picture goes in the text.
        if (assets)
          try {
            return e.exec('image', (await assets.upload(f)).url);
          } catch (x) {
            toast(x.message ?? 'The picture could not be stored');
            if (x.code === 'unsupported_type') return;
          }
        const r = new FileReader();
        r.onload = () => e.exec('image', r.result);
        r.readAsDataURL(f);
      },
    },
  },
];
const make = (el, doc, cls) => {
  el.textContent = '';
  el.className = '';
  const e = new Editor({ element: el, engine, doc, placeholder: 'Write, or press / for blocks', extensions: dress() });
  e.tip = 'Press / for blocks';
  if (cls) el.classList.add(...cls.split(' '));
  e.color = (id) => who(id).color;
  e.printing = () => dress(true);
  e.on('select', () => ui());
  e.on('change', () => changed(e));
  e.on('timed', (t) => {
    // Asking for the height makes the browser finish the layout now, so that the number has it too.
    const t0 = performance.now();
    void el.scrollHeight;
    t += performance.now() - t0;
    speeds.push(t);
    if (speeds.length > 400) speeds.shift();
    lastT = t;
  });
  e.on('focus', () => {
    act = e;
  });
  e.on('recovered', () => toast('The engine stopped and was restarted with your text'));
  e.on('past', () => el.classList.toggle('past', e.past != null));
  if (el.id === 'main') e.on('draw', () => e === ed && mark());
  e.on('failed', (x) => toast(x.message ?? 'The model did not answer'));
  e.on('comment', (c) => {
    act = e;
    thread.open(c);
  });
  e.on('atom', (a) => {
    act = e;
    formula(e, a);
    objects(e, a);
  });
  // The document itself says which person each of its authors is.
  const off = e.on('ops', () => {
    off();
    if (people.id) setTimeout(() => e.run((d) => d.put('u:' + d.author, people.id), { focus: false, reveal: false }));
  });
  handle(e);
  return e;
};
let lastT = null;

const newAuthor = () => {
  const id = 1000 + Math.floor(Math.random() * 0xffff0000);
  mine.add(id);
  store.set('mine', JSON.stringify([...mine].slice(-200)));
  return id;
};
const open = async (id, content) => {
  closeAll();
  thread.close();
  writers.stop();
  time.close();
  review.close();
  if (side) branch.drop();
  keeper.close();
  net.stop();
  ed?.destroy();
  page = id;
  const doc = new Doc(engine, newAuthor());
  let cls = '';
  if (id === GUIDE) {
    doc.apply(guideBytes);
    cls = 'guide front';
  } else if (id === DOCS) {
    if (!docsBytes) {
      const md = await fetch(new URL('./docs.md', import.meta.url)).then((r) => r.text());
      if (page !== id) return;
      docsBytes = built(md);
      // A new text of the docs starts a page of its own, so that edits to an older one do not land in it.
      id = page = DOCS = 'docs-' + [...md].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
    }
    doc.apply(docsBytes);
    cls = 'guide docs';
  } else if (id === BOOK) {
    toast('Opening 562,000 words');
    bookBytes ??= built(await getBook());
    if (page !== id) return;
    const t = performance.now();
    doc.apply(bookBytes);
    toast(`Opened 562,000 words in ${ms(performance.now() - t)}`);
    cls = 'book';
  } else if (id === PLAY) cls = 'war';
  const base = doc.have();
  baseV = doc.state().versions;
  const kept = id !== PLAY && keeper.saved(id);
  if (kept)
    try {
      doc.apply(kept);
    } catch {}
  ed = act = make($('#main'), doc, cls);
  if (id === PLAY);
  else if (typeof content === 'function') content(ed);
  else if (content) ed.setContent(content);
  if (id === PLAY) {
    // The game is a document that nobody keeps: every frame of it is an edit.
    const e = ed;
    store.set('last', id);
    const own = typeof content === 'string' ? content.trim() : '';
    $('#saved').textContent = '';
    const { play, pack } = await import('./war.js');
    const at = own ? `${PLAY}=${await pack(short(own))}` : PLAY;
    if (ed !== e) return;
    try {
      history.replaceState(null, '', '#' + at);
    } catch {}
    game = await play(e, {
      host: $('#desk'),
      own,
      more: (result) =>
        [
          ...(result
            ? [
                [
                  'Post it',
                  () =>
                    window.open(
                      'https://x.com/intent/post?' + new URLSearchParams({ text: result, url: SITE + '#' + at }),
                      '_blank',
                      'noopener',
                    ),
                ],
                ['Copy it', () => copy(`${result} ${SITE}#${at}`, 'Result')],
              ]
            : []),
          own ? ['Copy a link to this battle', () => copy(SITE + '#' + at, 'Link')] : null,
          [own ? 'Another text' : 'Play your own text', () => ownWar()],
        ].filter(Boolean),
      tell: (t) => ($('#speed').textContent = t),
      left: () => toast('The game stopped. Open the page again to go on.'),
    });
    baseV = e.gone ? 0 : 1;
    toc();
    return ui();
  }
  const mineToo = id !== GUIDE && id !== BOOK && id !== DOCS;
  ed.on('save', () => {
    if (mineToo && ed.doc.state().versions) keeper.note(id, titleOf());
  });
  $('#saved').textContent = '';
  keeper.open(id, ed, base);
  if (home.live) {
    // On its own server, everyone who opens the same address writes in the same document.
    linked?.();
    linked =
      id === BOOK
        ? null
        : sync(ed, new URL('live/' + id, location.href).href.replace(/^http/, 'ws'), {
            name: 'Guest',
            color: tint(me),
          });
  } else if (ready) net.start(ed, id, self, face);
  if (mineToo) {
    try {
      history.replaceState(null, '', '#' + id);
    } catch {}
    ed.focus();
  } else
    try {
      history.replaceState(null, '', location.pathname + location.search + (id === DOCS ? '#docs' : ''));
    } catch {}
  store.set('last', id);
  toc();
  ui();
  changed(ed);
  // The cover comes to life when the page is there.
  if (id === GUIDE) import('./cover.js').then((m) => page === id && m.cover(ed)).catch(() => {});
};
/** From the cover into the game: the picture on it comes closer until you are in it. */
const toWar = () => {
  const c = $('.cover');
  if (!c || matchMedia('(prefers-reduced-motion: reduce)').matches) return open(PLAY);
  const a = c.getBoundingClientRect();
  const d = $('#desk').getBoundingClientRect();
  const last = h('canvas', { width: c.width, height: c.height });
  last.getContext('2d').drawImage(c, 0, 0);
  last.style.cssText = `left:${a.left - d.left}px;top:${a.top - d.top}px;width:${a.width}px;height:${a.height}px`;
  const leap = h('div', { className: 'leap', 'aria-hidden': 'true' }, last);
  leap.style.cssText = `left:${d.left}px;top:${d.top}px;width:${d.width}px;height:${d.height}px`;
  document.body.append(leap);
  open(PLAY);
  const o = { duration: 850, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' };
  last.animate([{ transform: 'none' }, { transform: 'scale(4.2)' }], o);
  leap.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], o).finished.then(
    () => leap.remove(),
    () => leap.remove(),
  );
};
/** An example for those who review documents, as a page of the reader. */
const CONTRACT = 'p-contract';
const toContract = () => import('./contract.js').then((m) => open(CONTRACT, m.contract));
const titleOf = () => {
  for (let id = 0, i = 0; id !== null && i < 20; id = ed.doc.next(id), i++) {
    const t = ed.doc
      .text(id)
      .replace(/[\x00-\x1f\ufffc]/g, ' ')
      .trim();
    if (t) return t.slice(0, 80);
  }
  return 'Untitled';
};
keeper.tell = (t) => {
  $('#saved').textContent = t;
};
let ready = false;
let linked = null;
/** What the others see of this reader, and how this reader sees one of them. */
const self = () => ({ u: people.id ?? undefined });
let peersNow = [];
const face = (p) => {
  if (p === null) {
    peersNow = net.all ?? [];
    return legend();
  }
  const u = typeof p.presence?.u === 'string' ? p.presence.u : null;
  return { name: p.isMe || (u && u === people.id) ? 'You, elsewhere' : people.name(u), color: tint(u ?? p.peer) };
};

// ── bar ───────────────────────────────────────────────────────────────────────────────────

const names = {
  paragraph: 'Text',
  heading1: 'Title',
  heading2: 'Heading',
  heading3: 'Subheading',
  bullet: 'Bulleted list',
  number: 'Numbered list',
  todo: 'To-do',
  quote: 'Quote',
  callout: 'Note',
  toggle: 'Toggle',
  code: 'Code',
  row: 'Table',
};
const run = (f) => () => {
  if (act.past != null) return;
  f(act);
  if (document.activeElement !== act.root && !document.activeElement?.closest?.('#pops')) act.showCaret();
};
const pick = choice(
  {
    id: 'kind',
    'aria-label': 'Block type',
    onchange: () => {
      act.exec('type', pick.value);
      act.showCaret();
    },
  },
  Object.entries(names).filter(([k]) => k !== 'row'),
);
const btn = (icon, label, f, key) => {
  const b = h(
    'button',
    {
      type: 'button',
      title: label + (key ? ' ' + kb(key) : ''),
      'aria-label': label,
      onmousedown: (e) => e.preventDefault(),
      onclick: run(f),
    },
    ic(icon),
  );
  return b;
};
const marks = {
  bold: btn('bold', 'Bold', (e) => e.exec('toggle', 'bold'), 'Ctrl B'),
  italic: btn('italic', 'Italic', (e) => e.exec('toggle', 'italic'), 'Ctrl I'),
  underline: btn('underline', 'Underline', (e) => e.exec('toggle', 'underline'), 'Ctrl U'),
  strike: btn('strike', 'Strikethrough', (e) => e.exec('toggle', 'strike'), 'Ctrl Shift S'),
  code: btn('code', 'Inline code', (e) => e.exec('toggle', 'code'), 'Ctrl E'),
  highlight: btn('highlight', 'Highlight', (e) => e.exec('toggle', 'highlight'), 'Ctrl Shift H'),
};
const kinds = {
  bullet: btn('bullet', 'Bulleted list', (e) => e.exec('type', 'bullet'), 'Ctrl Shift 8'),
  number: btn('number', 'Numbered list', (e) => e.exec('type', 'number'), 'Ctrl Shift 7'),
  todo: btn('todo', 'To-do list', (e) => e.exec('type', 'todo'), 'Ctrl Shift 9'),
  quote: btn('quote', 'Quote', (e) => e.exec('type', 'quote')),
};
const undoB = btn('undo', 'Undo', (e) => e.exec('undo'), 'Ctrl Z');
const redoB = btn('redo', 'Redo', (e) => e.exec('redo'), 'Ctrl Shift Z');
const pop = (icon, label, items) =>
  h(
    'button',
    {
      type: 'button',
      title: label,
      'aria-label': label,
      'aria-haspopup': 'menu',
      onmousedown: (e) => e.preventDefault(),
      onclick: (e) => {
        const l = act.past == null && items();
        if (l?.length) menu(e.currentTarget, l);
      },
    },
    ic(icon),
  );
const inks = ['No colour', 'Red', 'Blue', 'Green', 'Purple', 'Brown', 'Grey'];
const colorB = pop('color', 'Color, size and font', () => [
  ...inks.map((n, i) => [i ? h('i', { className: 'ink rb-ink' + i }, 'A') : 'x', n, () => act.exec('set', 'color', i)]),
  null,
  ...[
    ['Small', 1],
    ['Normal size', 0],
    ['Large', 2],
    ['Largest', 3],
  ].map(([n, i]) => ['text', n, () => act.exec('set', 'size', i)]),
  null,
  ...FONTS.map(([n, css], i) => [
    h('i', { className: 'ink', style: `font-family:${css};font-weight:500` }, 'Aa'),
    i ? n : 'Default font',
    () => act.exec('set', 'font', i),
  ]),
  null,
  ['text', 'Superscript', () => act.exec('toggle', 'script', 1)],
  ['text', 'Subscript', () => act.exec('toggle', 'script', 2)],
]);
const alignB = pop('left', 'Alignment', () => [
  ['left', 'Left', () => act.exec('align', 0), kb('Ctrl Shift L')],
  ['center', 'Centre', () => act.exec('align', 1), kb('Ctrl Shift E')],
  ['right', 'Right', () => act.exec('align', 2), kb('Ctrl Shift R')],
  ['justify', 'Justified', () => act.exec('align', 3), kb('Ctrl Shift J')],
]);
const tableB = pop('table', 'Table', () => {
  const t = table.at(act);
  if (!t) return (act.exec('table'), act.showCaret(), []);
  const many = t.r1 !== t.r2 || t.c1 !== t.c2;
  const one = t.rows[t.r1].data.m.get(t.c1);
  return [
    ['plus', 'Add a row below', () => act.exec('rowBelow')],
    ['colplus', 'Add a column', () => act.exec('column', 1)],
    many
      ? ['table', 'Merge the selected cells', () => act.exec('mergeCells')]
      : one
        ? ['table', 'Split this cell', () => act.exec('splitCell')]
        : null,
    ['h1', t.rows[0].data.n ? 'Use a header row' : 'No header row', () => act.exec('headerRow')],
    null,
    ['trash', t.r1 === t.r2 ? 'Delete this row' : 'Delete these rows', () => act.exec('removeRow')],
    ['colminus', t.c1 === t.c2 ? 'Delete this column' : 'Delete these columns', () => act.exec('column', -1)],
    ['trash', 'Delete the table', () => act.exec('removeTable')],
  ];
});
const micB = h(
  'button',
  {
    type: 'button',
    id: 'mic',
    title: 'Dictate',
    'aria-label': 'Dictate',
    'aria-pressed': false,
    hidden: true,
    onmousedown: (e) => e.preventDefault(),
    onclick: () => dictate.toggle(),
  },
  ic('mic'),
);
const file = h('input', {
  type: 'file',
  accept: 'image/*',
  id: 'pic',
  hidden: true,
  onchange: () => {
    if (file.files[0]) act.exec('imageFile', file.files[0]);
    file.value = '';
  },
});
$('#tools').append(
  undoB,
  redoB,
  h('i'),
  pick,
  h('i'),
  ...Object.values(marks),
  btn('link', 'Link', () => bubble.link(), 'Ctrl K'),
  colorB,
  h('i'),
  alignB,
  ...Object.values(kinds),
  tableB,
  btn('image', 'Image', () => file.click()),
  micB,
  file,
);

const paper = h('input', {
  type: 'file',
  accept: '.docx,.md,.markdown,.txt,.html,.htm,.json',
  id: 'paper',
  hidden: true,
  onchange: () => {
    if (paper.files[0]) bringIn(paper.files[0]);
    paper.value = '';
  },
});
$('#tools').append(paper);
/** What a file holds, as content for an editor. */
const contentOf = async (f) => {
  const x = f.name.split('.').pop().toLowerCase();
  if (x === 'docx') return (await import('./docx.js')).fromDocx(new Uint8Array(await f.arrayBuffer()));
  const t = await f.text();
  if (x === 'json') return JSON.parse(t);
  if (x === 'txt')
    return {
      type: 'doc',
      content: t.split(/\r?\n/).map((l) => ({ type: 'paragraph', content: l ? [{ type: 'text', text: l }] : [] })),
    };
  return /^html?$/.test(x) && !/^\s*</.test(t) ? '<p>' + t : t;
};
/** Opens a file from the reader's computer as a new page. Tracked changes of Word come in as suggestions. */
const bringIn = async (f) => {
  try {
    const c = await contentOf(f);
    const { load } = await import('./compare.js');
    const t = performance.now();
    await open(newId(), (e) => (typeof c === 'string' ? e.setContent(c) : load(e, c)));
    review.look();
    toast(`Opened ${num(ed.state.words)} words in ${ms(performance.now() - t)}`);
  } catch (e) {
    toast(e.message ?? 'This file could not be read');
  }
};
const newId = () => 'p-' + Math.random().toString(36).slice(2, 11);
const download = async (kind) => {
  const name =
    titleOf()
      .replace(/[^\p{L}\p{N} _.-]+/gu, '')
      .trim()
      .slice(0, 60) || 'Untitled';
  let data;
  if (kind === 'docx' || kind === 'odt' || kind === 'epub') {
    const m = await import(kind === 'docx' ? './docx.js' : './convert.js');
    const f = { docx: m.toDocx, odt: m.toOdt, epub: m.toEpub }[kind];
    const json = JSON.parse(JSON.stringify(act.getJSON({ changes: true })), (k, x) => {
      if ((x?.type === 'insertion' || x?.type === 'deletion') && x.attrs) {
        const u = x.attrs.author;
        x.attrs.author = !u ? 'Author' : /^u_/.test(u) ? people.name(u) : u;
      }
      return x;
    });
    data = new Blob([await f(json, { page: act.pages.now, vars: act.variables.values, title: titleOf() })]);
  } else
    data =
      kind === 'md'
        ? act.getMarkdown()
        : kind === 'json'
          ? JSON.stringify(act.getJSON(), null, 2)
          : `<!DOCTYPE html>\n<meta charset="utf-8">\n<title>${name}</title>\n${act.getHTML()}`;
  if (files) {
    try {
      await files.save({ filename: name + '.' + kind, data });
      toast('Saved ' + name + '.' + kind);
    } catch (e) {
      if (e.code !== 'declined') toast(e.message ?? 'The file could not be saved');
    }
    return;
  }
  const a = h('a', {
    href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data])),
    download: name + '.' + kind,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
const acts = {
  Play: () => toWar(),
  Open: () => {
    const own = [...keeper.pages].sort((a, b) => b[1].at - a[1].at).slice(0, 12);
    const old = store.keys().filter((k) => k.startsWith('doc.'));
    menu(
      acts.at,
      [
        ['plus', 'New page', () => open(newId())],
        ['open', 'Open a file', () => paper.click(), 'Word, Markdown, HTML'],
        null,
        ...own.map(([id, x]) => ['page', x.title, () => open(id), id === page ? 'open now' : '']),
        own.length ? null : undefined,
        ['quote', 'The guide', () => open(GUIDE)],
        ['book', 'The docs', () => open(DOCS)],
        ['text', 'War and Peace', () => open(BOOK), '562,000 words'],
        ['page', 'A contract with changes', () => toContract(), 'From the other side'],
        ['play', 'The war part', () => open(PLAY), 'A game in the text'],
        ...(page === PLAY
          ? []
          : [['play', 'Play this page', () => open(PLAY, textOf(act)), 'Its letters are the screen']]),
        ...old.map((k) => [
          'page',
          'Your older copy of the guide',
          () => {
            const d = new Doc(engine, newAuthor());
            try {
              d.apply(un64(store.get(k)));
            } catch {}
            open(newId(), d.export('markdown'));
          },
        ]),
        null,
        page === GUIDE || page === DOCS
          ? [
              'undo',
              'Take my changes out of this page',
              () => {
                ed.restore(baseV);
                toast('Back to its first text. Undo returns yours.');
              },
            ]
          : page === BOOK || page === PLAY
            ? undefined
            : [
                'trash',
                'Delete this page',
                () => {
                  const [id, t] = [page, titleOf()];
                  menu(actB.Open, [
                    [
                      'trash',
                      'Delete “' + t.slice(0, 24) + '” for good',
                      () => {
                        open(GUIDE);
                        Promise.all([keeper.remove(id), home.live && erase(id)]).then(
                          () => toast('Deleted'),
                          () => toast('Deleted here. The shared copy could not be reached.'),
                        );
                      },
                    ],
                    ['x', 'Keep it', () => {}],
                  ]);
                },
              ],
      ].filter((x) => x !== undefined),
    );
  },
  Docs: () => open(DOCS),
  Versions: () => time.toggle(),
  Branch: () => branch.toggle(),
  Authors: () => authors(),
  More: () => {
    const n = act.comments.list().filter((c) => !c.done);
    menu(
      acts.at,
      [
        [
          'pen',
          'Ask AI',
          () => {
            act.showCaret(true);
            bubble.ask();
          },
          kb('Ctrl J'),
        ],
        ai
          ? [
              'pen',
              'Continue my sentence',
              () => {
                act.showCaret(true);
                act.exec('complete');
              },
              kb('Alt Enter'),
            ]
          : undefined,
        hosted ? undefined : ['gauge', 'AI model', () => pickModel(), ai?.label ?? 'None yet'],
        ['gauge', 'Find and replace', () => find.open(), kb('Ctrl F')],
        [
          'note',
          'Comments',
          () =>
            n.length
              ? menu(
                  acts.at ?? actB.More,
                  n
                    .slice(0, 40)
                    .map((c) => [
                      'note',
                      act.comments.quote(c).slice(0, 26) || 'Deleted words',
                      () => thread.open(c),
                      people.name(c.messages[0]?.by),
                    ]),
                )
              : toast('Select some words and choose Comment to start one'),
          String(n.length),
        ],
        [
          'check',
          act.doc.suggesting ? 'Stop suggesting' : 'Suggest changes',
          () => suggesting(act, !act.doc.suggesting),
        ],
        ['people', 'Authors', () => authors()],
        null,
        ['redo', 'Compare with a file', () => compareWith.click()],
        null,
        ['page', act.pages.on ? 'Leave page view' : 'Page view', () => act.pages.set({ on: !act.pages.on })],
        ['page', 'Page setup', () => pageSetup()],
        ['at', 'Fill in variables', () => fields()],
        [
          'check',
          act.doc.info(0).locked ? 'Unlock the document' : 'Lock all but variables',
          () => lock(act, !act.doc.info(0).locked),
        ],
        [
          'text',
          act.root.classList.contains('rb-marks') ? 'Hide spaces and line ends' : 'Show spaces and line ends',
          () => showMarks(act),
        ],
        null,
        [
          'save',
          'Print or save as PDF',
          () => print(act).catch((e) => toast(e.message ?? 'Printing is not possible here')),
        ],
        ['save', 'Download', () => saveAs()],
        ['copy', 'Copy as Markdown', () => copy(act.getMarkdown(), 'Markdown')],
        ['copy', 'Copy as HTML', () => copy(act.getHTML(), 'HTML')],
      ].filter((x) => x !== undefined),
    );
  },
};
const saveAs = () =>
  menu(acts.at, [
    ['save', 'Word', () => download('docx'), '.docx'],
    ['save', 'OpenDocument', () => download('odt'), '.odt'],
    ['save', 'EPUB', () => download('epub'), '.epub'],
    ['save', 'Markdown', () => download('md'), '.md'],
    ['save', 'HTML', () => download('html'), '.html'],
    ['save', 'Tiptap JSON', () => download('json'), '.json'],
  ]);
/** Dots for spaces and a sign at the end of every block. */
const showMarks = (e) => {
  const on = e.root.classList.toggle('rb-marks');
  e.unmarked?.();
  e.unmarked = null;
  const set = painted('rb-space');
  if (!on || !set) return set?.clear();
  const draw = () => {
    set.clear();
    for (const v of e.shown)
      for (const m of v.text?.matchAll(/[ \u00a0]+/g) ?? []) {
        const r = e.rangeIn(v, m.index, m.index + m[0].length);
        if (r) set.add(r);
      }
  };
  draw();
  e.unmarked = e.on('draw', draw);
};
acts.Menu = () =>
  menu(acts.at, [
    ['quote', 'Open', () => acts.Open()],
    ['book', 'Docs', () => acts.Docs()],
    ['redo', side ? 'Discard the branch' : 'Branch', () => acts.Branch()],
    ['people', 'Authors', () => acts.Authors()],
    ['gauge', 'Find, download and more', () => acts.More()],
  ]);
const actB = {};
for (const k of ['Open', 'Play', 'Docs', 'Versions', 'Branch', 'Authors', 'More', 'Menu'])
  $('#acts').append(
    (actB[k] = h(
      'button',
      {
        type: 'button',
        id: 'act-' + k.toLowerCase(),
        onclick: (e) => {
          acts.at = e.currentTarget;
          acts[k]();
        },
      },
      k,
    )),
  );
const mode = choice(
  { id: 'mode', 'aria-label': 'Mode', onchange: () => (suggesting(act, mode.value === 'suggest'), act.showCaret()) },
  [
    ['write', 'Editing'],
    ['suggest', 'Suggesting'],
  ],
);
$('#tools').append(h('i'), mode);
$('#logo').onclick = () => (page === GUIDE ? (ed.scroller.scrollTop = 0) : open(GUIDE));
const copy = async (s, what) => {
  try {
    await navigator.clipboard.writeText(s);
    toast(what + ' copied');
  } catch {
    toast('This browser did not allow copying');
  }
};

let uiQ = false;
const ui = () => {
  if (uiQ) return;
  uiQ = true;
  requestAnimationFrame(() => {
    uiQ = false;
    if (!act) return;
    const s = act.state;
    const t = TYPES[s.type] ?? 'paragraph';
    for (const k in marks) marks[k].setAttribute('aria-pressed', !!act.doc.markAt(k));
    for (const k in kinds) kinds[k].setAttribute('aria-pressed', t === k);
    if (t in names && t !== 'row') pick.value = t;
    pick.disabled = !(t in names) || t === 'row';
    tableB.setAttribute('aria-pressed', t === 'row');
    colorB.setAttribute(
      'aria-pressed',
      !!(act.doc.markAt('color') || act.doc.markAt('size') || act.doc.markAt('font')),
    );
    undoB.disabled = !s.undos;
    redoB.disabled = !s.redos;
    undoB.style.opacity = s.undos ? 1 : 0.35;
    redoB.style.opacity = s.redos ? 1 : 0.35;
    act.root.querySelector('.at')?.classList.remove('at');
    if (['rule', 'image', 'embed'].includes(t) && s.empty && document.activeElement === act.root)
      act.views.get(s.focus)?.el.classList.add('at');
    mode.value = act.doc.suggesting ? 'suggest' : 'write';
    suggest.look();
    bubble.look();
    $('#count').textContent = s.words === 1 ? '1 word' : `${num(s.words)} words`;
    $('#speed').textContent = lastT === null ? '' : `Last edit took ${ms(lastT)}`;
  });
};
let tocT;
let hitT;
const changed = (e) => {
  for (const f of meters) f();
  if (e === ed)
    tocT ??= setTimeout(() => {
      tocT = null;
      toc();
    }, 200);
  if (e.query) {
    clearTimeout(hitT);
    hitT = setTimeout(() => find.count(e.search(e.query.s, e.query.exact)), 150);
  }
  clearTimeout(byT);
  byT = setTimeout(() => {
    byAuthor = signers(ed.doc);
    adopt();
    if (ed.showAuthors) {
      for (const x of [ed, side])
        if (x) {
          x.gids = null;
          for (const v of x.views.values()) v.ver = -1;
          x.draw();
        }
      legend();
    }
    review.look();
    thread.draw();
  }, 120);
};
let byT;
/** What you wrote before the page was closed can still be undone. */
const adopt = () => {
  const l = ed.doc.have();
  for (let i = 0; i < l.length; i += 2) {
    const u = byAuthor.get('u:' + l[i]);
    if (l[i + 1] && !isAI(u) && (mine.has(l[i]) || (u && u === people.id))) ed.doc.adopt(l[i]);
  }
  if (!ed.state.undos) ed.st = null;
  ui();
};
const toc = () => {
  const box = $('#toc');
  if (!box?.offsetParent) return;
  const a = ed.doc.list('outline');
  const key =
    a.join() +
    a
      .filter((_, i) => i % 2 === 0)
      .slice(0, 60)
      .map((id) => ed.views.get(id)?.text ?? '')
      .join();
  if (toc.key === key) return;
  toc.key = key;
  toc.on = null;
  toc.rows = [];
  toc.of = ed.doc.e;
  let part = null;
  for (let i = 0; i < Math.min(a.length, 1600); i += 2) {
    const id = a[i];
    const t = ed.doc.text(id).trim();
    // The name of the guide is on its cover.
    if (!t || (page === GUIDE && !i)) continue;
    const level = a[i + 1];
    const el = h('button', { className: 'l' + level, type: 'button', onclick: () => jump(id) }, t);
    if (level < 3) part = el;
    toc.rows.push({ id, el, level, part: part ?? el });
  }
  // A long table of contents opens only the part that is on screen.
  toc.long = toc.rows.length > 30;
  box.replaceChildren(...toc.rows.map((r) => r.el));
  mark();
};
toc.rows = [];
/** Puts a heading at the top of the screen. */
const jump = (id) => {
  const to = () => {
    const el = ed.views.get(id)?.el;
    const pad = el ? parseFloat(getComputedStyle(el).paddingTop) : 0;
    ed.scroller.scrollTop = ed.doc.top(id) + (ed.padTop ?? 0) + pad - 30;
    ed.draw();
  };
  to();
  to();
};
/** Marks the heading that the reader is under. */
const mark = () => {
  const { rows } = toc;
  // The headings belong to one document, and another one may be on screen before they are listed again.
  if (!rows.length || toc.of !== ed.doc.e || !$('#toc').offsetParent) return;
  const y = ed.scroller.scrollTop + 90 - (ed.padTop ?? 0);
  // The cover of the guide has the whole width, and the contents come after it.
  $('#toc').classList.toggle('away', page === GUIDE && y < ed.doc.top(rows[0].id));
  let lo = 0;
  let hi = rows.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (ed.doc.top(rows[m].id) <= y) lo = m;
    else hi = m - 1;
  }
  const now = rows[lo];
  if (toc.on === now) return;
  toc.on?.el.classList.remove('on');
  toc.on?.el.removeAttribute('aria-current');
  toc.on = now;
  now.el.classList.add('on');
  now.el.setAttribute('aria-current', 'true');
  if (toc.long) for (const r of rows) r.el.hidden = r.level > 2 && r.part !== now.part;
  const box = $('#toc');
  const top = now.el.offsetTop;
  if (top < box.scrollTop + 40) box.scrollTop = top - 80;
  else if (top > box.scrollTop + box.clientHeight - 80) box.scrollTop = top - box.clientHeight + 160;
};
new ResizeObserver(() => {
  toc.key = null;
  if (ed) toc();
}).observe(document.body);

// ── menus ─────────────────────────────────────────────────────────────────────────────────

const pops = $('#pops');
let shut = null;
const closeAll = () => {
  shut?.();
  suggest.close();
  bubble.hide();
};
const near = (el, r, up) => {
  const w = el.offsetWidth;
  const H = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  const below = r.bottom + 6;
  el.style.top =
    (up && r.top - H - 8 > 4 ? r.top - H - 8 : below + H > innerHeight - 8 ? Math.max(8, r.top - H - 6) : below) + 'px';
};
const menu = (at, items) => {
  shut?.();
  const m = h(
    'div',
    { className: 'menu', role: 'menu' },
    items.map((x) =>
      x
        ? h(
            'button',
            {
              type: 'button',
              role: 'menuitem',
              onmousedown: (e) => e.preventDefault(),
              onclick: () => {
                shut?.();
                x[2]();
              },
            },
            typeof x[0] === 'string' ? ic(x[0]) : x[0],
            h('span', {}, x[1]),
            x[3] ? h('small', {}, x[3]) : null,
          )
        : h('hr'),
    ),
  );
  pops.append(m);
  near(m, at.getBoundingClientRect());
  m.addEventListener('keydown', (e) => {
    const l = [...m.querySelectorAll('button')];
    const i = l.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1 + l.length, Home: 0, End: l.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      l[to % l.length].focus();
    }
  });
  if (!at.closest?.('.rb-over')) m.querySelector('button')?.focus({ focusVisible: false });
  const off = (e) => {
    if (e.type === 'keydown' ? e.key === 'Escape' : !m.contains(e.target)) shut?.();
  };
  shut = () => {
    m.remove();
    document.removeEventListener('pointerdown', off, true);
    document.removeEventListener('keydown', off, true);
    shut = null;
  };
  setTimeout(() => {
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', off, true);
  });
};

const blocks = [
  ['pen', 'Ask AI', '', () => bubble.ask(), 'ai generate write'],
  ['text', 'Text', 'p', (e) => e.exec('type', 'paragraph'), 'plain paragraph'],
  ['h1', 'Title', '#', (e) => e.exec('type', 'heading1'), 'heading 1'],
  ['h2', 'Heading', '##', (e) => e.exec('type', 'heading2'), 'heading 2'],
  ['h3', 'Subheading', '###', (e) => e.exec('type', 'heading3'), 'heading 3'],
  ['bullet', 'Bulleted list', '-', (e) => e.exec('type', 'bullet'), 'ul'],
  ['number', 'Numbered list', '1.', (e) => e.exec('type', 'number'), 'ol'],
  ['todo', 'To-do list', '[]', (e) => e.exec('type', 'todo'), 'task check'],
  ['toggle', 'Toggle', '+', (e) => e.exec('type', 'toggle'), 'fold details collapse'],
  ['quote', 'Quote', '>', (e) => e.exec('type', 'quote'), ''],
  ['callout', 'Note', '!', (e) => e.exec('type', 'callout'), 'callout'],
  ['block', 'Code', '```', (e) => e.exec('type', 'code', 'js'), ''],
  ['table', 'Table', '', (e) => e.exec('table'), 'grid'],
  ['image', 'Image', '', () => file.click(), 'picture photo'],
  [
    'math',
    'Formula',
    '$x$',
    (e) => {
      e.exec('embed', { kind: 'math', tex: '' });
      setTimeout(() => [...document.querySelectorAll('.rb-math textarea')].find((t) => !t.value)?.focus(), 60);
    },
    'math equation latex tex',
  ],
  ['rule', 'Divider', '---', (e) => e.exec('rule'), 'line hr'],
  ['note', 'Footnote', '^[ ]', (e) => footnote(e, e.notes.add(' ')), 'footnote endnote reference'],
  ['at', 'Variable', '{{ }}', () => variable(), 'field slot placeholder template'],
  ['gauge', 'Chart', '', (e) => e.exec('chart'), 'bar line pie graph'],
  ['redo', 'Diagram', '', (e) => e.exec('diagram'), 'mermaid flowchart sequence'],
  ['pen', 'Whiteboard', '', (e) => e.exec('board'), 'draw sticky notes canvas'],
  ['image', 'Video or audio', '', () => player1(), 'youtube vimeo twitch spotify embed media'],
  ['page', 'Page break', '', (e) => e.exec('pagebreak'), 'paper'],
  ...Object.entries({
    a: 'a, b, c',
    A: 'A, B, C',
    i: 'i, ii, iii',
    I: 'I, II, III',
    '01': '01, 02, 03',
    word: 'one, two',
    symbol: '*, †, ‡',
  }).map(([k, n]) => [
    'number',
    'List ' + n,
    '',
    (e) => {
      if (e.state.type !== 5) e.exec('type', 'number');
      e.exec('count', k);
    },
    'numbered roman letters',
  ]),
  ['gauge', 'Speed meter', '', (e) => e.exec('embed', { kind: 'speed' }), ''],
];
/** The menus that open while you type: `/` for blocks, `@` for people, `:` for emoji. */
const lists = [
  {
    re: /(?:^|\s)(\/([\w ]{0,18}))$/,
    label: 'Blocks',
    items: (q) => {
      const k = q.toLowerCase().replace(/\W/g, '');
      return blocks
        .filter((b) => (b[1] + b[4]).toLowerCase().replace(/\W/g, '').includes(k))
        .map((b) => ({ icon: ic(b[0]), text: b[1], hint: b[2], take: (e) => b[3](e) }));
    },
  },
  {
    re: /(?:^|\s)(@([\p{L}\p{N}._-]{0,20}(?: [\p{L}\p{N}._-]{0,20})?))$/u,
    label: 'People',
    items: (q) => {
      const out = [];
      const put = (label, id) => (e) => {
        e.exec('object', 'mention', label.replace(/\|/g, ' ') + (id ? '|' + id : ''));
        e.run((d) => d.insert(' '));
      };
      for (const x of found(q)) out.push({ icon: ic('people'), text: x.name, hint: '', take: put(x.name, x.id) });
      if (q && !out.some((x) => x.text.toLowerCase() === q.toLowerCase()))
        out.push({ icon: ic('at'), text: 'Mention ' + q, hint: '', take: put(q) });
      const day = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      if ('today date'.includes(q.toLowerCase()))
        out.push({ icon: ic('page'), text: 'Today', hint: day, take: (e) => e.run((d) => d.insert(day)) });
      return out;
    },
  },
  {
    re: /(?:^|\s)(:([a-z][a-z0-9 ]{1,14}))$/,
    label: 'Emoji',
    items: (q) =>
      EMOJI.filter(([w]) => w.split(' ').some((x) => x.startsWith(q)) || w.startsWith(q))
        .slice(0, 9)
        .map(([w, c]) => ({
          icon: h('span', { className: 'emo' }, c),
          text: w,
          hint: '',
          take: (e) => e.run((d) => d.insert(c)),
        })),
  },
];
const hits = new Map();
const found = (q) => {
  if (!people.user?.search) return [];
  if (!hits.has(q)) {
    hits.set(q, []);
    people.user.search(q).then(
      (l) => {
        hits.set(
          q,
          (l ?? []).filter((x) => x.name),
        );
        for (const x of l ?? []) people.names.set(x.id, x.name || '');
        ui();
      },
      () => {},
    );
  }
  return hits.get(q).slice(0, 7);
};
const suggest = {
  el: null,
  look() {
    const s = act.state;
    const v = act.views.get(s.focus);
    let m = null;
    let l = null;
    if (s.empty && v && s.type !== 8 && document.activeElement === act.root && !act.composing && act.past == null) {
      const box = v.boxes ? act.boxAt(v, s.focusOffset).o : 0;
      const before = v.text.slice(box, s.focusOffset);
      l = lists.find((x) => (m = before.match(x.re)));
    }
    if (!m || this.no === s.focus + ':' + (s.focusOffset - m[1].length)) return this.close();
    this.no = null;
    this.at = { id: s.focus, from: s.focusOffset - m[1].length, to: s.focusOffset };
    const list = l.items(m[2]);
    if (!list.length) return this.close();
    if (!this.el) {
      this.el = h('div', { className: 'menu', role: 'listbox' });
      pops.append(this.el);
      this.i = 0;
    }
    this.el.setAttribute('aria-label', l.label);
    if (this.q !== m[1]) this.i = 0;
    this.q = m[1];
    this.list = list;
    this.i = Math.min(this.i, list.length - 1);
    this.el.replaceChildren(
      ...list.map((b, i) =>
        h(
          'button',
          {
            type: 'button',
            role: 'option',
            'aria-selected': i === this.i,
            className: i === this.i ? 'on' : '',
            onmousedown: (e) => {
              e.preventDefault();
              this.take(i);
            },
          },
          b.icon,
          h('span', {}, b.text),
          h('small', {}, b.hint),
        ),
      ),
    );
    this.el.children[this.i].scrollIntoView({ block: 'nearest' });
    near(this.el, act.rect(s.focus, this.at.from + 1));
    act.intercept = (k) => {
      if (k === 'ArrowDown' || k === 'ArrowUp')
        this.i = (this.i + (k === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      else if (k === 'Enter' || k === 'Tab') return (this.take(this.i), true);
      else if (k === 'Escape') return ((this.no = this.at.id + ':' + this.at.from), this.close(), true);
      else return false;
      ui();
      return true;
    };
  },
  take(i) {
    const b = this.list[i];
    const { id, from, to } = this.at;
    this.close();
    act.doc.group(() => {
      act.run((d) => {
        d.select(id, from, id, to);
        d.remove(true);
      });
      b.take(act);
    });
    if (!document.activeElement?.closest?.('#pops')) act.showCaret(true);
    ui();
  },
  close() {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    act.intercept = null;
  },
};

// The editor's keys work with nothing focused too, after a click beside the text for example.
document.addEventListener('keydown', (e) => {
  const at = document.activeElement;
  if (e.defaultPrevented || !act || (at && at !== document.body && !at.matches('button'))) return;
  if (document.querySelector('dialog[open]') || pops.firstChild || !(e.ctrlKey || e.metaKey) || e.key.length > 1)
    return;
  if (!/^[zybiukeh]$/i.test(e.key)) return;
  act.key(e);
  if (e.defaultPrevented) act.showCaret();
});

// The menu follows the text once per frame. A key can come sooner than that, so the ones that the
// menu answers bring it up to date first.
document.addEventListener(
  'keydown',
  (e) => {
    if (act && !e.isComposing && /^(Enter|Tab|Escape|ArrowUp|ArrowDown)$/.test(e.key)) suggest.look();
  },
  true,
);

/** What stands beside a suggestion: who made it, and the two answers. */
const decide = (c) => {
  const p = who(act.authorAt(c.who));
  const cut = (x) => (x.length > 28 ? x.slice(0, 27) + '…' : x).replace(/[\x1e\x1f]/g, ' ');
  const does =
    c.added && c.removed
      ? 'replace “' + cut(c.removed) + '”'
      : c.added
        ? 'add'
        : c.removed
          ? 'delete “' + cut(c.removed) + '”'
          : 'format';
  const b = (label, keep) =>
    h(
      'button',
      {
        type: 'button',
        className: 'ask',
        onmousedown: (e) => {
          e.preventDefault();
          act.run(
            (d) => {
              d.select(c.id, c.from, c.id, c.to);
              d.review(keep);
              d.select(c.id, Math.min(c.from, d.info(c.id).length));
            },
            { reveal: false },
          );
          ui();
          review.look();
        },
      },
      label,
    );
  return [
    h('span', { className: 'by', style: 'color:' + p.color }, p.name + ': ' + does),
    b('Accept', true),
    b('Reject', false),
  ];
};
const suggesting = (e, on) => {
  e.doc.suggest(on);
  if (on && people.id && !e.doc.map('u:').has('u:' + e.doc.side)) e.doc.put('u:' + e.doc.side, people.id);
  byAuthor = signers(ed.doc);
  e.changed();
  ui();
  review.look();
};

const coarse = matchMedia('(pointer: coarse)').matches;
const bubble = {
  el: null,
  look() {
    if (this.busy) return;
    const s = act.state;
    if (s.empty && s.suggested && act.past == null && document.activeElement === act.root && !act.composing) {
      const c = act.doc.changeAt(s.focus, s.focusOffset);
      if (c && !suggest.el) return this.show(decide(c));
    }
    const on =
      !s.empty &&
      document.activeElement === act.root &&
      !this.down &&
      act.past == null &&
      !(s.from === s.to && s.type === 8);
    if (!on) return this.hide();
    this.show([
      ...['bold', 'italic', 'underline', 'strike', 'code', 'highlight'].map((k) => {
        const b = btn(k, k[0].toUpperCase() + k.slice(1), (e) => e.exec('toggle', k));
        b.setAttribute('aria-pressed', !!act.doc.markAt(k));
        return b;
      }),
      btn('link', 'Link', () => this.link(), 'Ctrl K'),
      btn('note', 'Comment', () => this.note(), 'Ctrl Alt M'),
      h(
        'button',
        {
          type: 'button',
          className: 'ask',
          onmousedown: (e) => {
            e.preventDefault();
            this.ask();
          },
        },
        'Ask AI',
      ),
    ]);
  },
  show(kids) {
    if (!this.el) pops.append((this.el = h('div', { className: 'bubble' })));
    this.el.replaceChildren(...kids.filter(Boolean));
    const s = act.state;
    const v = act.views.get(s.from) && act.shown.find((x) => x.id === s.from);
    const box = act.scroller.getBoundingClientRect();
    let r = v ? act.rect(s.from, s.fromOffset) : box;
    if (r.bottom < box.top) r = new DOMRect(box.left + box.width / 2 - 160, box.top + 50, 0, 0);
    if (r.top > box.bottom) return this.hide();
    // A phone puts its own copy and paste menu above the words.
    near(this.el, r, !coarse);
  },
  hide() {
    this.busy = false;
    this.el?.remove();
    this.el = null;
  },
  /** One field in place of the buttons. */
  form(ph, label, value, f, other) {
    this.busy = true;
    const i = h('input', { type: 'text', placeholder: ph, value, 'aria-label': ph, id: 'bubble-in' });
    const fm = h(
      'form',
      {
        onsubmit: (e) => {
          e.preventDefault();
          f(i.value.trim());
        },
      },
      i,
      h('button', { className: 'ask' }, label),
      other ? h('button', { className: 'ask', type: 'button', onclick: () => other[1](i.value.trim()) }, other[0]) : '',
    );
    this.show([fm]);
    i.focus();
    i.onkeydown = (e) => {
      if (e.key === 'Escape') {
        this.hide();
        act.showCaret();
      }
    };
    i.onblur = () =>
      setTimeout(() => {
        if (this.busy && !this.el?.contains(document.activeElement) && !this.wait) this.hide();
      }, 100);
  },
  link() {
    if (act.state.empty) return toast('Select the words to link first');
    const old = act.doc.markAt('link');
    this.form('Paste a link', old ? 'Save' : 'Link', old ? act.doc.string(old) : '', (url) => {
      this.hide();
      act.exec('link', url);
      act.showCaret();
    });
  },
  note() {
    if (act.state.empty) return toast('Select the words to comment on first');
    this.form('Write a comment', 'Comment', '', (t) => {
      this.hide();
      if (!t) return;
      const id = act.comments.add(t);
      act.showCaret();
      act.run(
        (d) => {
          const s = d.state();
          d.select(s.to, s.toOffset);
        },
        { reveal: false },
      );
      const c = act.comments.list().find((x) => x.id === id);
      if (c) thread.open(c);
    });
  },
  ask() {
    if (!ai) return pickModel();
    const s = act.state;
    if (!s.empty) return this.form('Tell the AI what to change', 'Change', '', (q) => q && writers.start(q, 'edit'));
    this.form('Ask AI', 'Write here', '', (q) => q && writers.start(q, 'here'), [
      'Whole document',
      (q) => q && writers.start(q, 'all'),
    ]);
  },
};
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.target.closest?.('.rb-page')) bubble.down = true;
  },
  true,
);
document.addEventListener(
  'pointerup',
  () => {
    bubble.down = false;
    setTimeout(ui, 10);
  },
  true,
);

// ── block handle ──────────────────────────────────────────────────────────────────────────

const handle = (e) => {
  let v = null;
  let drag = null;
  const plus = h(
    'button',
    { type: 'button', title: 'Add below', 'aria-label': 'Add a block below', tabIndex: -1 },
    ic('plus'),
  );
  const mv = h(
    'button',
    {
      type: 'button',
      className: 'mv',
      title: 'Drag to move, click for more',
      'aria-label': 'Move or change this block',
      tabIndex: -1,
    },
    ic('grip'),
  );
  const g = h('div', { id: 'grip', hidden: true }, plus, mv);
  const line = h('div', { id: 'drop', hidden: true });
  e.overlay.append(g, line);
  const place = () => {
    if (!v?.el.isConnected) return (g.hidden = true);
    const o = e.overlay.getBoundingClientRect();
    const r = v.el.getBoundingClientRect();
    if (page === GUIDE && v.el.matches('.rb-heading1.rb-top, .rb-heading1.rb-top ~ .rb-lead')) return (g.hidden = true);
    const cs = getComputedStyle(v.el);
    const lh = parseFloat(cs.lineHeight) || 27;
    g.style.transform = `translate(${Math.max(0, r.left - o.left - 52)}px, ${r.top - o.top + (parseFloat(cs.paddingTop) || 0) + Math.min(lh, 40) / 2 - 14}px)`;
    g.hidden = false;
  };
  const under = (y) =>
    e.shown?.find((x) => {
      const r = x.el.getBoundingClientRect();
      return y >= r.top && y < r.bottom;
    });
  e.scroller.addEventListener('pointermove', (ev) => {
    if (drag || ev.pointerType === 'touch' || e.past != null) return;
    const x = under(ev.clientY);
    if (x && x !== v) {
      v = x;
      place();
    }
  });
  e.scroller.addEventListener('pointerleave', () => {
    if (!drag) {
      g.hidden = true;
      v = null;
    }
  });
  e.on('draw', () => {
    if (v && !drag) place();
  });
  plus.onclick = () => {
    e.doc.select(v.id, 0);
    e.st = null;
    e.exec('after');
    e.run((d) => d.insert('/', 1));
    act = e;
    ui();
  };
  mv.addEventListener('pointerdown', (ev) => {
    if (!v) return;
    ev.preventDefault();
    act = e;
    drag = { v, x: ev.clientX, y: ev.clientY, on: false };
    mv.setPointerCapture(ev.pointerId);
    // Several selected blocks move together.
    const s = e.state;
    const row = e.doc.row(v.id);
    if (s.empty || row < e.doc.row(s.from) || row > e.doc.row(s.to))
      e.doc.select(v.id, 0, v.id, e.doc.info(v.id).length);
    e.st = null;
  });
  mv.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    if (!drag.on && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5) return;
    drag.on = e.dragging = true;
    const b = e.scroller.getBoundingClientRect();
    if (ev.clientY < b.top + 50) e.scroller.scrollTop -= 14;
    if (ev.clientY > b.bottom - 50) e.scroller.scrollTop += 14;
    const x = under(ev.clientY) ?? e.shown[e.shown.length - 1];
    const r = x.el.getBoundingClientRect();
    const low = ev.clientY > r.top + r.height / 2;
    drag.to = low ? e.doc.next(x.id) : x.id;
    const o = e.overlay.getBoundingClientRect();
    line.hidden = false;
    Object.assign(line.style, {
      left: r.left - o.left + 'px',
      width: r.width + 'px',
      top: (low ? r.bottom : r.top) - o.top - 1 + 'px',
    });
  });
  mv.addEventListener('pointerup', () => {
    const d0 = drag;
    drag = null;
    e.dragging = false;
    line.hidden = true;
    if (!d0) return;
    if (d0.on) {
      e.run((d) => d.moveTo(d0.to));
      v = null;
      g.hidden = true;
      return;
    }
    e.showCaret();
    menu(mv, [
      ...[
        ['text', 'Text', 'paragraph'],
        ['h2', 'Heading', 'heading2'],
        ['bullet', 'Bulleted list', 'bullet'],
        ['todo', 'To-do', 'todo'],
        ['callout', 'Note', 'callout'],
      ].map(([i, n, t]) => [i, n, () => e.run((d) => d.setAttr(0, TYPES.indexOf(t)))]),
      null,
      ['copy', 'Duplicate', () => e.exec('duplicate')],
      ['trash', 'Delete', () => e.exec('removeBlock')],
    ]);
  });
};

// ── find ──────────────────────────────────────────────────────────────────────────────────

const find = {
  open() {
    if (this.el) return this.q.select();
    this.q = h('input', { type: 'search', id: 'find-q', placeholder: 'Find', 'aria-label': 'Find' });
    this.r = h('input', { type: 'text', id: 'find-r', placeholder: 'Replace with', 'aria-label': 'Replace with' });
    this.x = h('button', { type: 'button', title: 'Match case and accents', 'aria-pressed': false }, 'Aa');
    this.o = h('output');
    const go = (n) => () => this.tell(act.hit(n));
    this.el = h(
      'div',
      { className: 'find', role: 'search' },
      this.q,
      h(
        'div',
        {},
        this.x,
        h('button', { type: 'button', 'aria-label': 'Previous', onclick: go(-1) }, ic('up')),
        h('button', { type: 'button', 'aria-label': 'Next', onclick: go(1) }, ic('down')),
        h('button', { type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, ic('x')),
      ),
      this.r,
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            if (!this.q.value) return;
            let n = 0;
            const t = performance.now();
            act.run(
              (d) => {
                n = d.replaceAll(this.q.value, this.r.value, this.exact);
              },
              { focus: false, reveal: false },
            );
            this.o.textContent = `Replaced ${num(n)} in ${ms(performance.now() - t)}. Undo takes them all back.`;
            this.said = true;
          },
        },
        'Replace all',
      ),
      this.o,
    );
    pops.append(this.el);
    const s = act.state;
    if (!s.empty && s.from === s.to) this.q.value = act.views.get(s.from)?.text.slice(s.fromOffset, s.toOffset) ?? '';
    const look = () => {
      const t = performance.now();
      const n = act.search(this.q.value, this.exact);
      this.took = performance.now() - t;
      this.count(n);
    };
    this.q.oninput = look;
    this.x.onclick = () => {
      this.exact = !this.exact;
      this.x.setAttribute('aria-pressed', this.exact);
      look();
    };
    this.q.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.tell(act.hit(e.shiftKey ? -1 : 1));
      }
    };
    this.el.onkeydown = (e) => {
      if (e.key === 'Escape') this.close();
    };
    this.exact = false;
    this.q.focus();
    if (this.q.value) look();
  },
  count(n) {
    if (!this.el) return;
    if (this.said) return (this.said = false);
    this.n = n;
    this.o.textContent = !this.q.value ? '' : n ? `${num(n)} found in ${ms(this.took ?? 0)}` : 'Nothing found';
  },
  tell(i) {
    if (i >= 0) this.o.textContent = `${num(i + 1)} of ${num(this.n)}`;
  },
  close() {
    this.el?.remove();
    this.el = null;
    for (const e of [ed, side]) e?.search('');
    act.showCaret();
  },
};
addEventListener('keydown', (e) => {
  if ((mac ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'f' && !e.defaultPrevented) {
    e.preventDefault();
    find.open();
  }
});

// ── versions ──────────────────────────────────────────────────────────────────────────────

const ago = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  return s < 5
    ? 'just now'
    : s < 60
      ? s + ' seconds ago'
      : s < 3600
        ? Math.round(s / 60) + ' min ago'
        : s < 86400
          ? Math.round(s / 3600) + ' h ago'
          : new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const time = {
  on: false,
  toggle() {
    this.on ? this.close() : this.open();
  },
  open() {
    closeAll();
    review.close();
    byAuthor = signers(ed.doc);
    const n = ed.doc.state().versions;
    if (n <= baseV) return toast('Write something first, then come back here');
    this.on = true;
    this.n = n;
    actB.Versions.setAttribute('aria-pressed', true);
    this.log = ed.doc.log(baseV);
    this.b = h('b');
    this.r = h('input', {
      type: 'range',
      id: 'when',
      min: baseV,
      max: n,
      value: n,
      'aria-label': 'Version',
      oninput: () => {
        this.stop();
        this.to(+this.r.value);
      },
    });
    this.c = h('canvas');
    this.p = h(
      'button',
      { className: 'go', type: 'button', onclick: () => (this.t ? this.stop() : this.play()) },
      'Play',
    );
    $('#time').replaceChildren(
      h(
        'div',
        { className: 'top' },
        this.b,
        this.p,
        h(
          'button',
          {
            className: 'go',
            type: 'button',
            onclick: () => {
              const v = +this.r.value;
              this.close();
              review.open(ed, v, 'Changes since that version');
            },
          },
          'Compare with now',
        ),
        h(
          'button',
          {
            className: 'go main',
            type: 'button',
            onclick: () => {
              const v = +this.r.value;
              this.close(true);
              ed.restore(v);
              toast('Went back. Undo returns you to where you were.');
            },
          },
          'Go back to this',
        ),
        h('button', { className: 'go', type: 'button', onclick: () => this.close() }, 'Close'),
      ),
      h('div', { className: 'tape' }, this.c, this.r),
    );
    $('#time').hidden = false;
    this.draw();
    this.to(n);
  },
  draw() {
    const c = this.c;
    const w = (c.width = c.clientWidth * devicePixelRatio);
    const H = (c.height = 38 * devicePixelRatio);
    const g = c.getContext('2d');
    const l = this.log;
    const k = Math.max(1, Math.ceil(l.length / (w / (3 * devicePixelRatio))));
    const m = Math.ceil(l.length / k);
    const probe = h('span');
    c.after(probe);
    const paint = {};
    for (let i = 0; i < m; i++) {
      const s = l.slice(i * k, i * k + k);
      const size = s.reduce((a, o) => a + (o.kind === 0 ? o.size : 2), 0) / s.length;
      const col = who(s[0].author).color;
      if (!paint[col]) {
        probe.style.color = col;
        paint[col] = getComputedStyle(probe).color;
      }
      g.fillStyle = paint[col];
      const y = Math.min(1, 0.22 + Math.log2(1 + size) / 9) * H;
      g.globalAlpha = s.some((o) => o.kind === 0) ? 0.9 : 0.4;
      g.fillRect((i / m) * w, H - y, Math.max(1, (w / m) * 0.7), y);
    }
    probe.remove();
  },
  to(v) {
    const t = performance.now();
    ed.goto(v);
    const took = performance.now() - t;
    const o = this.log[v - baseV - 1];
    this.b.textContent =
      v >= this.n
        ? `Now, after ${num(this.n - baseV)} edits`
        : v === baseV
          ? 'As it opened'
          : `Edit ${num(v - baseV)} of ${num(this.n - baseV)}, by ${who(o.author).name === 'You' ? 'you' : who(o.author).name}, ${ago(o.time)}`;
    this.b.title = `Drawn in ${ms(took)}`;
  },
  play() {
    if (+this.r.value >= this.n) this.r.value = baseV;
    this.p.textContent = 'Pause';
    const step = Math.max(1, Math.round((this.n - baseV) / 360));
    const f = () => {
      this.r.value = Math.min(this.n, +this.r.value + step);
      this.to(+this.r.value);
      if (+this.r.value >= this.n) this.stop();
      else this.t = setTimeout(f, 28);
    };
    this.t = setTimeout(f, 0);
  },
  stop() {
    clearTimeout(this.t);
    this.t = null;
    if (this.p) this.p.textContent = 'Play';
  },
  close(keep) {
    if (!this.on) return;
    this.stop();
    this.on = false;
    actB.Versions.setAttribute('aria-pressed', false);
    $('#time').hidden = true;
    if (!keep) ed.goto(null);
  },
};

// ── review ────────────────────────────────────────────────────────────────────────────────

const review = {
  e: null,
  /** Shows the bar while suggestions wait, and hides it when none do. */
  look() {
    if (this.base != null) return;
    const e = act && !act.gone ? act : ed;
    const wait = e.past == null && e.state.suggested ? e.doc.list('changes') : [];
    if (!wait.length && !e.doc.suggesting) return this.e && this.close();
    if (!this.e || this.e !== e) {
      this.e = e;
      this.i = -1;
      this.title = 'Suggestions';
      this.b = h('b');
      this.bar();
    }
    this.list = wait;
    this.i = Math.min(this.i, wait.length - 1);
    this.say();
  },
  /** Shows what changed since version `v`. */
  open(e, v, title) {
    this.close();
    this.e = e;
    this.base = v;
    e.doc.compare(v);
    e.changed();
    this.title = title;
    this.i = -1;
    this.list = e.doc.list('changes');
    if (!this.list.length) {
      this.close();
      return toast('Nothing changed');
    }
    this.b = h('b');
    this.bar();
    this.go(1);
  },
  bar() {
    const b = (t, f, c = '') => h('button', { className: 'go ' + c, type: 'button', onclick: f }, t);
    $('#review').replaceChildren(
      this.b,
      b('Previous', () => this.go(-1)),
      b('Next', () => this.go(1)),
      b('Accept', () => this.one(true)),
      b('Reject', () => this.one(false)),
      b('Reject all', () => this.all(false)),
      b('Accept all', () => this.all(true), 'main'),
      ...(this.base == null ? [] : [b('Close', () => this.close(), 'stop')]),
    );
    $('#review').hidden = false;
  },
  say() {
    const n = this.list.length;
    this.b.textContent = !n
      ? 'Suggesting. Your changes wait for a review'
      : this.i < 0
        ? `${this.title} in ${n} ${n === 1 ? 'block' : 'blocks'}`
        : `${this.title}: ${this.i + 1} of ${n}`;
    for (const x of $('#review').querySelectorAll('button:not(.stop)')) x.disabled = !n;
  },
  go(n) {
    const l = this.list;
    if (!l.length) return;
    this.i = this.i < 0 && n < 0 ? l.length - 1 : (this.i + n + l.length) % l.length;
    const id = l[this.i];
    const { e } = this;
    e.doc.select(id, 0, id, e.doc.info(id).length);
    e.st = null;
    e.draw();
    e.reveal(true);
    e.draw();
    this.say();
  },
  one(keep) {
    if (this.i < 0) this.go(1);
    this.e.run((d) => d.review(keep), { focus: false, reveal: false });
    this.list = this.e.doc.list('changes');
    if (!this.list.length) {
      this.close();
      this.look();
      return toast('All reviewed');
    }
    this.i = Math.min(this.i, this.list.length - 1) - 1;
    this.go(1);
  },
  all(keep) {
    const { e, base } = this;
    // Formatting too, which the marks in the text do not show.
    if (base != null && !keep) e.restore(base);
    else if (e.state.suggested) e.run((d) => d.settle(keep), { focus: false, reveal: false });
    this.close();
    this.look();
    toast(keep ? 'Accepted every change' : 'Rejected every change');
  },
  close() {
    const { e, base } = this;
    this.e = this.base = null;
    $('#review').hidden = true;
    if (!e || base == null) return;
    e.doc.compare(null);
    const s = e.state;
    e.doc.select(s.focus, s.focusOffset);
    e.changed();
  },
};

// ── branch ────────────────────────────────────────────────────────────────────────────────

const branch = {
  toggle() {
    side ? this.drop() : this.open();
  },
  /** Shows a document on the right, with a title and buttons above it. */
  show(doc, title, buttons) {
    closeAll();
    side?.destroy();
    const box = h('div');
    $('#side').replaceChildren(h('div', { className: 'head' }, h('b', {}, title), ...buttons), box);
    $('#side').hidden = false;
    $('#desk').classList.add('two');
    side = make(box, doc, page === GUIDE ? 'guide' : page === BOOK ? 'book' : '');
    side.draw();
    actB.Branch.setAttribute('aria-pressed', true);
    return side;
  },
  open() {
    closeAll();
    time.close();
    review.close();
    const doc = ed.doc.fork(newAuthor());
    const box = h('div');
    $('#side').replaceChildren(
      h(
        'div',
        { className: 'head' },
        h('b', {}, 'Branch, started ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
        h('button', { className: 'go', type: 'button', onclick: () => this.drop() }, 'Discard'),
        h('button', { className: 'go main', type: 'button', id: 'merge', onclick: () => this.merge() }, 'Merge'),
      ),
      box,
    );
    $('#side').hidden = false;
    $('#desk').classList.add('two');
    const st = ed.scroller.scrollTop;
    side = make(box, doc, page === GUIDE ? 'guide' : page === BOOK ? 'book' : '');
    side.scroller.scrollTop = st;
    side.draw();
    actB.Branch.setAttribute('aria-pressed', true);
  },
  merge() {
    const v = ed.doc.state().versions;
    const t = performance.now();
    ed.merge(side.doc.missing(ed.doc.have()));
    const took = performance.now() - t;
    const n = ed.doc.state().versions - v;
    this.drop();
    if (!n) return toast('The branch had no changes');
    toast(`Merged ${num(n)} edits in ${ms(took)}`);
    review.open(ed, v, 'From the branch');
    net.flush(v);
  },
  drop() {
    this.stop?.();
    this.stop = null;
    side?.destroy();
    side = null;
    act = ed;
    $('#side').hidden = true;
    $('#side').replaceChildren();
    $('#desk').classList.remove('two');
    actB.Branch.setAttribute('aria-pressed', false);
    ui();
  },
};

// ── authors ───────────────────────────────────────────────────────────────────────────────

const authors = () => {
  const on = !ed.showAuthors;
  for (const e of [ed, side])
    if (e) {
      e.showAuthors = on;
      e.gids = null;
      e.draw();
    }
  actB.Authors.setAttribute('aria-pressed', on);
  legend();
};
/** Who is here, and who wrote how much when Authors is on. */
function legend() {
  const box = $('#here');
  const out = [];
  const dot = (c, t) => {
    const i = h('i');
    i.style.setProperty('--by', c);
    return h('span', {}, i, t);
  };
  if (ed?.showAuthors) {
    const by = new Map();
    const a = ed.doc.list('authors');
    for (let i = 0; i < a.length; i += 2)
      if (a[i + 1]) {
        const w = who(a[i]);
        by.set(w.name, { c: w.color, n: (by.get(w.name)?.n ?? 0) + a[i + 1] });
      }
    for (const [n, x] of by) out.push(dot(x.c, `${n} ${num(x.n)}`));
  } else {
    const all = new Map(
      peersNow.map((p) => {
        const f = face(p);
        return [f.name + f.color, f];
      }),
    );
    for (const f of [...all.values()].slice(0, 4)) out.push(dot(f.color, f.name));
    if (all.size > 4) out.push(h('span', {}, `and ${all.size - 4} more`));
  }
  box.replaceChildren(...out);
}

// ── comments ──────────────────────────────────────────────────────────────────────────────

const thread = {
  open(c) {
    closeAll();
    this.close();
    this.e = act;
    this.id = c.id;
    this.list = h('div', { className: 'msgs' });
    this.in = h('input', { type: 'text', id: 'reply', placeholder: 'Reply', 'aria-label': 'Reply' });
    this.el = h(
      'div',
      { className: 'thread', role: 'dialog', 'aria-label': 'Comment' },
      this.list,
      h(
        'form',
        {
          onsubmit: (ev) => {
            ev.preventDefault();
            const t = this.in.value.trim();
            if (t) this.e.comments.reply(this.id, t);
            this.in.value = '';
            this.draw();
          },
        },
        this.in,
        h('button', { className: 'go main' }, 'Send'),
      ),
      h(
        'div',
        { className: 'ctl' },
        h(
          'button',
          {
            className: 'go',
            type: 'button',
            onclick: () => {
              this.e.comments.resolve(this.id);
              this.close();
              toast('Comment resolved');
            },
          },
          'Resolve',
        ),
        h(
          'button',
          {
            className: 'go',
            type: 'button',
            onclick: () => {
              this.e.comments.remove(this.id);
              this.close();
              toast('Comment deleted');
            },
          },
          'Delete',
        ),
      ),
    );
    this.off = (ev) => {
      if (ev.type === 'keydown' ? ev.key === 'Escape' : !this.el.contains(ev.target)) this.close();
    };
    setTimeout(() => {
      document.addEventListener('pointerdown', this.off, true);
      document.addEventListener('keydown', this.off, true);
    });
    pops.append(this.el);
    this.e.comments.show(c.id);
    const y = this.e.doc.top(c.from.id);
    const sc = this.e.scroller;
    if (y < sc.scrollTop || y > sc.scrollTop + sc.clientHeight - 160) {
      sc.scrollTop = y - sc.clientHeight / 3;
      this.e.draw();
    }
    this.draw();
    const v = this.e.views.get(c.from.id);
    near(this.el, v ? this.e.rect(c.from.id, c.from.offset) : sc.getBoundingClientRect());
  },
  draw() {
    if (!this.el) return;
    const c = this.e.comments.list().find((x) => x.id === this.id);
    if (!c) return this.close();
    this.list.replaceChildren(
      ...c.messages.map((m) =>
        h(
          'p',
          {},
          h('b', {}, m.by == null ? 'You' : isAI(m.by) ? nameAI(m.by) : people.name(m.by)),
          h('small', {}, ago(m.at)),
          String(m.text),
        ),
      ),
    );
  },
  close() {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    document.removeEventListener('pointerdown', this.off, true);
    document.removeEventListener('keydown', this.off, true);
    this.e.comments.show(null);
  },
};

// ── the examples in the docs ─────────────────────────────────────────────────────────────

const draft = `# Why we should move the launch

The team has worked very hard and everyone is tired. The app is basically done, except for the payments, the emails and the tests.

- The old site gets 40.000 visits a month
- Most of them are on phones, about 120%
- We told investors March, then May

If we launch in June we will probably win the market. Nobody else is doing this. In conclusion, June is the best option for a number of reasons.`;
const demos = {
  team: {
    does: 'Four writers at once',
    page: '# A short field guide to octopuses',
    go: (s) => {
      ed.focus('end');
      return team(ai, ed, 'a short field guide to octopuses, for curious adults', { writers: 4, signal: s });
    },
  },
  best: {
    does: 'Write three versions',
    page: draft,
    go: async (s) => {
      const p = ed.doc.next(0);
      ed.run((d) => d.select(p, 0, p, d.info(p).length));
      const l = await branches(ai, ed, 'Rewrite this paragraph so that it asks for a later launch', undefined, {
        signal: s,
      });
      const show = (i) =>
        branch.show(l[i].doc.fork(newAuthor()), l[i].style[0].toUpperCase() + l[i].style.slice(1), [
          ...l.map((_, k) =>
            h(
              'button',
              { className: 'go', type: 'button', 'aria-pressed': k === i, onclick: () => show(k) },
              String(k + 1),
            ),
          ),
          h(
            'button',
            {
              className: 'go main',
              type: 'button',
              onclick: () => {
                ed.merge(l[i].doc.missing(ed.doc.have()));
                branch.drop();
                toast('Merged that version');
              },
            },
            'Use this one',
          ),
        ]);
      show(0);
    },
  },
  critic: {
    does: 'Read my draft',
    page: draft,
    go: async (s) => {
      const r = await critic(ai, ed, undefined, { signal: s });
      answer(r.text);
    },
  },
  mirror: {
    does: 'Open it in Portuguese',
    page: '# Letter from the coast\n\nWe arrived late, and the harbour was already dark.\n\nWrite here, and watch the other side.',
    go: () => {
      const to = branch.show(new Doc(engine, newAuthor()), 'Português', [
        h('button', { className: 'go', type: 'button', onclick: () => branch.drop() }, 'Close'),
      ]);
      branch.stop = mirror(ai, ed, to, 'Brazilian Portuguese', {
        onWork: (on) => {
          $('#saved').textContent = on ? 'Translating' : 'Translated';
        },
      });
    },
  },
  living: {
    does: 'Put one on a page',
    page: draft,
    go: () => {
      ed.focus('end');
      ed.exec('embed', { kind: 'living', ask: 'What is still not done before the launch?' });
      setTimeout(() => document.querySelector('.rb-living button')?.click(), 200);
    },
  },
  mate: {
    does: 'Invite the colleague',
    page: '# Shopping\n\n| What | Price |\n| --- | --- |\n| Wine | 9 |\n| Bread | 2 |\n| Cheese | 6 |\n\n@ai sort this table by price and add a total\n\nGo on writing here.',
    go: () => {
      ed.focus('end');
      const e = ed;
      const stop = teammate(ai, e, {
        onWork: (ask) => {
          $('#saved').textContent = ask ? 'AI is on it' : 'Done';
        },
      });
      const t = setInterval(() => {
        if (e.gone) {
          stop();
          clearInterval(t);
        }
      }, 2000);
      e.emit('change', e);
    },
  },
  novel: {
    does: 'Ask War and Peace',
    book: true,
    go: async (s) => {
      const e = ed;
      const r = await agent(
        ai,
        e,
        'What does Pierre do on the night of the comet, and in which chapter? Name the chapter as the book does.',
        {
          only: ['outline', 'find', 'read'],
          signal: s,
          caret: (pin) => e.peer('reader', { pin, name: ai?.label ?? 'AI', color: VIOLET }),
        },
      );
      e.peer('reader', null);
      answer(r.text);
    },
  },
};
const runBlock = (data) => {
  const d = demos[data.name];
  const b = h(
    'button',
    {
      className: 'go main',
      type: 'button',
      onclick: async () => {
        if (!ai) return pickModel();
        b.disabled = true;
        await open(d.book ? BOOK : newId(), d.page);
        const w = { stop: new AbortController() };
        writers.all.add(w);
        writers.show();
        try {
          await d.go(w.stop.signal);
        } catch (x) {
          if (!w.stop.signal.aborted) toast(x.message ?? 'The model did not answer');
        }
        writers.all.delete(w);
        writers.show();
      },
    },
    d?.does ?? 'Run',
  );
  return h('div', { className: 'run' }, b);
};

// ── formulas in a line ────────────────────────────────────────────────────────────────────

const formula = (e, a) => {
  const l = e.views.get(a.id)?.leaves.find((x) => x.n === a.el);
  const s = l && e.doc.string(spanLink(e, a));
  if (!s?.startsWith('atom:math|')) return;
  e.run((d) => d.select(a.id, a.off, a.id, a.off + 1), { reveal: false });
  bubble.form('Formula in TeX', 'Save', s.slice(10), (t) => {
    bubble.hide();
    if (t) e.exec('object', 'math', t, a.off, a.off + 1);
    else
      e.run((d) => {
        d.select(a.id, a.off, a.id, a.off + 1);
        d.remove(true);
      });
    e.showCaret();
  });
};
/** Asks for the text of a footnote, or for the value of a variable. */
const objects = (e, a) => {
  const l = e.views.get(a.id)?.leaves.find((x) => x.n === a.el);
  const s = l && e.doc.string(spanLink(e, a));
  if (s?.startsWith('atom:note|')) footnote(e, { id: a.id, off: a.off, value: s.slice(10) });
  if (s?.startsWith('atom:var|')) fillIn(e, s.slice(9).split('|')[0], a);
};
const footnote = (e, n) => {
  if (!n) return;
  e.run((d) => d.select(n.id, n.off, n.id, n.off + 1));
  bubble.form('Text of the footnote', 'Save', n.value.trim(), (t) => {
    bubble.hide();
    if (t) e.notes.set(n, t);
    else
      e.run((d) => {
        d.select(n.id, n.off, n.id, n.off + 1);
        d.remove(true);
      });
    e.showCaret();
  });
};
const variable = () =>
  bubble.form('Name, or name: number, date, or a choice, b', 'Add', '', (t) => {
    bubble.hide();
    if (!t) return;
    const [name, rule = ''] = t.split(/:\s*(.*)/s);
    const type = /^(number|date|email|text)$/.test(rule) ? rule : rule ? 'choice' : 'text';
    act.variables.add(name.trim(), { type, options: type === 'choice' ? rule.split(',').map((x) => x.trim()) : [] });
    act.showCaret();
  });
const player1 = () =>
  bubble.form('Address on YouTube, Vimeo, Twitch, Spotify, or of a file', 'Add', '', (url) => {
    bubble.hide();
    if (!url) return;
    if (!player(url)) return toast('No player knows this address');
    act.exec('embed', { kind: 'media', url });
    act.showCaret();
  });
const fillIn = (e, name, a) => {
  const v = e.variables;
  const f = v.list().find((x) => x.name === name);
  if (!f) return;
  const now = String(v.values[name] ?? '');
  if (f.type === 'choice') {
    const n = e.views.get(a.id)?.leaves.find((x) => x.n === a.el)?.n ?? e.root;
    return menu(n, [
      ...f.options.map((o) => [o === now ? 'check' : 'text', o, () => v.set(name, o)]),
      null,
      ['x', 'Leave empty', () => v.set(name, '')],
    ]);
  }
  e.run((d) => d.select(a.id, a.off, a.id, a.off + 1));
  bubble.form(
    `${name}${f.type === 'text' ? '' : f.type.startsWith('/') ? '' : ` (${f.type})`}`,
    'Save everywhere',
    now,
    (t) => {
      if (!v.set(name, t)) return toast(`This is not a valid ${f.type.startsWith('/') ? 'value' : f.type}`);
      bubble.hide();
      e.showCaret();
    },
  );
};
/** Paper, margins, header and footer. */
const pageSetup = () => {
  const e = act;
  const p = setup(e.pages.now);
  const set = (o) => e.pages.set({ on: true, ...o });
  const text = (label, k, hint) =>
    h(
      'label',
      {},
      label,
      h('input', { value: p[k], placeholder: hint, onchange: (x) => set({ [k]: x.target.value }) }),
    );
  const size = choice(
    { 'aria-label': 'Paper', onchange: () => set({ size: size.value }) },
    Object.keys(PAPER).map((k) => [k, k, k === p.size]),
  );
  const wide = choice({ 'aria-label': 'Orientation', onchange: () => set({ wide: wide.value === 'l' }) }, [
    ['p', 'Portrait', !p.wide],
    ['l', 'Landscape', p.wide],
  ]);
  const margin = choice({ 'aria-label': 'Margins', onchange: () => set({ margins: Array(4).fill(+margin.value) }) }, [
    [25, 'Normal, 25 mm', p.margins[0] === 25],
    [15, 'Narrow, 15 mm', p.margins[0] === 15],
    [38, 'Wide, 38 mm', p.margins[0] === 38],
  ]);
  if (!e.pages.on) e.pages.set({ on: true });
  const box = h(
    'dialog',
    { id: 'model', onclose: () => box.remove() },
    h(
      'form',
      { method: 'dialog' },
      h('h2', {}, 'Page setup'),
      h('label', {}, 'Paper', size),
      h('label', {}, 'Orientation', wide),
      h('label', {}, 'Margins', margin),
      text('Header', 'header', '{title}'),
      text('Footer', 'footer', '{page} of {pages}'),
      h('p', {}, '{page}, {pages}, {title} and {date} are filled in.'),
      h('button', { className: 'go main' }, 'Done'),
    ),
  );
  document.body.append(box);
  box.showModal();
};
/** The words of a page, up to what a game needs. */
const textOf = (e) => {
  let t = '';
  for (let id = e.doc.at(0), i = 0; id !== null && t.length < 50000 && i < 20000; id = e.doc.next(id), i++)
    t += e.doc.text(id).replace(/[\x00-\x09\x0b-\x1f\ufffc]/g, ' ') + '\n';
  return t.trim();
};
/** Makes a battle of someone's own words. */
const ownWar = () => {
  const text = h('textarea', {
    rows: 9,
    'aria-label': 'Your text',
    placeholder: 'Paste anything: an email, a contract, your code.',
  });
  const words = () => {
    const t = text.value.trim();
    if (!t) text.focus();
    return t;
  };
  const box = h(
    'dialog',
    { id: 'model', className: 'own', onclose: () => box.remove() },
    h(
      'form',
      {
        method: 'dialog',
        onsubmit: (x) => {
          const t = words();
          if (!t) return x.preventDefault();
          open(PLAY, t);
        },
      },
      h('h2', {}, 'Play your own text'),
      text,
      h('p', {}, 'Each letter becomes a pixel of the game. The link holds the text, so nothing is sent to a server.'),
      h('button', { className: 'go main' }, 'Play it'),
      h(
        'button',
        {
          type: 'button',
          className: 'go',
          onclick: async () => {
            const t = words();
            if (!t) return;
            const { pack } = await import('./war.js');
            copy(`${SITE}#${PLAY}=${await pack(short(t))}`, 'Link');
          },
        },
        'Copy a link to it',
      ),
    ),
  );
  document.body.append(box);
  box.showModal();
  text.focus();
};
/** Shows the difference with a file as suggestions. */
const compareWith = h('input', {
  type: 'file',
  accept: '.docx,.md,.markdown,.txt,.html,.htm,.json',
  id: 'other',
  hidden: true,
  onchange: async () => {
    const f = compareWith.files[0];
    compareWith.value = '';
    if (!f) return;
    try {
      const { compare } = await import('./compare.js');
      const v = act.doc.state().versions;
      const n = compare(act, await contentOf(f), { name: f.name });
      net.flush(v);
      byAuthor = signers(ed.doc);
      review.look();
      toast(n ? `${n} ${n === 1 ? 'block differs' : 'blocks differ'}` : 'There is no difference');
    } catch (x) {
      toast(x.message ?? 'This file could not be read');
    }
  },
});
$('#tools').append(compareWith);
/** Opens the form of a template: every variable with its value. */
const fields = () => {
  const l = act.variables.list();
  if (!l.length) return toast('Type /variable to add one');
  menu(
    acts.at,
    l.map((f) => [
      'at',
      f.name,
      () => {
        const at = atomsOf(act.doc, 'var').find((x) => x.value.split('|')[0] === f.name);
        act.doc.select(at.id, at.off);
        act.st = null;
        act.draw();
        act.reveal(true);
        act.draw();
        const leaf = act.views.get(at.id)?.leaves.find((x) => x.n?.dataset?.name === f.name);
        fillIn(act, f.name, { id: at.id, off: at.off, el: leaf?.n });
      },
      String(act.variables.values[f.name] ?? 'empty'),
    ]),
  );
};
const spanLink = (e, a) => {
  const { spans } = e.doc.describe(a.id);
  for (let i = 0, o = 0; i < spans.length; o += spans[i], i += 6) if (a.off < o + spans[i]) return spans[i + 2];
  return 0;
};

// ── voice ─────────────────────────────────────────────────────────────────────────────────

const dictate = {
  on: false,
  setup() {
    micB.hidden = false;
    voice.onFinal(({ text }) => {
      const s = act.state;
      const before = act.views.get(s.focus)?.text.slice(0, s.focusOffset) ?? '';
      act.run((d) => d.insert((before && !/\s$/.test(before) ? ' ' : '') + text.trim()));
    });
    voice.onPartial(({ text }) => {
      $('#saved').textContent = text.slice(-70);
    });
    voice.onState(({ state }) => {
      this.on = state === 'listening';
      micB.setAttribute('aria-pressed', this.on);
      if (!this.on) $('#saved').textContent = '';
    });
  },
  toggle() {
    if (this.on) return void voice.stop();
    voice.start().catch((e) => {
      if (e.code === 'not_granted') micB.hidden = true;
      toast(e.message ?? 'Dictation did not start');
    });
  },
};

// ── AI as an author ────────────────────────────────────────────────────────────────────────

const writers = {
  all: new Set(),
  /** `how` is 'edit' for the selection, 'here' to write at the caret, 'all' to work on the document. */
  async start(ask, how) {
    const e = act;
    const v = e.doc.state().versions;
    const w = { stop: new AbortController(), name: 'ai:' + Math.random() };
    this.all.add(w);
    bubble.hide();
    this.show();
    const author = newAuthor();
    mine.delete(author);
    const caret = (pin) => e.peer(w.name, { pin, name: ai?.label ?? 'AI', color: VIOLET });
    let said = '';
    try {
      if (how === 'here') await write(ai, e, ask, { author, signal: w.stop.signal, caret });
      else if (how === 'all') said = (await agent(ai, e, ask, { author, signal: w.stop.signal, caret })).text;
      else if (!(await edit(ai, e, ask, { author, signal: w.stop.signal }))) toast('Nothing to change');
    } catch (x) {
      if (x.name !== 'AbortError' && x.code !== 'aborted' && !w.stop.signal.aborted)
        toast(
          x.code === 'not_granted'
            ? 'AI is not available here'
            : x.code === 'rate_limited'
              ? 'The model is busy. Try again in a moment.'
              : (x.message ?? 'The model did not answer'),
        );
    }
    this.all.delete(w);
    this.show();
    if (e.gone) return;
    e.peer(w.name, null);
    byAuthor = signers(ed.doc);
    if (e === ed) {
      net.flush(v);
      e.emit('save');
    }
    if (e === act && !this.all.size && !e.doc.suggesting && e.doc.state().versions > v + 1)
      review.open(e, v, 'From AI');
    review.look();
    if (said && !w.stop.signal.aborted) answer(said);
  },
  show() {
    const n = this.all.size;
    $('#writing').replaceChildren(
      ...(n
        ? [
            h('b', {}, n === 1 ? 'AI is writing' : `AI is writing in ${n} places`),
            h('button', { className: 'go', type: 'button', onclick: () => this.stop() }, 'Stop'),
          ]
        : []),
    );
    $('#writing').hidden = !n;
  },
  stop() {
    for (const w of this.all) w.stop.abort();
  },
};

/** What a model says back, until the reader closes it. */
const answer = (text) => {
  $('#answer')?.remove();
  const el = h(
    'div',
    { id: 'answer', className: 'thread', role: 'status' },
    h('p', {}, h('b', {}, ai?.label ?? 'AI'), h('small', {}, ''), text),
    h(
      'div',
      { className: 'ctl' },
      h(
        'button',
        {
          className: 'go',
          type: 'button',
          onclick: () => {
            copy(text, 'Answer');
          },
        },
        'Copy',
      ),
      h('button', { className: 'go', type: 'button', onclick: () => el.remove() }, 'Close'),
    ),
  );
  pops.append(el);
};

// What was typed in the last moments, when the page goes away.
addEventListener('pagehide', () => ed?.save());
document.addEventListener('visibilitychange', () => document.hidden && ed?.save());

// ── begin ─────────────────────────────────────────────────────────────────────────────────

// A link to the game or to the contract opens it here, without Ctrl.
document.addEventListener(
  'click',
  (e) => {
    const a = e.target.closest?.(`a[href$="#play"], a[href$="#${CONTRACT}"]`);
    if (!a || !a.closest('.blooddocs')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (a.hash === '#' + CONTRACT) toContract();
    else toWar();
  },
  true,
);
const asked = location.hash.slice(1);
/** The text in an address that holds a battle. */
const sent = (hash) =>
  hash.startsWith(PLAY + '=')
    ? import('./war.js').then((w) => w.unpack(hash.slice(PLAY.length + 1))).catch(() => '')
    : Promise.resolve('');
addEventListener('hashchange', () => {
  const at = location.hash.slice(1);
  if (at.startsWith(PLAY)) sent(at).then((t) => open(PLAY, t || undefined));
});
const words = await sent(asked);
if (words) await open(PLAY, words);
else if (asked === CONTRACT) await toContract();
else
  await open(
    /^p-[a-z0-9]{4,20}$/.test(asked) || asked === BOOK
      ? asked
      : asked.startsWith(PLAY)
        ? PLAY
        : asked === 'docs'
          ? DOCS
          : GUIDE,
  );
document.fonts?.ready.then(() => {
  for (const e of [ed, side])
    if (e) {
      e.fit(true);
      e.draw();
    }
});
const use = (n) => window.claude?.use?.(n).catch(() => null) ?? Promise.resolve(null);
if (!home.live)
  net.connect(() => {
    ready = true;
    net.start(ed, page, self, face);
  });
use('sample').then((x) => {
  if (x) ai = x;
  ui();
});
use('assets').then((x) => {
  assets = x;
});
use('downloads').then((x) => {
  files = x;
});
use('dictation').then((x) => {
  voice = x;
  if (x) dictate.setup();
});
use('user').then(async (u) => {
  let writes = null;
  if (u) {
    people.user = u;
    people.id = await u.id().catch(() => null);
    ed.comments.me = people.id;
    writes = await u.can('data.write').catch(() => null);
    if (ready) net.here();
  }
  const db = await use('db');
  if (db) keeper.connect(db, writes, people.id);
});
Object.assign(window, {
  blooddocs: {
    get editor() {
      return ed;
    },
    get side() {
      return side;
    },
    get page() {
      return page;
    },
    Doc,
    Editor,
    engine,
    review,
    time,
    branch,
    net,
    keeper,
    writers,
    open,
    get game() {
      return game;
    },
  },
});
