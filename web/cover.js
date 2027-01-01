/** The cover of the guide is a window on the war: the game plays by itself behind the title, drawn with
 *  the letters of the novel, and the cover drips on the page below. A click on it fires. */
import { load, MAPS, War } from './war.js';

const RED = '#d5180f';
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** The colors of the game on a red cover: paper is the cover, walls go into the dark, coats are black. */
const inks = () => {
  const mix = (t) => {
    const a = [0xd5, 0x18, 0x0f];
    const b = [0x3d, 0x05, 0x03];
    return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join()})`;
  };
  const c = ['']; // 0 is the paper
  for (let i = 1; i <= 15; i++) c.push(mix((i / 15) ** 0.9 * 0.92));
  c[15] = '#150202';
  for (let i = 16; i <= 23; i++)
    c.push(['#ffb9ae', '#ffb9ae', '#ff7d6c', '#1d0303', '#1d0303', '#120101', '#0b0000', '#000'][i - 16]);
  // White is for the words.
  c.push('#ffb9ae', '#f4604e', '#e9402f');
  return c;
};

/** Puts the war on the cover of `ed`, until the page is left. */
export async function cover(ed) {
  const [module, text] = await load();
  await document.fonts?.load('500 9px "Hanken Grotesk"').catch(() => {});
  if (ed.gone) return;
  const box = ed.scroller;
  const c = document.createElement('canvas');
  c.className = 'rb-under cover';
  c.setAttribute('aria-hidden', 'true');
  box.prepend(c);
  const g = c.getContext('2d');
  const letters = document.createElement('canvas');
  const war = new War(module);
  const INK = inks();
  const DRIP = 150;
  const stop = new AbortController();
  const on = (t, n, f, o) => t.addEventListener(n, f, { signal: stop.signal, passive: true, ...o });

  // ── the size of the cover, and its letters

  let w = 0;
  let h = 0;
  let k = 1;
  let wide = 1; // the war is wider than the cover, so that it stands right of the title
  let from = [];
  let at = [];
  let size = 9;
  const end = () => box.querySelector('.rb-lead-end') ?? box.querySelector('.rb-lead');
  const fit = () => {
    const e = end();
    if (!e || ed.past != null) return false;
    const nw = box.clientWidth;
    const nh = Math.round(e.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop);
    if (nw < 1 || nh < 1) return false;
    if (nw === w && nh === h) return true;
    w = nw;
    h = nh;
    k = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(w * k);
    c.height = Math.round((h + DRIP) * k);
    c.style.cssText = `top:0;width:${w}px;height:${h + DRIP}px`;
    size = w < 600 ? 6.5 : 8;
    wide = w < 760 ? w * 1.15 : w * 1.6;
    // The lines of the novel, as far as the cover goes.
    letters.width = c.width;
    letters.height = Math.round(h * k);
    const q = letters.getContext('2d');
    q.setTransform(k, 0, 0, k, 0, 0);
    q.font = `500 ${size}px "Hanken Grotesk", system-ui, sans-serif`;
    q.textBaseline = 'middle';
    q.fillStyle = 'rgb(66 4 1 / 0.5)';
    const words = text[0][1].split(' ');
    const gap = q.measureText(' ').width;
    const rows = Math.min(128, Math.ceil(h / size));
    from = [0];
    at = [];
    let i = 0;
    const known = new Map();
    const len = (s) => known.get(s) ?? (known.set(s, q.measureText(s).width), known.get(s));
    for (let y = 0; y < rows; y++) {
      let x = -((y * 37) % 60);
      while (x < wide) {
        const s = words[i++ % words.length];
        if (x < w) q.fillText(s, x, (y + 0.5) * size);
        for (const l of s + ' ') {
          const n = len(l);
          if (x >= 0 && x < wide) at.push(((x + n / 2) / wide) * 65535);
          x += n;
        }
        if (!s) x += gap;
      }
      from.push(at.length);
    }
    war.page(wide / (rows * size), from, at);
    melt();
    return true;
  };

  // ── the war

  const MAP = MAPS[0].split('\n');
  const W = MAP[0].length;
  const wall = (x, y) => MAP[y]?.[x] === '#' || MAP[y]?.[x] === undefined;
  war.map(
    W,
    Uint8Array.from(MAP.join(''), (s) => (s === '#' ? 1 : 0)),
  );
  war.start(1.5, 1.5, 0.03, 20);
  war.muster(7);
  let look = 0; // where the pointer pulls the view
  let pull = 0;
  let wander = 0;
  let calm = 0;
  let shots = 0;
  /** The next place on the way to the nearest soldier. */
  const way = (x, y, men) => {
    const goal = new Set();
    for (let i = 0; i < men.length; i += 2) goal.add((men[i + 1] >> 8) * W + (men[i] >> 8));
    const s = (y | 0) * W + (x | 0);
    const before = new Map([[s, -1]]);
    const q = [s];
    for (const p of q) {
      if (goal.has(p) && p !== s) {
        let n = p;
        while (before.get(n) !== s) n = before.get(n);
        return [(n % W) + 0.5, Math.floor(n / W) + 0.5];
      }
      for (const d of [1, -1, W, -W]) {
        const n = p + d;
        if (before.has(n) || wall(n % W, Math.floor(n / W))) continue;
        before.set(n, p);
        q.push(n);
      }
    }
    return null;
  };
  const turnTo = (a, b) => {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  };
  const move = (dt) => {
    const r = war.radar();
    const x = r[0] / 256;
    const y = r[1] / 256;
    const a = r[2] / 1000 - Math.PI;
    const men = r.slice(3);
    wander += dt;
    if (!men.length) {
      calm += dt;
      if (calm > 1.2) ((calm = 0), war.muster(7));
    }
    // A soldier in sight is what it looks at. Otherwise it goes to one.
    let aim = null;
    let near = 99;
    for (let i = 0; i < men.length; i += 2) {
      const dx = men[i] / 256 - x;
      const dy = men[i + 1] / 256 - y;
      const d = Math.hypot(dx, dy);
      let seen = d < near && d < 9;
      for (let j = 1; seen && j < d * 6; j++)
        seen = !wall(Math.floor(x + (dx * j) / (d * 6)), Math.floor(y + (dy * j) / (d * 6)));
      if (seen) ((near = d), (aim = Math.atan2(dy, dx)));
    }
    const step = aim === null && men.length ? way(x, y, men) : null;
    const goal = aim ?? (step ? Math.atan2(step[1] - y, step[0] - x) : a + 0.2);
    const off = turnTo(a - pull, goal);
    pull += (look - pull) * Math.min(1, dt * 4);
    const spin = Math.max(-2.2 * dt, Math.min(2.2 * dt, off * dt * 3.4)) + (look - pull) * Math.min(1, dt * 4);
    const go = step ? (Math.abs(off) < 0.6 ? 0.55 : 0.1) : aim !== null && near > 4.5 ? 0.35 : 0;
    const ready = aim !== null && near < 6 && Math.abs(turnTo(a, aim)) < 0.06 && wander > 1.5;
    if (ready) wander = 0;
    war.arm(1);
    war.step(dt, go, aim !== null ? Math.sin(performance.now() / 900) * 0.25 : 0, spin, ready || shots > 0);
    shots = 0;
    war.edits();
  };

  // ── what drips

  /** Each drip: where, how wide, how long it gets, and its phase. */
  let edge = [];
  let title = [];
  let drops = [];
  let sway = 0;
  let speed = 0;
  let top = box.scrollTop;
  const pour = () => {
    edge = [];
    // Random, but the same for the same width.
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let x = 12; x < w - 8;) {
      const wd = 9 + r() * r() * 30;
      edge.push({ x, w: wd, long: 16 + r() * r() * 124, t: r() * 6, v: 0.25 + r() * 0.5, len: 0, pull: 0 });
      x += wd + 10 + r() * 64;
    }
  };
  /** The white title melts a little: a drip under some of the letters. */
  const melt = () => {
    pour();
    title = [];
    const e = box.querySelector('.rb-top');
    if (!e) return;
    const home = box.getBoundingClientRect();
    const range = document.createRange();
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    const st = getComputedStyle(e);
    const px = parseFloat(st.fontSize);
    const q = document.createElement('canvas');
    for (let n = walk.nextNode(); n; n = walk.nextNode())
      for (let i = 0; i < n.length && title.length < 40; i++) {
        if (!n.data[i].trim()) continue;
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        const b = range.getBoundingClientRect();
        if (b.width < 8) continue;
        // Where the letter ends at the bottom: drawn once, and read column by column.
        q.width = Math.ceil(b.width) + 8;
        q.height = Math.ceil(px * 1.5);
        const z = q.getContext('2d', { willReadFrequently: true });
        z.font = `${st.fontWeight} ${px}px ${st.fontFamily}`;
        z.fillText(n.data[i], 4, px);
        const d = z.getImageData(0, 0, q.width, q.height).data;
        const low = [];
        for (let x = 0; x < q.width; x++) {
          let y = q.height - 1;
          while (y > 0 && d[(y * q.width + x) * 4 + 3] < 128) y--;
          low.push(y);
        }
        const deep = Math.max(...low);
        const room = low.flatMap((y, x) => (y > deep - px * 0.035 ? [x] : []));
        // The font puts its baseline in the middle of the line, by its ascent and descent.
        const m = z.measureText('x');
        const base = (b.top + b.bottom) / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
        const count = b.width > px * 0.3 ? 2 : 1;
        for (let j = 0; j < count; j++) {
          const x = room[Math.floor(room.length * (count === 1 ? 0.5 : j ? 0.8 : 0.22))];
          title.push({
            x: b.left - home.left + x - 4,
            y: base - home.top + box.scrollTop + (low[x] - px) - px * 0.03,
            w: px * (0.022 + ((i * 7 + j * 3) % 5) * 0.005),
            long: px * (0.05 + (((i * 13 + j * 29) % 11) / 11) ** 2 * 0.24),
            t: (i * 2.1 + j * 3.7) % 6,
            v: 0.3 + ((i + j * 2) % 4) * 0.1,
            len: 0,
          });
        }
      }
  };
  /** One drip: narrow at the neck, round at the end. */
  const hang = (x, y, wd, len) => {
    const r = wd / 2;
    const e = Math.min(r * 1.6, 14);
    g.moveTo(x - r - e, y - 1);
    g.quadraticCurveTo(x - r, y, x - r * 0.86, y + Math.min(len * 0.5, e));
    g.lineTo(x - r * 0.8, y + Math.max(0, len - r));
    g.bezierCurveTo(
      x - r * 1.25,
      y + len + r * 0.9,
      x + r * 1.25,
      y + len + r * 0.9,
      x + r * 0.8,
      y + Math.max(0, len - r),
    );
    g.lineTo(x + r * 0.86, y + Math.min(len * 0.5, e));
    g.quadraticCurveTo(x + r, y, x + r + e, y - 1);
  };
  const flow = (d, dt, t, more = 0) => {
    d.t += dt * d.v;
    // Grows slowly, lets go, and grows again.
    const c = (d.t / 6) % 1;
    const full = d.long * (0.35 + 0.65 * (c < 0.82 ? (c / 0.82) ** 1.6 : 1 - ((c - 0.82) / 0.18) ** 0.5)) + more;
    const was = d.c ?? c;
    d.c = c;
    d.len += (full - d.len) * Math.min(1, dt * (c > 0.82 ? 9 : 5));
    return was < 0.82 && c >= 0.82;
  };

  // ── one picture

  const began = performance.now();
  const paint = (dt, now) => {
    const t = (now - began) / 1000;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h + DRIP);
    g.fillStyle = RED;
    g.fillRect(0, 0, w, h);
    // The war, letter by letter.
    const cells = war.draw();
    const y1 = from.length - 1;
    let n = 0;
    let y = 0;
    const sx = wide / 65535;
    for (let i = 0; i < cells.length && y < y1; i += 2) {
      let left = cells[i];
      const ink = INK[cells[i + 1]];
      while (left > 0 && y < y1) {
        const m = Math.min(left, from[y + 1] - n);
        if (ink && m) {
          const a = n > from[y] ? (at[n - 1] + at[n]) / 2 : 0;
          const e = n + m < from[y + 1] ? (at[n + m - 1] + at[n + m]) / 2 : 65535;
          if (a * sx < w) {
            g.fillStyle = ink;
            g.fillRect(a * sx, y * size, (e - a) * sx + 0.4, size + 0.4);
          }
        }
        n += m;
        left -= m;
        while (y < y1 && n >= from[y + 1]) y++;
      }
    }
    // It comes out of the red: dark where the words are, and all red at the edge that drips.
    const veil = g.createLinearGradient(0, 0, w, 0);
    const in_ = Math.min(1, t / 1.6);
    veil.addColorStop(0, `rgb(213 24 15 / ${1 - 0.3 * in_})`);
    veil.addColorStop(w < 760 ? 0.9 : 0.42, `rgb(213 24 15 / ${1 - (w < 760 ? 0.42 : 0.62) * in_})`);
    veil.addColorStop(w < 760 ? 1 : 0.68, `rgb(213 24 15 / ${1 - (w < 760 ? 0.5 : 1) * in_})`);
    g.fillStyle = veil;
    g.fillRect(0, 0, w, h);
    const foot = g.createLinearGradient(0, h - 74, 0, h);
    foot.addColorStop(0, 'rgb(213 24 15 / 0)');
    foot.addColorStop(0.85, RED);
    g.fillStyle = foot;
    g.fillRect(0, h - 74, w, 75);
    g.drawImage(letters, 0, 0, w, h);
    g.clearRect(0, h, w, DRIP);
    // The title melts.
    g.fillStyle = '#fff';
    g.beginPath();
    for (const d of title) {
      if (dt) flow(d, dt, t);
      else d.len = d.long * 0.6;
      hang(d.x, d.y, d.w, d.len * Math.min(1, t / 2.5 + (dt ? 0 : 1)));
    }
    g.fill();
    // And the cover drips on the page.
    g.fillStyle = RED;
    g.beginPath();
    for (const d of edge) {
      const far = Math.min(DRIP - 22, d.long * (0.4 + sway * 1.5) - d.long * 0.4);
      const go = dt ? flow(d, dt, t, far) : ((d.len = d.long * 0.7), false);
      const len = Math.min(DRIP - 20, d.len * Math.min(1, t / 1.8 + (dt ? 0 : 1)));
      hang(d.x, h, d.w, len);
      if (go && len > 18) drops.push({ x: d.x, y: h + len, r: d.w * 0.3, v: 30 });
    }
    g.fill();
    g.beginPath();
    for (const d of drops) {
      d.v += 900 * dt;
      d.y += d.v * dt;
      const r = d.r * Math.max(0, Math.min(1, (h + DRIP - d.y) / 60));
      g.moveTo(d.x + r, d.y);
      g.ellipse(d.x, d.y, r, r * (1 + Math.min(1.2, d.v / 500)), 0, 0, 7);
    }
    g.fill();
    drops = drops.filter((d) => d.y < h + DRIP);
  };

  let last = 0;
  let odd = false;
  const loop = (now) => {
    if (stop.signal.aborted) return;
    if (ed.gone) return stop.abort();
    requestAnimationFrame(loop);
    const s = box.scrollTop;
    if (s > h + DRIP || document.hidden || ed.past != null) return void ((last = now), (top = s));
    // A picture every other time is enough here, also on fast screens.
    if ((odd = !odd) && now - last < 24) return;
    const dt = Math.min(0.06, (now - last) / 1000 || 0.016);
    last = now;
    speed += ((s - top) / dt - speed) * 0.2;
    top = s;
    sway += (Math.min(1.4, Math.max(0, speed) / 900) - sway) * Math.min(1, dt * 6);
    if (!fit()) return;
    move(dt);
    paint(dt, now);
  };
  on(box, 'pointermove', (e) => {
    const r = box.getBoundingClientRect();
    look = e.clientY - r.top + box.scrollTop < h ? ((e.clientX - r.left) / w - 0.5) * 0.9 : 0;
  });
  on(box, 'pointerleave', () => (look = 0));
  on(box, 'pointerdown', (e) => {
    const r = box.getBoundingClientRect();
    if (e.button || e.target.closest?.('a') || e.clientY - r.top + box.scrollTop > h) return;
    shots = 1;
  });
  ed.on('destroy', () => stop.abort());
  if (!fit()) return;
  box.classList.add('alive');
  if (still.matches) {
    // No motion: one picture, and again when the size changes.
    for (let i = 0; i < 40; i++) move(0.03);
    const draw = () => fit() && paint(0, performance.now() + 9000);
    draw();
    ed.on('blocks', () => requestAnimationFrame(draw));
    on(window, 'resize', () => requestAnimationFrame(draw));
  } else requestAnimationFrame(loop);
  return { stop: () => stop.abort(), war, canvas: c };
}
