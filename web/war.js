/** War and Peace, the war part. The page is the screen: the game in `war.wasm`, which is also written in
 *  Blood, answers with a color for each letter, and the editor paints them as one edit per frame. What
 *  the game has to remember is kept in that edit, and its numbers and its map are text, so undo takes
 *  back the game, and typing changes it. */
/** `#` is a wall, `>` `<` `^` `v` is where you start and where you look. */
export const MAPS = [
  `##########################
#>.......................#
#..####..##..##..####....#
#..#........#.......#....#
#..#..####..#..###..#....#
#.....#..........#.......#
#..#..#..##..##..#..#....#
#..#.....##..##.....#....#
#..####..........####....#
#........##..##..........#
#..####..##..##..####....#
#........................#
##########################`,
  `##########################
#..........#.............#
#.###..##..#..####..###..#
#.#.....#.....#.......#..#
#.#..#..#..#..#..###..#..#
#....#.....#.....#.......#
#>...##..######..#..##...#
#....#.....#.....#.......#
#.#..#..#..#..#..###..#..#
#.#.....#.....#.......#..#
#.###..##..#..####..###..#
#..........#.............#
##########################`,
  `##########################
#......#.........#.......#
#.####.#.##.###..#.###...#
#.#......#....#......#...#
#.#.##.###.##.###.##.#...#
#......#...........#.....#
###.##...###>.###....##..#
#......#...........#.....#
#.#.##.###.##.###.##.#...#
#.#......#....#......#...#
#.####.#.##.###..#.###...#
#......#.........#.......#
##########################`,
  `##########################
#>..#.....#......#.......#
#...#..#..#..##..#..###..#
#......#.....##.....#....#
####...####......####..#.#
#......#.....##.....#..#.#
#..##.....#..##..#.......#
#..##..####......#..####.#
#......#.....##..........#
#..#......#..##..#..##...#
#..####..##......#..##...#
#.............#..........#
##########################`,
];
const MEN = [9, 14, 20, 28];
/** Of a hundred soldiers, how many are hussars and grenadiers, and whether Napoleon comes last. */
const ARMY = [
  [0, 0, 0],
  [28, 0, 0],
  [18, 24, 0],
  [20, 24, 1],
];
const WALL = '■';
const FLOOR = '□';
const BREAD = '◆';
const POWDER = '●';
const SIGNS = [FLOOR, BREAD, POWDER];
/** What you can hold. The word on the page decides: its name, what a shot costs, and other words for it. */
const ARMS = [
  ['Pistol', 1, /^(pis|gun|shots?$|revo)/i],
  ['Musket', 1, /^(mus|rif|sni)/i, 'Takes three in a row.'],
  ['Blunderbuss', 2, /^(blu|shotg)/i, 'Takes everyone who stands close.'],
  ['Cannon', 4, /^(can|bom|roc|baz)/i, 'Opens walls. Stand back.'],
  ['Sabre', 0, /^(sab|swo|kni|axe)/i, 'Needs no powder.'],
  ['Pen', 1, /^(pen|qui|ink)/i, 'Mightier than the sword.'],
];
const touch = globalThis.matchMedia?.('(pointer: coarse)').matches;
const KEYS = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  ArrowLeft: 'ccw',
  KeyQ: 'ccw',
  ArrowRight: 'cw',
  KeyE: 'cw',
  Space: 'fire',
  ControlLeft: '',
  ControlRight: '',
  MetaLeft: '',
  MetaRight: '',
  ShiftLeft: '',
  KeyR: 'back',
  Digit1: 'arm0',
  Digit2: 'arm1',
  Digit3: 'arm2',
  Digit4: 'arm3',
  Digit5: 'arm4',
};

