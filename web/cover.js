/** The cover of the guide: two small armies fight over the first line of the novel. The line is made of
 *  real letters, a shell throws them in the air and they come back. Who falls feeds the blood that runs
 *  from the edge of the cover on the page below. A click calls a shell. */
const RED = '#d5180f';
const INK = '#1b0302';
const SKIN = '#ffc9b8';
const LINE =
  '“Well, Prince, so Genoa and Lucca are now just family estates of the Buonapartes. But I warn you, if you don’t tell me that this means war, if you still try to defend the infamies and horrors perpetrated by that Antichrist, I really believe he is Antichrist, I will have nothing more to do with you. ';
const DRIP = 150;
const TAU = Math.PI * 2;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => t * t * (3 - 2 * t);
const any = (a, b) => a + Math.random() * (b - a);

/** Puts the battle on the cover of `ed`, until the page is left. */
export async function cover(ed) {
  await document.fonts?.load('600 15px "Hanken Grotesk"').catch(() => {});
  if (ed.gone) return;
  const box = ed.scroller;
  const c = document.createElement('canvas');
  c.className = 'rb-under cover';
  c.setAttribute('aria-hidden', 'true');
  box.prepend(c);
  const g = c.getContext('2d');
  const stop = new AbortController();
  const on = (t, n, f) => t.addEventListener(n, f, { signal: stop.signal, passive: true });

  let w = 0;
  let h = 0;
  let k = 1;
  let u = 1; // one unit of the drawings, a soldier is 40 of them
  let floor = 0; // where the boots stand
  let now = 0;

  // ── the first line of the novel

  let letters = [];
  const write = () => {
    const size = Math.round(17 * u);
    g.font = `600 ${size}px "Hanken Grotesk", system-ui, sans-serif`;
    letters = [];
    let x = -6;
    for (let i = 0; x < w + 10; i++) {
      const s = LINE[i % LINE.length];
      const wd = g.measureText(s).width;
      if (s.trim()) letters.push({ s, x: x + wd / 2, dx: 0, dy: 0, a: 0, vx: 0, vy: 0, va: 0, up: false });
      x += wd + 0.2;
    }
    letters.size = size;
  };
  const moveLetters = (dt) => {
    for (const l of letters) {
      if (l.up) {
        l.vy += 620 * dt;
        l.dx += l.vx * dt;
        l.dy += l.vy * dt;
        l.a += l.va * dt;
        // Back on the line, each letter slides home to its place, as after an undo.
        if (l.dy > 0 && l.vy > 0) ((l.dy = 0), (l.up = false));
      } else if (l.dx || l.a) {
        const e = Math.exp(-dt * 5);
        l.a = Math.atan2(Math.sin(l.a), Math.cos(l.a)) * e;
        l.dx = Math.abs(l.dx) < 0.1 && Math.abs(l.a) < 0.01 ? ((l.a = 0), 0) : l.dx * e;
      }
    }
  };
  const drawLetters = () => {
    g.font = `600 ${letters.size}px "Hanken Grotesk", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff';
    const y = h - 9 * u;
    for (const l of letters) {
      if (!l.a && !l.dx && !l.dy) {
        g.fillText(l.s, l.x, y);
        continue;
      }
      g.save();
      g.translate(l.x + l.dx, y + l.dy - 4 * u);
      g.rotate(l.a);
      g.fillText(l.s, 0, 4 * u);
      g.restore();
    }
  };

  // ── the armies

  /** Side 1 comes from the left in black, side -1 from the right in white. */
  const coat = (s) => (s > 0 ? INK : '#fff');
  const trim = (s) => (s > 0 ? '#fff' : INK);
  const pack = (s) => (s > 0 ? '#5c0a06' : '#ffb3a4');
  let men = [];
  let riders = [];
  let shells = [];
  let puffs = [];
  let bits = [];
  const guns = [
    { side: 1, x: 0, back: 0, wait: 3.5 },
    { side: -1, x: 0, back: 0, wait: 6 },
  ];
  const count = () => clamp(Math.round(w / 92), 4, 15);
  const gap = () => 17 * u;
  /** Where soldier `i` of a side stands: the first one is nearest to the enemy. */
  const post = (side, i) => w / 2 - side * (w * (w < 700 ? 0.13 : 0.15) + i * gap());
  const recruit = (side, away = 0) => {
    const have = men.filter((m) => m.side === side && m.st !== 'down').length;
    const n = count() - have;
    // Those who stand close up, and the new ones come behind them.
    men
      .filter((m) => m.side === side && m.st !== 'down')
      .sort((a, b) => (b.x - a.x) * side)
      .forEach((m, i) => (m.to = post(side, i)));
    for (let i = 0; i < n; i++) {
      const to = post(side, have + i);
      men.push({
        side,
        to,
        x: side > 0 ? Math.min(-20 * u, to) - away - i * gap() : Math.max(w + 20 * u, to) + away + i * gap(),
        st: 'march',
        t: any(0, 0.2),
        wait: any(0.3, 2.4),
        flag: have + i === 2,
        drum: have + i === 4,
        step: i * 0.5,
      });
    }
  };
  const feed = (x, n) => {
    let best = null;
    for (const d of edge) if (!best || Math.abs(d.x - x) < Math.abs(best.x - x)) best = d;
    if (best) best.more = Math.min(DRIP * 0.6, best.more + n);
  };
  const splash = (x, y, n, force = 1) => {
    for (let i = 0; i < n; i++)
      bits.push({ x, y, vx: any(-70, 70) * force, vy: any(-170, -30) * force, r: any(0.8, 2.3) * u, life: 1 });
  };
  const smoke = (x, y, r, vx = 0) => puffs.push({ x, y, r, vx, t: 0, long: any(0.45, 1.05) });
  const fell = (m, from, hard = 0) => {
    if (m.st === 'down') return;
    Object.assign(m, { st: 'down', t: 0, way: Math.sign(m.x - from) || -m.side, hard, vy: -hard, y: 0, paid: false });
    splash(m.x, floor - 24 * u, 7);
  };
  const burst = (x) => {
    for (let i = 0; i < 9; i++) smoke(x + any(-14, 14) * u, floor - any(0, 22) * u, any(7, 15) * u, any(-26, 26));
    bits.push({ flash: true, x, y: floor - 8 * u, r: 30 * u, life: 1 });
    for (const m of men) if (Math.abs(m.x - x) < 30 * u) fell(m, x, any(120, 230) * u);
    for (const r of riders) if (Math.abs(r.x - x) < 30 * u) r.hit = true;
    for (const l of letters) {
      const d = (l.x - x) / (46 * u);
      if (Math.abs(d) > 1) continue;
      const f = (1 - Math.abs(d)) * any(0.7, 1.2);
      Object.assign(l, { up: true, vy: -330 * f * u - 40, vx: d * 130 * u + any(-20, 20), va: any(-9, 9) * f });
    }
  };
  /** A shell from one side to a place on the line. */
  const shoot = (gun, to) => {
    gun.back = 1;
    const x0 = gun.x + gun.side * 24 * u;
    const y0 = floor - 15 * u;
    for (let i = 0; i < 5; i++) smoke(x0 + gun.side * i * 4 * u, y0, any(4, 9) * u, gun.side * any(20, 70));
    shells.push({ x0, y0, to, t: 0, long: clamp(Math.abs(to - x0) / (620 * u), 0.55, 1.5) });
  };

  const fight = (dt) => {
    const alive = { 1: [], '-1': [] };
    for (const m of men) if (m.st !== 'down') alive[m.side].push(m);
    const ready = alive[1].some((m) => m.st !== 'march') && alive[-1].some((m) => m.st !== 'march');
    for (const m of men) {
      m.t += dt;
      if (m.st === 'down') {
        if (m.vy || m.y < 0) {
          m.vy += 620 * dt;
          m.y = Math.min(0, m.y + m.vy * dt);
          m.x += m.way * 50 * dt;
          if (m.y === 0) m.vy = 0;
        } else if (m.t > 0.9 && !m.paid) {
          m.paid = true;
          feed(m.x, 34);
        }
        continue;
      }
      const d = m.to - m.x;
      if (Math.abs(d) > 1.5) {
        m.st = 'march';
        m.x += Math.sign(d) * Math.min(Math.abs(d), 52 * u * dt);
        m.step += dt * 9;
      } else if (m.st === 'march') ((m.st = 'load'), (m.t = 0));
      else if (m.st === 'load') {
        if (ready && !m.flag && !m.drum && m.t > m.wait) ((m.st = 'aim'), (m.t = 0));
      } else if (m.st === 'aim' && m.t > 0.55) {
        m.st = 'fire';
        m.t = 0;
        const mx = m.x + m.side * 25 * u;
        const my = floor - 27.5 * u;
        smoke(mx + m.side * 3 * u, my, 4.5 * u, m.side * 34);
        smoke(mx + m.side * 8 * u, my - 1, 3 * u, m.side * 60);
        const foe = alive[-m.side];
        if (foe.length && Math.random() < 0.34) fell(foe[Math.floor(Math.random() ** 1.6 * foe.length)], m.x);
      } else if (m.st === 'fire' && m.t > 0.35) ((m.st = 'load'), (m.t = 0), (m.wait = any(1.6, 3.6)));
    }
    men = men.filter((m) => m.st !== 'down' || m.t < 2.6);
    // Too few left: the cavalry rides, and new ranks march in behind it.
    for (const side of [1, -1]) {
      if (alive[side].length > count() * 0.45 || riders.some((r) => r.side === side)) continue;
      if (men.some((m) => m.side === side && m.st === 'march')) continue;
      const n = w < 700 ? 1 : 3;
      for (let i = 0; i < n; i++)
        riders.push({
          side,
          x: side > 0 ? -60 * u - i * 52 * u : w + 60 * u + i * 52 * u,
          step: i * 1.7,
          end: any(0.62, 0.95),
        });
      recruit(side, 130 * u);
    }
    for (const r of riders) {
      r.x += r.side * 250 * u * dt;
      r.step += dt * 15;
      for (const m of alive[-r.side])
        if (Math.abs(m.x - r.x) < 13 * u && m.st !== 'down') ((r.cut = 0.25), fell(m, r.x, 90 * u));
      r.cut = Math.max(0, (r.cut ?? 0) - dt);
      const far = r.side > 0 ? r.x / w : 1 - r.x / w;
      if (!r.hit && far > r.end) r.hit = true;
      if (r.hit && !r.off) {
        r.off = true;
        splash(r.x, floor - 30 * u, 12);
        feed(r.x, 46);
      }
      if (r.off) r.fade = (r.fade ?? 1) - dt * 1.6;
    }
    riders = riders.filter((r) => (r.fade ?? 1) > 0 && r.x > -400 * u && r.x < w + 400 * u);
    for (const gun of guns) {
      gun.x = gun.side > 0 ? Math.max(20 * u, w * 0.045) : w - Math.max(20 * u, w * 0.045);
      gun.back = Math.max(0, gun.back - dt * 1.7);
      if (ready && (gun.wait -= dt) < 0) {
        gun.wait = any(5, 9);
        const foe = alive[-gun.side];
        if (foe.length) shoot(gun, foe[Math.floor(Math.random() * foe.length)].x + any(-12, 12));
      }
    }
    for (const s of shells) if ((s.t += dt / s.long) >= 1) burst(s.to);
    shells = shells.filter((s) => s.t < 1);
    for (const p of puffs) {
      p.t += dt / p.long;
      p.x += p.vx * dt;
      p.vx *= Math.exp(-dt * 3);
      p.y -= 13 * dt;
      p.r += 5 * u * dt;
    }
    puffs = puffs.filter((p) => p.t < 1);
    for (const b of bits) {
      if (b.flash) b.life -= dt * 7;
      else {
        b.vy += 560 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y > floor + 4 * u) b.life = 0;
      }
    }
    bits = bits.filter((b) => b.life > 0);
  };

  // ── how they look: `at` puts the pen at a place, looking to one side, in units

  const at = (x, y, side, a, f) => {
    g.save();
    g.translate(x, y);
    g.scale(u * side, u);
    if (a) g.rotate(a);
    f();
    g.restore();
  };
  const line = (color, wd, ...p) => {
    g.strokeStyle = color;
    g.lineWidth = wd;
    g.beginPath();
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.stroke();
  };
  const shape = (color, ...p) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath();
    g.fill();
  };
  const dot = (color, x, y, r, r2 = r) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, r, r2, 0, 0, TAU);
    g.fill();
  };
  /** From the belt up, for those on foot and on horses. */
  const bust = (side) => {
    shape(coat(side), -3.6, -15, 3.8, -15, 4.6, -28, 2.4, -30.5, -2.6, -30.5, -4.4, -28);
    line(trim(side), 1.3, -3.4, -28.5, 3.6, -17);
    line(trim(side), 1.3, -3.6, -16, 3.8, -16);
    dot(SKIN, 0.8, -32.6, 2.9);
    shape(INK, -3.4, -33.6, 4.4, -33.6, 5, -41, -3.9, -41);
    line(side > 0 ? '#fff' : SKIN, 1.1, -3.4, -34.6, 4.6, -34.6);
    line('#fff', 1.9, 0.9, -41, 0.9, -45);
  };
  const soldier = (m) => {
    const walk = m.st === 'march' ? Math.sin(m.step) : 0;
    const look = m.st === 'march' ? Math.sign(m.to - m.x) || m.side : m.side;
    let a = 0;
    let sink = 0;
    if (m.st === 'down') {
      a = (Math.PI / 2) * ease(clamp(m.t / 0.42, 0, 1)) * m.way * look * 0.98;
      sink = ease(clamp((m.t - 1.1) / 1.3, 0, 1)) * 12 * u;
    }
    at(m.x, floor + (m.y ?? 0) + sink - Math.abs(walk) * 1.1 * u, look, a, () => {
      const leg = trim(m.side);
      for (const s of [-1, 1]) {
        const x = s * walk * 5.4 + (m.st === 'aim' || m.st === 'fire' ? s * 3.4 : s * 1.4);
        line(leg, 3.5, s * 0.9, -15, x * 0.7, -7, x, -1.6);
        line(INK, 3.3, x * 0.86, -4.4, x, -1.4, x + 2, -1.2);
      }
      if (!m.drum) shape(pack(m.side), -7.6, -28, -3.6, -28, -3.6, -19.5, -7.6, -19.5);
      bust(m.side);
      const arm = coat(m.side);
      if (m.flag) {
        const t = now * 5 + m.x * 0.02;
        line(INK, 1.3, 4.6, -10, 4.6, -62);
        g.fillStyle = m.side > 0 ? '#fff' : INK;
        g.beginPath();
        g.moveTo(4.6, -61);
        for (let i = 1; i <= 8; i++) g.lineTo(4.6 - i * 2.7, -61 + Math.sin(t - i * 0.7) * i * 0.24);
        for (let i = 8; i >= 0; i--) g.lineTo(4.6 - i * 2.7, -47 + Math.sin(t - i * 0.7) * i * 0.24);
        g.fill();
        // A drop, the arms of both.
        const y = -53.4 + Math.sin(t - 2.8) * 0.9;
        g.fillStyle = RED;
        g.beginPath();
        g.moveTo(-6.2, y - 4.6);
        g.bezierCurveTo(-3.4, y - 0.8, -2.8, y + 0.6, -2.8, y + 1.7);
        g.arc(-6.2, y + 1.7, 3.4, 0, Math.PI);
        g.bezierCurveTo(-9.6, y + 0.6, -9, y - 0.8, -6.2, y - 4.6);
        g.fill();
        line(arm, 2.5, 1, -27, 4.6, -22);
      } else if (m.drum) {
        const b = Math.sin(now * 16 + m.x) * 2;
        shape('#fff', 2.6, -21, 10.4, -21, 10.4, -13, 2.6, -13);
        line(INK, 1.1, 2.6, -21, 10.4, -21);
        line(INK, 1.1, 2.6, -13, 10.4, -13);
        line(INK, 0.8, 2.6, -20, 6.5, -14, 10.4, -20);
        line(arm, 2.4, 1, -27, 5, -24 + b * 0.5);
        line('#fff', 0.9, 5, -24 + b * 0.5, 9, -22.4 + b);
      } else if (m.st === 'aim' || m.st === 'fire') {
        const e = m.st === 'aim' ? ease(clamp(m.t / 0.25, 0, 1)) : 1;
        const kick = m.st === 'fire' ? 2.6 * Math.exp(-m.t * 9) : 0;
        g.save();
        g.translate(-kick, -27.5);
        g.rotate((1 - e) * -1.1);
        line(INK, 1.9, -1, 0.6, 21, 0);
        line('#fff', 0.9, 21, -0.4, 26, -0.4);
        line(INK, 2.9, -2, 1.4, 5, 0.9);
        g.restore();
        line(arm, 2.5, 0.6, -27, 5 - kick, -24.6, 10 - kick, -27);
        if (m.st === 'fire' && m.t < 0.09) {
          shape('#fff', 24, -27.8, 30, -32, 31, -28.9, 40, -27.8, 31, -26.6, 30, -23.4);
        }
      } else if (m.st === 'down') {
        line(INK, 1.9, 7, -6, 9, -30);
        line(arm, 2.5, 1, -27, 7, -31);
      } else {
        const b = m.st === 'load' ? 0 : walk * 0.5;
        line(INK, 1.9, 4.6, -12 + b, -5.4, -40 + b);
        line('#fff', 0.9, -5.4, -40 + b, -7.2, -45 + b);
        line(arm, 2.5, 1.4, -27, 5, -20, 2.4, -17);
      }
    });
  };
  const rider = (r) => {
    g.globalAlpha = clamp(r.fade ?? 1, 0, 1);
    const q = r.step;
    const a = Math.sin(q) * 0.07 + (r.off ? (1 - (r.fade ?? 1)) * 0.9 : 0);
    at(r.x, floor - 2 * u - Math.max(0, Math.cos(q)) * 5 * u, r.side, a, () => {
      const hide = r.side > 0 ? INK : '#fff';
      // Four legs, two and two.
      for (const [x, p, s] of [
        [-12, 0, 1],
        [-9, 0.5, 1],
        [10, 2.3, -1],
        [13, 2.8, -1],
      ]) {
        const f = Math.sin(q + p);
        const bend = Math.cos(q + p);
        line(hide, 2.7, x, -14, x + f * 5, -8, x + f * 10 - s * Math.max(0, bend) * 4, -1 - Math.max(0, bend) * 4);
      }
      dot(hide, 0, -18, 16, 6.4);
      shape(hide, 9, -23, 20, -35, 24.6, -33, 15, -13);
      shape(hide, 18, -36.4, 22, -37.6, 31.4, -29.6, 29, -26.4, 21, -29.4);
      shape(hide, 19.4, -36, 20.6, -40.4, 22.4, -36);
      // The tail and the mane fly.
      const t = Math.sin(q * 0.7) * 2;
      g.strokeStyle = hide;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-14, -21);
      g.quadraticCurveTo(-22, -25 + t, -28, -19 + t);
      g.stroke();
      line(pack(r.side), 2.2, 11.6, -26, 18.6, -35.6);
      shape(RED, -6, -24.6, 5, -24.6, 6.6, -17, -8, -17);
      g.save();
      g.translate(-1, -8.4);
      line(trim(r.side), 3.6, 0, -15, 5, -11, 3.6, -5);
      line(INK, 3.2, 3.9, -7, 3.4, -4, 6, -3.8);
      bust(r.side);
      // The sabre, forward, and down on those in the way.
      const cut = r.cut ? 1.1 * (r.cut / 0.25) : 0;
      g.translate(1.4, -27);
      g.rotate(-0.62 + cut + Math.sin(q) * 0.08);
      line(coat(r.side), 2.6, 0, 0, 9, 0);
      line(INK, 2, 9, -2, 9, 2);
      g.strokeStyle = '#fff';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(9, 0);
      g.quadraticCurveTo(20, 1.6, 28, -4);
      g.stroke();
      g.restore();
    });
    g.globalAlpha = 1;
  };
  const gunner = (gun) => {
    const b = ease(gun.back) * 9;
    at(gun.x - gun.side * b * u, floor, gun.side, 0, () => {
      line(INK, 3.4, -20, -1.6, 2, -11);
      g.save();
      g.translate(0, -12);
      g.rotate(-0.2 - gun.back * 0.1);
      shape(INK, -10, -3.6, 22, -2.6, 22, 2.6, -10, 3.8);
      shape(INK, 20, -3.7, 24, -3.7, 24, 3.7, 20, 3.7);
      dot(INK, -11.4, 0, 2.2);
      line('#ff9a88', 0.9, -8, -1.7, 20, -1.1);
      if (gun.back > 0.9) shape('#fff', 24, 0, 31, -7, 33, -2, 46, 0, 33, 2.4, 31, 7);
      g.restore();
      const roll = b * 0.14;
      dot(RED, 0, -9, 7.4);
      g.strokeStyle = INK;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, -9, 8, 0, TAU);
      g.stroke();
      for (let i = 0; i < 4; i++) {
        const t = roll + (i * Math.PI) / 4;
        line(INK, 1.2, Math.cos(t) * 8, -9 + Math.sin(t) * 8, -Math.cos(t) * 8, -9 - Math.sin(t) * 8);
      }
      dot(INK, 0, -9, 2);
    });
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
      edge.push({ x, w: wd, long: 16 + r() * r() * 110, t: r() * 6, v: 0.25 + r() * 0.5, len: 0, more: 0 });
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

  const size = () => {
    const e = box.querySelector('.rb-lead-end') ?? box.querySelector('.rb-lead');
    if (!e || ed.past != null) return false;
    const nw = box.clientWidth;
    const nh = Math.round(e.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop);
    if (nw < 1 || nh < 1) return false;
    if (nw === w && nh === h) return true;
    const first = !w;
    w = nw;
    h = nh;
    k = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(w * k);
    c.height = Math.round((h + DRIP) * k);
    c.style.cssText = `top:0;width:${w}px;height:${h + DRIP}px`;
    u = clamp(w / 1250, 0.74, 1.15);
    floor = h - 9 * u - Math.round(17 * u) * 0.68;
    write();
    melt();
    if (first) for (const s of [1, -1]) recruit(s);
    else for (const s of [1, -1]) men.filter((m) => m.side === s).forEach((m, i) => (m.to = post(s, i)));
    return true;
  };

  // ── one picture

  const hills = (color, y, tall, wave, shift) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 12; x += 12)
      g.lineTo(x, y - (Math.sin(x / wave + shift) * 0.6 + Math.sin(x / (wave * 0.43) + shift * 2.3) * 0.4) * tall);
    g.lineTo(w + 12, h);
    g.fill();
  };
  const began = performance.now();
  const paint = (dt) => {
    const t = (performance.now() - began) / 1000;
    const calm = !dt;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.clearRect(0, 0, w, h + DRIP);
    g.save();
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    g.fillStyle = RED;
    g.fillRect(0, 0, w, h);
    hills('#c51209', floor - 46 * u, 20 * u, 210 * u, 0.6);
    hills('#ad0e06', floor - 20 * u, 15 * u, 150 * u, 2.4);
    for (const gun of guns) gunner(gun);
    for (const m of men) if (m.st === 'down') soldier(m);
    for (const m of men) if (m.st !== 'down') soldier(m);
    for (const r of riders) rider(r);
    for (const s of shells) {
      const x = s.x0 + (s.to - s.x0) * s.t;
      dot(INK, x, s.y0 + (floor - s.y0) * s.t - Math.sin(Math.PI * s.t) * 84 * u, 3.4 * u);
    }
    // What is under the line belongs to the blood.
    g.fillStyle = RED;
    g.fillRect(0, floor + 1, w, h - floor);
    drawLetters();
    for (const p of puffs) dot('#fff', p.x, p.y, p.r * Math.min(1, p.t * 9) * (1 - p.t ** 2.2));
    for (const b of bits) {
      if (b.flash) ((g.globalAlpha = b.life), dot('#fff', b.x, b.y, b.r * (1.5 - b.life * 0.5)), (g.globalAlpha = 1));
      else dot('#5c0603', b.x, b.y, b.r);
    }
    // The title melts.
    g.fillStyle = '#fff';
    g.beginPath();
    for (const d of title) {
      if (calm) d.len = d.long * 0.6;
      else flow(d, dt, t);
      hang(d.x, d.y, d.w, d.len * (calm ? 1 : Math.min(1, t / 2.5)));
    }
    g.fill();
    g.restore();
    // And the cover drips on the page, more under those who fell.
    g.fillStyle = RED;
    g.beginPath();
    for (const d of edge) {
      const go = calm ? ((d.len = d.long * 0.7), false) : flow(d, dt, t, d.more + sway * d.long);
      const len = Math.min(DRIP - 20, d.len * (calm ? 1 : Math.min(1, t / 1.8)));
      hang(d.x, h, d.w, len);
      if (d.more > 30 && len > d.long * 0.5 + d.more * 0.9) ((d.more *= 0.3), drip(d, len));
      else if (go && len > 18) drip(d, len);
      d.more *= Math.exp(-dt * 0.25);
    }
    g.fill();
    g.beginPath();
    for (const d of drops) {
      d.v += 900 * dt;
      d.y += d.v * dt;
      const r = d.r * clamp((h + DRIP - d.y) / 60, 0, 1);
      g.moveTo(d.x + r, d.y);
      g.ellipse(d.x, d.y, r, r * (1 + Math.min(1.2, d.v / 500)), 0, 0, TAU);
    }
    g.fill();
    drops = drops.filter((d) => d.y < h + DRIP);
  };
  const drip = (d, len) => drops.push({ x: d.x, y: h + len, r: d.w * 0.3, v: 30 });

  // ── time

  const step = (dt) => {
    now += dt;
    fight(dt);
    moveLetters(dt);
  };
  let last = 0;
  const loop = (t) => {
    if (stop.signal.aborted) return;
    if (ed.gone) return stop.abort();
    requestAnimationFrame(loop);
    const s = box.scrollTop;
    if (s > h + DRIP || document.hidden || ed.past != null) return void ((last = t), (top = s));
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    speed += ((s - top) / dt - speed) * 0.2;
    top = s;
    sway += (Math.min(1.4, Math.max(0, speed) / 900) - sway) * Math.min(1, dt * 6);
    if (!size()) return;
    step(dt);
    paint(dt);
  };
  on(box, 'pointerdown', (e) => {
    const r = box.getBoundingClientRect();
    if (e.button || e.target.closest?.('a') || e.clientY - r.top + box.scrollTop > h) return;
    const x = e.clientX - r.left;
    shoot(guns[x < w / 2 ? 1 : 0], x);
  });
  ed.on('destroy', () => stop.abort());
  if (!size()) return;
  box.classList.add('alive');
  if (still.matches) {
    // No motion: one picture of the battle, and again when the size changes.
    for (let i = 0; i < 500; i++) step(0.02);
    const draw = () => size() && paint(0);
    draw();
    ed.on('blocks', () => requestAnimationFrame(draw));
    on(window, 'resize', () => requestAnimationFrame(draw));
  } else requestAnimationFrame(loop);
  return { stop: () => stop.abort(), canvas: c, men: () => men.length, shoot: (x) => shoot(guns[0], x) };
}