let wasm;
let books;
/** Fetches the game and its four passages of the novel. */
export const load = async () => {
  const get = (f) => fetch(new URL(f, import.meta.url));
  wasm ??= get('./war.wasm')
    .then((r) => r.arrayBuffer())
    .then((b) => WebAssembly.compile(b));
  books ??= get('./war.txt')
    .then((r) => r.text())
    .then((t) =>
      t
        .split(/^# /m)
        .slice(1)
        .map((s) => [s.slice(0, s.indexOf('\n')), s.slice(s.indexOf('\n') + 1).trim()]),
    );
  return Promise.all([wasm, books]);
};

/** The game itself, without a page. */
export class War {
  constructor(module) {
    const e = (this.e = new WebAssembly.Instance(module, {}).exports);
    e.__wasm_call_ctors?.();
    this.h = e.w_new();
    this.n = 1 << 16;
    this.p = e.blood_alloc(this.n * 4, 16) >>> 0;
    this.palette = this.out(e.w_ink(this.p, 32)).slice();
  }
  out(n) {
    return new Uint32Array(this.e.memory.buffer, this.p, n);
  }
  bytes(b, f) {
    new Uint8Array(this.e.memory.buffer, this.p, b.length).set(b);
    return f(this.p, b.length);
  }
  map(width, cells) {
    this.bytes(cells, (p, n) => this.e.w_map(this.h, width, p, n));
  }
  page(aspect, from, xs) {
    const p = this.p;
    new Uint32Array(this.e.memory.buffer, p, from.length).set(from);
    new Uint16Array(this.e.memory.buffer, p + from.length * 4, xs.length).set(xs);
    this.e.w_page(this.h, aspect, p, from.length, p + from.length * 4, xs.length);
  }
  start(x, y, a, seed) {
    this.e.w_start(this.h, x, y, a, seed);
  }
  muster(n) {
    return this.e.w_muster(this.h, n);
  }
  army(hussars, grenadiers, emperor) {
    this.e.w_army(this.h, hussars, grenadiers, emperor);
  }
  arm(n) {
    this.e.w_arm(this.h, n);
  }
  /** The health of the emperor, 0 when he is not there. */
  get boss() {
    return this.e.w_boss(this.h);
  }
  set boss(hp) {
    this.e.w_wound(this.h, hp);
  }
  /** What the game changed on the map: column, row and sign, one after the other. */
  edits() {
    return Array.from(this.out(this.e.w_edits(this.h, this.p, 600)));
  }
  fall(on) {
    this.e.w_fall(this.h, on ? 1 : 0);
  }
  step(dt, ahead, side, turn, fire) {
    return this.e.w_step(this.h, dt, ahead, side, turn, fire ? 1 : 0);
  }
  draw() {
    return this.out(this.e.w_draw(this.h, this.p, this.n));
  }
  radar() {
    return Array.from(this.out(this.e.w_radar(this.h, this.p, 300)));
  }
  save() {
    const n = this.e.w_save(this.h, this.p, this.n);
    return new Uint8Array(this.e.memory.buffer, this.p, n).slice();
  }
  restore(b) {
    return !!this.bytes(b, (p, n) => this.e.w_load(this.h, p, n));
  }
}

/** Breaks `text` into `rows` lines that fill `width`, from the top again when it is too short. */
const lines = (text, rows, width, font) => {
  const g = document.createElement('canvas').getContext('2d');
  g.font = font;
  const wide = new Map();
  const w = (s) => wide.get(s) ?? (wide.set(s, g.measureText(s).width), wide.get(s));
  const space = w(' ');
  // A word that is too long for a line, or a text without spaces, breaks anywhere.
  const words = text
    .split(/\s+/)
    .flatMap((s) =>
      s.length > 28
        ? Array.from({ length: Math.ceil(s.length / 8) }, (_, i) => [s.slice(i * 8, i * 8 + 8), i > 0])
        : s
          ? [[s, false]]
          : [],
    );
  const out = [];
  let line = '';
  let at = 0;
  for (let i = 0; words.length && out.length < rows; i++) {
    const [s, glued] = words[i % words.length];
    const n = w(s);
    const gap = line && !glued ? space : 0;
    if (line && at + gap + n > width) {
      out.push(line);
      line = s;
      at = n;
      continue;
    }
    line += (gap ? ' ' : '') + s;
    at += gap + n;
  }
  return out;
};

/** A text as the end of an address, and back. */
export const pack = async (t) => {
  const s = new Blob([t]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const b = new Uint8Array(await new Response(s).arrayBuffer());
  return btoa(Array.from(b, (c) => String.fromCharCode(c)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};
export const unpack = async (c) => {
  const b = Uint8Array.from(atob(c.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const d = new TextDecoder();
  let t = '';
  // An address can hold little and unpack to a lot.
  while (t.length < 60000) {
    const { done, value } = await r.read();
    if (done) break;
    t += d.decode(value, { stream: true });
  }
  r.cancel().catch(() => {});
  return t.slice(0, 60000);
};
/** What to call a text: its first words. */
export const nameOf = (t) => {
  const s = t
    .trim()
    .split('\n')[0]
    .replace(/\s+/g, ' ')
    .replace(/^[#>*\-\s]+/, '');
  const first = s.match(/^(.{4,34}?)[.!?:,]\s/)?.[1] ?? s;
  return first.length > 34 ? first.slice(0, 32).replace(/\s+\S*$/, '') + '…' : first;
};

const say = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const bold = (t) => ({ type: 'text', text: t, marks: [{ type: 'bold' }] });
const link = (t, href) => ({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href } }] });
const para = (...c) => ({
  type: 'paragraph',
  content: c.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : x)),
});

/** Turns the page of `ed` into the game. `host` holds the controls, `tell` gets a line about speed.
 *  `own` is a text to fight in instead of the novel, and `more` gives the buttons below the title. */
export async function play(ed, { host, own = null, more = () => [], tell = () => {}, left = () => {} }) {
  const [module, novel] = await load();
  const text = own ? MAPS.map(() => [nameOf(own), own]) : novel;
  await document.fonts?.load('500 10px "Hanken Grotesk"').catch(() => {});
  if (ed.gone) return null;
  const war = new War(module);
  const box = ed.scroller;
  const noise = sounds();
  const stop = new AbortController();
  const on = (t, n, f, o) => t.addEventListener(n, f, { signal: stop.signal, ...o });
  const doc = ed.doc;
  let battle = 0;
  let screen = [];
  let hud;
  let hint;
  let map;
  let high = 1;
  let wide = 1;
  let seen = '';
  let drawn = '';
  let phase = 'idle'; // idle, play, fell, peace
  const keys = new Set();
  const stick = { x: 0, y: 0, turn: 0, fire: false };
  let turn = 0;
  let mouse = null;
  let frames = 0;
  let spent = 0;
  let pace = 0;
  let held = 0;
  let beat = 0;
  let slow = 0;
  let tip = 0;
  let sum = { time: 0, fired: 0, fell: 0, undone: 0 };

  const place = (i) => (own ? text[i][0] : text[i][0].split(',')[0]);
  const KEY = 'blooddocs-war';
  try {
    if (!own) battle = Math.min(MAPS.length - 1, +localStorage.getItem(KEY) || 0);
  } catch {}
  if (own) battle = [...own].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % MAPS.length;
  const TIPS = touch
    ? [
        'Tap the word Pistol and type Musket.',
        'Hussars run at you. Keep your distance.',
        'Grenadiers carry powder.',
        'He comes last.',
      ]
    : [
        'Keys 1 to 5 change what you hold. Typing its name does too.',
        'Hussars run at you. Key 3 is for them.',
        'Grenadiers throw bombs. Key 4 throws them back.',
        'He comes last.',
      ];

  // ── the page

  const layout = () => {
    const w = box.clientWidth;
    const room = box.clientHeight - (touch ? 250 : 128);
    const h = Math.max(220, Math.min(room, w * 1.05));
    const size = Math.max(5.4, Math.min(15, h / 72, w / 110));
    const rows = Math.min(128, Math.round(h / size));
    return { w, rows, size };
  };
  const write = () => {
    const { w, rows, size } = layout();
    box.style.setProperty('--war', size + 'px');
    const font = `500 ${size}px "Hanken Grotesk", system-ui, sans-serif`;
    const page = lines(text[battle][1], rows, w - 1, font);
    const sheet = [...MAPS[battle].replace(/#/g, WALL).replace(/[^■\n]/g, FLOOR)];
    const from = MAPS[battle].search(/[><^v]/);
    for (let i = 0, n = 5 + battle * 2; i < n;) {
      const k = (Math.random() * sheet.length) | 0;
      if (sheet[k] !== FLOOR || Math.abs(k - from) < 5) continue;
      sheet[k] = i++ % 2 ? POWDER : BREAD;
    }
    const grid = sheet.join('');
    ed.setContent({
      type: 'doc',
      content: [
        ...page.map(say),
        say(`Health 100   Pistol ${MEN[battle] + 12}   Soldiers ${MEN[battle]}`),
        say(text[battle][0]),
        say(grid),
        para(
          bold(own ? 'The screen is your text. ' : 'The screen is the novel. '),
          'The game gives every letter on this page a color, up to 60 times a second.',
        ),
        para(
          bold('Every frame is an edit. '),
          'Undo takes the game back. Open Versions and press Play to watch your battle again.',
        ),
        para(
          bold('Everything else is text. '),
          `Out of shots? Press Esc and type a bigger number. In the way? Click a wall on the map. Tired of war? Type 0 soldiers.`,
        ),
        para(
          bold('So is what you hold. '),
          'Type Musket, Blunderbuss, Cannon or Sabre over Pistol. There is one more, and it is the best of them. ◆ is bread, ● is powder.',
        ),
        para(
          'The editor and the game are written in ',
          link('Blood', 'https://blood-lang.org'),
          '. Their source is on ',
          link('GitHub', 'https://github.com/Vajbratya/blooddocs'),
          '.',
        ),
      ],
    });
    ed.forget();
    screen = [];
    let id = doc.at(0);
    for (let i = 0; i < page.length; i++, id = doc.next(id)) {
      screen.push(id);
      doc.measured(id, size);
    }
    hud = id;
    hint = doc.next(hud);
    map = doc.next(hint);
    high = page.length * size;
    seen = drawn = '';
    sum = { time: 0, fired: 0, fell: 0, undone: 0 };
    slow = tip = 0;
    ed.draw();
    const m = MAPS[battle].split('\n');
    readMap();
    const y = m.findIndex((r) => /[><^v]/.test(r));
    const x = m[y].search(/[><^v]/);
    war.start(
      x + 0.5,
      y + 0.5,
      { '>': 0.02, '<': Math.PI, '^': -Math.PI / 2, v: Math.PI / 2 }[m[y][x]],
      1 + ((Math.random() * 1e9) | 0),
    );
    war.army(...ARMY[battle]);
    held = hold();
    war.arm(held);
    war.muster(MEN[battle]);
    phase = 'idle';
    show();
    ed.st = null;
  };
  let mending = false;
  const dress = () => {
    const tall = high / (screen.length || 1);
    for (const v of ed.shown ?? []) {
      const c =
        v.id === hud
          ? 'war-hud'
          : v.id === hint
            ? 'war-hint'
            : v.id === map
              ? 'war-map'
              : v.row < screen.length
                ? 'war-px'
                : 'war-text';
      if (!v.el.classList.contains(c)) {
        v.el.classList.remove('war-px', 'war-hud', 'war-hint', 'war-map', 'war-text');
        v.el.classList.add(c);
      }
    }
    // A font that arrives makes the editor guess all heights again, and these it cannot guess.
    if (!mending && (ed.shown ?? []).some((v) => v.row < screen.length && v.h > tall * 1.5)) {
      mending = true;
      queueMicrotask(() => {
        if (ed.gone) return;
        for (const id of screen) doc.measured(id, tall);
        ed.draw();
        mending = false;
      });
    }
  };
  const off = [ed.on('blocks', dress)];
  /** Tells the game where the letters are, whenever they may have moved. */
  const settle = () => {
    const now = screen.map((id) => ed.views.get(id)?.text.length ?? -1).join() + ed.width + box.clientWidth;
    if (now === seen) return;
    const from = [0];
    const xs = [];
    wide = box.clientWidth;
    for (const id of screen) {
      const v = ed.views.get(id);
      // A line that is scrolled away keeps its place.
      if (!v) return;
      const l = ed.measure(v)[0];
      for (let i = 0; i < v.text.length; i++) {
        const a = l?.x[i] ?? 0;
        xs.push(Math.max(0, Math.min(65535, (((a + (l?.x[i + 1] ?? a)) / 2) * 65536) / wide)));
      }
      from.push(xs.length);
    }
    seen = now;
    war.page(wide / high, from, xs);
  };
  const readMap = () => {
    const t = doc.text(map);
    if (t === drawn) return;
    drawn = t;
    const rows = t.split('\n');
    const w = Math.min(40, Math.max(...rows.map((r) => r.length)));
    const cells = [];
    for (const r of rows.slice(0, 40))
      for (let i = 0; i < w; i++)
        cells.push(
          !r[i] ? 1 : r[i] === FLOOR || /[\s._]/.test(r[i]) ? 0 : /[◆+]/.test(r[i]) ? 2 : /[●*]/.test(r[i]) ? 3 : 1,
        );
    if (w) war.map(w, Uint8Array.from(cells));
  };
  /** Where a number is in the line of numbers, and what it is. What you hold is the one after health. */
  const find = (name) => {
    const t = doc.text(hud);
    const m = t.match(
      name === 'shots' ? /(health\D*\d+\s*[^\d]*?)(\d{1,4})/i : new RegExp('(' + name + '\\D*)(\\d{1,4})', 'i'),
    );
    return m && { at: m.index + m[1].length, n: +m[2], long: m[2].length, of: m };
  };
  const read = (name) => find(name)?.n ?? 0;
  const put = (name, n) => {
    const f = find(name);
    if (!f || f.n === n) return;
    doc.select(hud, f.at, hud, f.at + f.long);
    doc.insert(String(n));
  };
  /** The word between health and the next number: where it is, and which of `ARMS` it names. */
  const word = () => {
    const m = doc.text(hud).match(/(health\D*\d+\s*)([^\d]*?)(?=\s*\d)/i);
    return m && { at: m.index + m[1].length, t: m[2] };
  };
  /** An unknown word changes nothing. */
  const hold = () => {
    const t = word()?.t ?? '';
    const i = ARMS.findIndex((a) => a[2].test(t));
    return i < 0 ? held : i;
  };
  const swap = (i) => {
    const w = word();
    if (!w || i === held) return;
    doc.select(hud, w.at, hud, w.at + w.t.length);
    doc.insert(ARMS[i][0]);
  };
  /** Takes up what the page says you hold. */
  const take = () => {
    const i = hold();
    if (i === held) return false;
    held = i;
    war.arm(i);
    noise.take();
    return true;
  };
  /** Writes what the game did to the map. */
  const redraw = () => {
    const e = war.edits();
    for (let i = 0; i < e.length; i += 3) {
      const rows = drawn.split('\n');
      const at = rows.slice(0, e[i + 1]).reduce((n, r) => n + r.length + 1, 0) + e[i];
      doc.select(map, at, map, at + 1);
      doc.insert(SIGNS[e[i + 2]]);
      drawn = drawn.slice(0, at) + SIGNS[e[i + 2]] + drawn.slice(at + 1);
    }
  };
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const NAP = 'Napoleon ';
  const note = (t) => {
    const n = doc.text(hint);
    if (n === t) return;
    doc.select(hint, 0, hint, n.length);
    doc.insert(t);
  };

  // ── one frame

  /** Runs `f`, paints what the game looks like, and makes one undo step of it all. */
  const frame = (f) => {
    const t = performance.now();
    doc.tick();
    doc.group(() => {
      f();
      const data = war.save();
      // Both answers use the same room, so the picture comes last.
      const cells = war.draw();
      if (cells.length) doc.paint(screen[0], war.palette, cells, { data });
      if (frames % 5 === 0) radar();
    });
    ed.st = null;
    ed.draw();
    ed.kept = ed.sent = ed.saved = ed.state.versions;
    frames++;
    spent = spent * 0.95 + (performance.now() - t) * 0.05;
  };
  const radar = () => {
    const [x, y, , ...men] = war.radar();
    const rows = drawn.split('\n');
    const at = (x, y) => rows.slice(0, y >> 8).reduce((n, r) => n + r.length + 1, 0) + (x >> 8);
    const c = new Map([[at(x, y), 1]]);
    for (let i = 0; i < men.length; i += 2) c.set(at(men[i], men[i + 1]), c.get(at(men[i], men[i + 1])) ?? 2);
    const cells = [];
    let p = 0;
    for (const [k, ink] of [...c].sort((a, b) => a[0] - b[0])) {
      if (k > p) cells.push(k - p, 0);
      cells.push(1, ink);
      p = k + 1;
    }
    if (p < drawn.length) cells.push(drawn.length - p, 0);
    doc.paint(map, [0x17120f, 0xff4a3a], cells);
  };
  const step = (dt) => {
    const shots = read('shots');
    const want = read('soldiers');
    readMap();
    const there = () => (war.radar().length - 3) / 2;
    if (want !== there()) war.muster(want);
    // The squares after his name are his health.
    const his = doc.text(hint);
    if (war.boss && his.startsWith(NAP)) {
      const n = his.split(WALL).length - 1;
      if (n !== war.boss) war.boss = n;
    }
    take();
    const k = (a) => (keys.has(a) ? 1 : 0);
    const ahead = k('up') - k('down') - stick.y;
    const side = k('right') - k('left') + stick.x;
    // Where the page may not hold the mouse, its edges go on turning.
    if (!touch && !document.pointerLockElement && mouse !== null) {
      const e = mouse - 0.5;
      if (Math.abs(e) > 0.3) turn += (e - Math.sign(e) * 0.3) * 14 * dt;
    }
    const spin = turn + (k('cw') - k('ccw')) * 2.4 * dt + stick.turn;
    turn = stick.turn = 0;
    const cost = ARMS[held][1];
    let fire = false;
    if (stick.fire || keys.has('fire')) {
      if (shots >= cost) fire = true;
      else if (performance.now() - (step.last ?? 0) > 330) {
        step.last = performance.now();
        noise.dry();
        note(
          touch
            ? 'Out of shots. Tap the number and type a bigger one.'
            : 'Out of shots. Press Esc and type a bigger number, or take the sabre with 5.',
        );
      }
      // A quick press waits for the gun.
      if (!fire || performance.now() - (stick.at ?? 0) > 400) stick.fire = false;
    }
    const swift = dt;
    if (slow > 0) {
      slow -= dt;
      dt *= 0.28;
    }
    frame(() => {
      if (next !== null) {
        swap(next);
        next = null;
        take();
      }
      const ev = war.step(dt, ahead, side, spin, fire);
      redraw();
      if (phase !== 'play') return;
      sum.time += swift;
      if (ev & 1) {
        stick.fire = false;
        put('shots', shots - cost);
        sum.fired++;
        noise.shot(held);
      }
      const now = there();
      if (ev & 2) noise.fall();
      else if (ev & 32) noise.wound();
      if (now !== read('soldiers')) {
        sum.fell += Math.max(0, read('soldiers') - now);
        put('soldiers', now);
      }
      if (ev & 16) noise.boom();
      if (ev & 8) noise.far();
      if (ev & 1024) noise.slash();
      if (ev & 128) {
        put('health', Math.max(read('health'), Math.min(100, read('health') + 25)));
        noise.eat();
      }
      if (ev & 256) {
        put('shots', read('shots') + 8);
        noise.take();
      }
      if (ev & 512) noise.arrive();
      const boss = war.boss;
      if (boss) note(NAP + WALL.repeat(boss));
      else if (!tip && sum.time > 2.5) {
        tip = 1;
        if (!own) note(TIPS[battle]);
      }
      beat = noise.march(beat, dt, now ? Math.min(1, 0.25 + near() * 0.25 + (boss ? 0.4 : 0)) : 0);
      if (ev & 4) {
        const left = Math.max(0, read('health') - (ev >>> 16));
        put('health', left);
        noise.hurt();
        if (!left) {
          phase = 'fell';
          step.at = performance.now();
          war.fall(true);
          note(touch ? 'You fell. Hold Undo.' : 'You fell. Hold Ctrl Z.');
        }
      }
      if (phase === 'play' && !now) {
        phase = 'peace';
        slow = 0.55;
        step.at = performance.now();
        noise.peace();
        note(
          `Peace after ${clock(sum.time)}. ${sum.fired} shots, ${sum.fell} soldiers${sum.undone >= 0.1 ? `, ${sum.undone.toFixed(1)} seconds taken back` : ''}.`,
        );
        try {
          if (!own) localStorage.setItem(KEY, String((battle + 1) % MAPS.length));
        } catch {}
      }
    });
    if (phase !== 'play' && performance.now() - step.at > (phase === 'fell' ? 1700 : 3200)) {
      running = false;
      if (phase === 'peace') free();
      show();
    }
  };
  /** How many soldiers are close. */
  const near = () => {
    const [x, y, , ...men] = war.radar();
    let n = 0;
    for (let i = 0; i < men.length; i += 2) if (Math.hypot(men[i] - x, men[i + 1] - y) < 1500) n++;
    return n;
  };
  let next = null;
  /** Takes the game back a little, by undoing. */
  const rewind = () => {
    let did = false;
    for (let i = 0; i < 2; i++) did = doc.undo() || did;
    ed.st = null;
    ed.draw();
    ed.kept = ed.sent = ed.saved = ed.state.versions;
    if (did) {
      war.restore(doc.paintData(screen[0]));
      sum.undone += 2 / 60;
    }
    readMap();
    held = hold();
    war.arm(held);
    phase = 'play';
    noise.back(did);
  };

  // ── the clock

  let running = false;
  let back = false;
  let last = 0;
  let ticks = 0;
  let since = 0;
  const loop = (now) => {
    if (stop.signal.aborted) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (ed.gone) return end();
    if (ed.past != null) return;
    try {
      if (back) rewind();
      else if (running) {
        settle();
        step(dt);
      } else return;
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e;
      end();
      return left(e);
    }
    ticks++;
    if (now - since > 500) {
      pace = (ticks * 1000) / (now - since);
      since = now;
      ticks = 0;
      const s = ed.state;
      tell(
        `${Math.round(pace)} frames a second, ${doc.text(screen[0]) ? letters().toLocaleString('en-US') : 0} letters each. ${s.versions.toLocaleString('en-US')} edits in this page.`,
      );
    }
  };
  const letters = () => screen.reduce((n, id) => n + (ed.views.get(id)?.text.length ?? 0), 0);

  // ── hands

  const go = document.createElement('button');
  go.className = 'war-go';
  go.type = 'button';
  const pad = document.createElement('div');
  pad.className = 'war-pad';
  pad.innerHTML =
    '<button type="button" class="war-back">Undo</button><button type="button" class="war-fire">Fire</button>';
  pad.hidden = !touch;
  const panel = document.createElement('div');
  panel.className = 'war-panel';
  const row = document.createElement('div');
  row.className = 'war-more';
  panel.append(go, row);
  host.append(panel, pad);
  /** What to say about the battle, for a post. */
  const result = () =>
    own
      ? `I shot my way through “${place(battle)}” in ${clock(sum.time)}.`
      : `I fought ${place(battle)} inside a text editor: ${sum.fell} soldiers in ${clock(sum.time)}${sum.undone >= 0.1 ? `, ${sum.undone.toFixed(1)} seconds taken back with Ctrl Z` : ''}.`;
  const show = () => {
    panel.hidden = running || back || ed.past != null;
    const how = touch ? 'Left thumb walks, right thumb turns.' : 'W A S D to walk, mouse to turn, click to fire.';
    const title =
      phase === 'fell'
        ? 'You fell'
        : phase === 'peace'
          ? !own && battle + 1 < MAPS.length
            ? `On to ${place(battle + 1)}`
            : 'Play again'
          : frames > 1
            ? 'Resume'
            : own
              ? `Play ${place(battle)}`
              : battle
                ? `On to ${place(battle)}`
                : 'Play War and Peace';
    const small =
      phase === 'fell'
        ? touch
          ? 'Hold Undo to take it back.'
          : 'Hold Ctrl Z to take it back.'
        : phase === 'peace'
          ? `Peace after ${clock(sum.time)}.`
          : `${how} ${touch ? 'Hold Undo' : 'Hold Ctrl Z'} to go back in time.`;
    go.replaceChildren(
      Object.assign(document.createElement('b'), { textContent: title }),
      Object.assign(document.createElement('span'), { textContent: small }),
    );
    go.classList.toggle('war-low', phase === 'fell');
    row.replaceChildren(
      ...(phase === 'fell' ? [] : more(phase === 'peace' ? result() : null)).map(([label, run]) =>
        Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: run }),
      ),
    );
  };
  const shoot = () => {
    stick.fire = true;
    stick.at = performance.now();
  };
  const free = () => document.exitPointerLock?.();
  const begin = () => {
    if (ed.past != null || running) return;
    if (phase === 'peace') {
      if (!own) battle = (battle + 1) % MAPS.length;
      frames = 0;
      write();
      settle();
    } else if (phase === 'fell') return;
    else if (frames > 1) war.restore(doc.paintData(screen[0]));
    ed.root.blur();
    getSelection()?.removeAllRanges();
    box.scrollTop = 0;
    noise.wake();
    keys.clear();
    phase = 'play';
    running = true;
    last = performance.now();
    show();
    if (!touch) Promise.resolve(box.requestPointerLock?.()).catch(() => {});
  };
  const pause = () => {
    if (!running) return;
    running = false;
    keys.clear();
    free();
    ed.emit('change', ed);
    show();
  };
  const inside = (e) => {
    const r = box.getBoundingClientRect();
    return e.clientY >= r.top && e.clientY - r.top + box.scrollTop < high && e.clientX < r.left + box.clientWidth;
  };
  go.onclick = begin;
  on(document, 'pointerlockchange', () => {
    if (!document.pointerLockElement && running && phase === 'play') pause();
  });
  on(window, 'blur', () => {
    back = false;
    pause();
  });
  on(
    window,
    'keydown',
    (e) => {
      if (ed.past != null) return;
      const typing = document.activeElement === ed.root || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
      if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !typing && frames > 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!back) ((back = true), (running = false), show());
        return;
      }
      if (e.key === 'Enter' && !running && !typing && document.activeElement === document.body) {
        e.preventDefault();
        return begin();
      }
      if (!running) return;
      if (e.key === 'Escape') return pause();
      const k = KEYS[e.code];
      if (k === undefined || (e.metaKey && k)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === 'back') ((back = true), (running = false), show());
      else if (k) keys.add(k);
      // A quick press can be over before the next frame.
      if (k === 'fire' && !e.repeat) shoot();
      if (k.startsWith('arm')) next = +k[3];
    },
    { capture: true },
  );
  const resume = () => {
    if (!back) return;
    back = false;
    noise.back(false);
    running = phase === 'play' && frames > 1;
    if (running) war.restore(doc.paintData(screen[0]));
    keys.clear();
    show();
    if (running && !touch && !document.pointerLockElement) Promise.resolve(box.requestPointerLock?.()).catch(() => {});
  };
  on(window, 'keyup', (e) => {
    const k = KEYS[e.code];
    if (k) keys.delete(k);
    if (back && /^(KeyZ|KeyR|Control|Meta)/.test(e.code)) resume();
  });
  on(document, 'mousemove', (e) => {
    mouse = (e.clientX - box.getBoundingClientRect().left) / box.clientWidth;
    if (running && !touch) turn += Math.max(-0.5, Math.min(0.5, e.movementX * 0.0026));
  });
  // Fingers: the left half of the page walks, the right half turns and fires.
  const fingers = new Map();
  on(
    box,
    'pointerdown',
    (e) => {
      if (running && e.pointerType === 'mouse') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (document.pointerLockElement || inside(e)) shoot();
        else pause();
        return;
      }
      if (!inside(e)) return running ? pause() : undefined;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!running) return begin();
      fingers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        at: performance.now(),
        far: 0,
        walk: e.clientX < box.clientWidth / 2,
        last: e.clientX,
      });
      box.setPointerCapture?.(e.pointerId);
    },
    { capture: true },
  );
  for (const n of ['mousedown', 'touchstart', 'touchmove', 'click', 'contextmenu'])
    on(
      box,
      n,
      (e) => {
        const p = e.touches?.[0] ?? e.changedTouches?.[0] ?? e;
        if (!inside(p) && !(running && document.pointerLockElement)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      { capture: true, passive: false },
    );
  on(box, 'pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.far = Math.max(f.far, Math.hypot(e.clientX - f.x, e.clientY - f.y));
    if (f.walk) {
      stick.x = Math.max(-1, Math.min(1, (e.clientX - f.x) / 46));
      stick.y = Math.max(-1, Math.min(1, (e.clientY - f.y) / 46));
    } else stick.turn += (e.clientX - f.last) * 0.0085;
    f.last = e.clientX;
  });
  for (const n of ['pointerup', 'pointercancel'])
    on(box, n, (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      fingers.delete(e.pointerId);
      if (f.walk) stick.x = stick.y = 0;
      if (f.far < 10 && performance.now() - f.at < 260) shoot();
    });
  const [undoB, fireB] = pad.children;
  on(fireB, 'pointerdown', (e) => {
    e.preventDefault();
    if (running) keys.add('fire');
    else begin();
  });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) on(fireB, n, () => keys.delete('fire'));
  on(undoB, 'pointerdown', (e) => {
    e.preventDefault();
    if (frames > 1) ((back = true), (running = false), show());
  });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) on(undoB, n, resume);
  // A click on the map opens or closes a wall.
  on(box, 'click', (e) => {
    const v = ed.views.get(map);
    if (running || !v || !v.el.contains(e.target)) return;
    const o = ed.doc.state();
    if (o.focus !== map || !o.empty) return;
    const r = v.el.getBoundingClientRect();
    const rows = drawn.split('\n');
    const l = ed.measure(v);
    const y = l.findIndex((q) => e.clientY - r.top < q.y + q.h);
    if (y < 0) return;
    const x = l[y].x.findIndex((q, i) => e.clientX - r.left >= q && e.clientX - r.left < l[y].x[i + 1]);
    if (x < 1 || y < 1 || y >= rows.length - 1 || x >= rows[y].length - 1) return;
    const at = l[y].from + x;
    const c = drawn[at] === FLOOR ? WALL : FLOOR;
    ed.run((d) => {
      d.select(map, at, map, at + 1);
      d.insert(c);
    });
    readMap();
    look();
  });
  /** Shows the page as it is, without moving anything. */
  const look = () => {
    settle();
    if (phase === 'idle' || phase === 'play') {
      war.muster(read('soldiers'));
      frame(() => {});
    }
  };
  let sizing;
  on(window, 'resize', () => {
    clearTimeout(sizing);
    sizing = setTimeout(() => {
      if (ed.gone) return;
      // Before the first step the page is set again. In a battle its lines stay and the letters grow.
      if (phase === 'idle') {
        write();
        look();
        ed.forget();
      } else {
        const k = box.clientWidth / wide;
        box.style.setProperty('--war', parseFloat(box.style.getPropertyValue('--war')) * k + 'px');
        high *= k;
      }
    }, 120);
  });
  function end() {
    if (stop.signal.aborted) return;
    stop.abort();
    free();
    noise.stop();
    for (const f of off) f();
    panel.remove();
    pad.remove();
    box.style.removeProperty('--war');
  }
  // The gun in the picture changes with the last letter of its name.
  off.push(
    ed.on('change', () => {
      if (running || back || ed.past != null || phase !== 'play' || ed.gone) return;
      if (take()) queueMicrotask(look);
    }),
  );
  ed.on('destroy', end);
  ed.on('past', () => {
    if (ed.past != null) pause();
    show();
  });

  write();
  // The first picture has to wait until every line is on the page.
  await new Promise((ok) => {
    // Not by animation frames: while the cover turns into the game there are none.
    const wait = (n) => {
      if (!n || ed.gone || screen.every((id) => ed.views.has(id))) return ok();
      ed.draw();
      setTimeout(wait, 12, n - 1);
    };
    wait(60);
  });
  if (ed.gone) return null;
  look();
  ed.forget();
  requestAnimationFrame(loop);
  return {
    war,
    keys,
    stick,
    begin,
    pause,
    end,
    read,
    get phase() {
      return phase;
    },
    get held() {
      return ARMS[held][0];
    },
    get result() {
      return result();
    },
    get frames() {
      return frames;
    },
    get running() {
      return running;
    },
    get cost() {
      return spent;
    },
    get pace() {
      return pace;
    },
    rewind(on) {
      on ? ((back = true), (running = false), show()) : resume();
    },
    turn(x) {
      turn += x;
    },
    get map() {
      return drawn;
    },
  };
}

/** A few sounds, made here. */
function sounds() {
  let c;
  let out;
  let hiss;
  let tape;
  const make = () => {
    c = new (window.AudioContext ?? window.webkitAudioContext)();
    out = c.createGain();
    out.gain.value = 0.5;
    const k = c.createDynamicsCompressor();
    out.connect(k).connect(c.destination);
    hiss = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  const puff = (type, f0, f1, len, gain, q = 0.7) => {
    if (!c) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = hiss;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + len);
  };
  const tone = (type, f0, f1, len, gain, at = 0) => {
    if (!c) return;
    const t = c.currentTime + at;
    const s = c.createOscillator();
    s.type = type;
    s.frequency.setValueAtTime(f0, t);
    s.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(g).connect(out);
    s.start(t);
    s.stop(t + len);
  };
  return {
    wake() {
      try {
        if (!c) make();
        c.resume().catch(() => {});
      } catch {}
    },
    shot(arm = 0) {
      if (arm === 4) return puff('bandpass', 900, 3400, 0.16, 0.8, 1.4);
      if (arm === 5) {
        puff('bandpass', 5200, 2400, 0.3, 0.7, 3);
        return tone('sawtooth', 620, 90, 0.26, 0.16);
      }
      const big = [1, 1.25, 1.5, 2.1][arm];
      puff('lowpass', 5200 / big, 180 / big, 0.42 * big, 1);
      puff('highpass', 2500, 5000, 0.05, 0.6);
      tone('sine', 150 / big, 38 / big ** 0.5, 0.28 * big, 0.9);
    },
    boom() {
      puff('lowpass', 2600, 60, 1.1, 1.3);
      tone('sine', 95, 24, 0.9, 1);
      puff('highpass', 1800, 700, 0.3, 0.25);
    },
    slash() {
      puff('bandpass', 1400, 4200, 0.13, 0.5, 2);
    },
    wound() {
      puff('bandpass', 1500, 500, 0.1, 0.7, 2);
    },
    take() {
      puff('highpass', 3200, 5200, 0.05, 0.4);
      puff('bandpass', 1900, 1500, 0.06, 0.5, 4);
    },
    eat() {
      tone('triangle', 392, 392, 0.14, 0.3);
      tone('triangle', 523, 523, 0.24, 0.3, 0.09);
    },
    arrive() {
      for (const [i, f] of [392, 392, 392, 523.3, 392, 523.3, 659.3].entries())
        tone('sawtooth', f, f, i > 5 ? 0.9 : 0.17, 0.11, i * 0.13);
    },
    /** A drum that plays on with the war, louder when it is close. */
    march(at, dt, loud) {
      const was = Math.floor(at);
      at += dt * 7.6;
      const n = Math.floor(at);
      if (n === was || !loud || !c) return at;
      const k = n % 32;
      if (k % 8 === 0) tone('sine', 82, 40, 0.24, 0.5 * loud);
      const s = 'x...x.x.x.xxx.x.x...x.x.xxxxxxx.'[k];
      if (s === 'x') puff('highpass', 1500, 2600, 0.07, (k % 4 ? 0.1 : 0.2) * loud, 0.6);
      return at;
    },
    far() {
      puff('lowpass', 1500, 140, 0.5, 0.34);
      tone('sine', 100, 40, 0.22, 0.25);
    },
    fall() {
      puff('bandpass', 900, 240, 0.24, 0.9, 2.5);
      tone('sine', 220, 60, 0.18, 0.4, 0.03);
    },
    hurt() {
      tone('sawtooth', 95, 40, 0.3, 0.6);
      puff('lowpass', 700, 90, 0.3, 0.9);
    },
    dry() {
      puff('highpass', 3800, 2600, 0.03, 0.5);
    },
    peace() {
      for (const [i, f] of [196, 246.9, 293.7, 392].entries()) tone('triangle', f, f, 3.4, 0.2, i * 0.16);
    },
    back(on) {
      if (!c) return;
      if (on && !tape) {
        tape = c.createBufferSource();
        tape.buffer = hiss;
        tape.loop = true;
        tape.playbackRate.value = 0.5;
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 3;
        f.frequency.setValueAtTime(500, c.currentTime);
        f.frequency.linearRampToValueAtTime(2600, c.currentTime + 2.5);
        const g = c.createGain();
        g.gain.value = 0.28;
        tape.connect(f).connect(g).connect(out);
        tape.start();
      } else if (!on && tape) {
        tape.stop();
        tape = null;
      }
    },
    stop() {
      c?.close().catch(() => {});
      c = null;
    },
  };
}
