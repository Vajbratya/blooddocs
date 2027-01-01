// The game in the text, with real keys and clicks.
import { base, engine, open, srv } from './harness.mjs';

let ok = 0;
let bad = 0;
const T = (name, good, info = '') => {
  if (good) return ok++;
  bad++;
  console.log('FAIL', engine, name, JSON.stringify(info)?.slice(0, 400));
};
const { b, p } = await open('/web/index.html');
await p.waitForSelector('.cover');
const inked = () =>
  p.evaluate(() => {
    const c = document.querySelector('.cover');
    const k = c.width / c.clientWidth;
    const y = Math.round((c.clientHeight - 150 - 70) * k);
    const d = c.getContext('2d').getImageData(0, y, c.width, Math.round(70 * k)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 60 && d[i + 3] > 200) n++;
    return n;
  });
let marched = 0;
for (let i = 0; i < 80 && marched < 200; i++) {
  await p.waitForTimeout(250);
  marched = await inked();
}
T('two armies march in on the cover', marched > 200, marched);
await p.locator('.rb-lead a[href$="#play"]').click();
const until = (f, a) => p.waitForFunction(f, a, { timeout: 30000 * (+process.env.SLOW || 1) });
await until(() => blooddocs.page === 'play' && blooddocs.game);
const look = () =>
  p.evaluate(() => {
    const g = blooddocs.game;
    const ed = blooddocs.editor;
    const row = (c) => ed.shown.find((v) => v.el.classList.contains(c));
    return {
      phase: g.phase,
      running: g.running,
      frames: g.frames,
      health: g.read('health'),
      shots: g.read('shots'),
      soldiers: g.read('soldiers'),
      lines: ed.shown.filter((v) => v.el.classList.contains('war-px')).length,
      undos: ed.doc.state().undos,
      hud: row('war-hud')?.text,
      colors: new Set([...(ed.doc.painted(ed.shown[30].id) ?? [])].filter((_, i) => i % 2)).size,
    };
  });
let s = await look();
T('the cover leaves with its page', (await p.locator('.cover').count()) === 0);
T('opens with a picture', s.lines > 40 && s.colors > 2 && s.phase === 'idle' && !s.undos, s);
T('the address names it', (await p.evaluate(() => location.hash)) === '#play');

await p.locator('.war-go').click();
await until(() => blooddocs.game.frames > 20);
s = await look();
T('plays', s.running && s.undos > 10, s);
const place = () => p.evaluate(() => blooddocs.game.war.radar().slice(0, 3));
const from = await place();
await p.keyboard.down('w');
await p.waitForTimeout(500);
await p.keyboard.up('w');
const to = await place();
T('walks', Math.hypot(to[0] - from[0], to[1] - from[1]) > 60, [from, to]);
const shots = (await look()).shots;
await p.keyboard.press('Space');
await p.waitForTimeout(250);
s = await look();
// A slow machine can hold the key long enough for a second one.
T('fires, and the page counts', s.shots < shots, [shots, s]);

// Undo is time travel.
await p.keyboard.down('Control');
await p.keyboard.down('z');
await until((n) => blooddocs.game.read('shots') >= n, shots);
await until((a) => Math.hypot(blooddocs.game.war.radar()[0] - a[0], blooddocs.game.war.radar()[1] - a[1]) < 40, from);
await p.keyboard.up('z');
await p.keyboard.up('Control');
await p.waitForTimeout(150);
s = await look();
T('undo takes the game back and it goes on', s.running && s.shots >= shots, [shots, s]);

// The numbers are text.
await p.evaluate(() => blooddocs.game.pause());
const type = (word, text) =>
  p.evaluate(
    ([word, text]) => {
      const ed = blooddocs.editor;
      const v = ed.shown.find((v) => v.el.classList.contains('war-hud'));
      const i = v.text.indexOf(word) + word.length + 1;
      const n = v.text.slice(i).match(/^\d+/)[0].length;
      ed.doc.select(v.id, i, v.id, i + n);
      ed.st = null;
      ed.showCaret();
      ed.root.focus();
    },
    [word, text],
  );
await type('Pistol');
await p.keyboard.type('500');
s = await look();
T('a number typed on the page counts', s.shots === 500 && !s.running, s);

// So is the weapon: its name is what you hold.
const name = (from, to) =>
  p
    .evaluate((from) => {
      const ed = blooddocs.editor;
      const v = ed.shown.find((v) => v.el.classList.contains('war-hud'));
      const i = v.text.indexOf(from);
      ed.doc.select(v.id, i, v.id, i + from.length);
      ed.st = null;
      ed.showCaret();
      ed.root.focus();
    }, from)
    .then(() => p.keyboard.type(to));
await name('Pistol', 'Pen');
T('a name typed on the page is what you hold', await until(() => blooddocs.game.held === 'Pen').then(() => true));
await name('Pen', 'Spoon');
await p.waitForTimeout(100);
T('a name nobody knows changes nothing', (await p.evaluate(() => blooddocs.game.held)) === 'Pen');
await name('Spoon', 'Pistol');
// Enough of everything to stay in this battle, also on a slow machine.
await type('Health');
await p.keyboard.type('9999');
await type('Soldiers');
await p.keyboard.type('40');
await p.evaluate(() => {
  document.activeElement.blur();
  blooddocs.game.begin();
});
await p.keyboard.press('4');
await until(
  () =>
    blooddocs.game.held === 'Cannon' &&
    /Cannon 500/.test(blooddocs.editor.shown.find((v) => v.el.classList.contains('war-hud')).text),
);
const walls = () => p.evaluate(() => blooddocs.game.map.split('■').length);
const before = await walls();
await p.evaluate(() => {
  // Up to the nearest wall that is not the edge, and fire.
  const g = blooddocs.game;
  globalThis.bang = setInterval(() => ((g.stick.fire = true), g.turn(0.5)), 120);
});
await until((n) => blooddocs.game.map.split('■').length < n || blooddocs.game.phase !== 'play', before);
await p.evaluate(() => clearInterval(bang));
T('a cannon ball opens the map, which is text', (await walls()) < before, before);
await p.evaluate(() => blooddocs.game.pause());

// So is the map.
const wall = await p.evaluate(() => {
  const ed = blooddocs.editor;
  const v = ed.shown.find((v) => v.el.classList.contains('war-map'));
  v.el.scrollIntoView({ block: 'center' });
  const w = v.text.indexOf('\n') + 1;
  const at = [...v.text].findIndex((c, i) => c === '■' && i > w * 2 && i % w > 1 && i % w < w - 3);
  const l = ed.measure(v)[Math.floor(at / w)];
  const r = v.el.getBoundingClientRect();
  return { at, x: r.left + (l.x[at % w] + l.x[(at % w) + 1]) / 2, y: r.top + l.y + l.h / 2 };
});
await p.mouse.click(wall.x, wall.y);
await p.waitForTimeout(200);
T('a click opens a wall', (await p.evaluate((i) => blooddocs.game.map[i], wall.at)) === '□', wall);

// Nobody left, no war.
await type('Soldiers');
await p.keyboard.type('0');
await p.evaluate(() => {
  document.activeElement.blur();
  blooddocs.game.begin();
});
await until(() => blooddocs.game.phase === 'peace' && !blooddocs.game.running);
s = await look();
T('peace leaves a page of text', s.colors <= 1, s);

// The battle is in the versions.
await p.evaluate(() => {
  blooddocs.time.open();
  blooddocs.time.to(30);
});
T('a version is a frame', (await look()).colors > 2);
await p.evaluate(() => blooddocs.time.close());

// Falling, and taking it back.
await p.locator('.war-go').click();
await until(() => blooddocs.game.phase === 'play' && blooddocs.game.frames > 10);
await p.evaluate(() => blooddocs.game.pause());
await type('Health');
await p.keyboard.type('1');
await type('Soldiers');
await p.keyboard.type('40');
await p.evaluate(() => {
  document.activeElement.blur();
  blooddocs.game.begin();
});
await until(() => blooddocs.game.phase === 'fell' && !blooddocs.game.running);
T('falls', (await look()).health === 0);
await p.keyboard.down('Control');
await p.keyboard.down('z');
await until(() => blooddocs.game.read('health') === 1 && blooddocs.game.phase === 'play');
await p.keyboard.up('z');
await p.keyboard.up('Control');
ok++;

// Any text can be the screen, and its address holds it.
await p.evaluate(() => blooddocs.game.pause());
await p.evaluate(() => blooddocs.open('play'));
await until(() => blooddocs.game?.phase === 'idle');
await p.locator('.war-more button', { hasText: 'own text' }).click();
await p.locator('dialog textarea').fill('Dear all,\nplease find attached the 14 action points. 終わり');
await p.locator('dialog .main').click();
await until(() => document.querySelector('.war-go b')?.textContent === 'Play Dear all,');
s = await look();
T('plays any text', s.lines > 40 && s.colors > 2, s);
const link = await p.evaluate(() => location.hash);
T('the address holds the text', /^#play=[\w-]{20,}$/.test(link), link);
const p2 = await p.context().newPage();
await p2.goto(base + '/web/index.html' + link);
await p2.waitForFunction(() => globalThis.blooddocs?.game);
T(
  'a link opens the same battle',
  await p2.evaluate(() => {
    const t = blooddocs.editor.shown.filter((v) => v.el.classList.contains('war-px')).map((v) => v.text);
    return t[0].startsWith('Dear all, please find') && t.join(' ').includes('終わり Dear all');
  }),
);
await p2.goto(base + '/web/index.html?2#play=not~a~text');
await p2.waitForFunction(() => globalThis.blooddocs?.game);
T(
  'a broken link opens the novel',
  /^(Play War and Peace|On to \w+)$/.test(await p2.evaluate(() => document.querySelector('.war-go b').textContent)),
);
await p2.close();

await p.evaluate(() => blooddocs.open('war-and-peace'));
await p.waitForTimeout(500);
T('leaves nothing behind', (await p.locator('.war-go, .war-pad, .rb-under').count()) === 0);
T('no errors', !p.errs.length, p.errs);
console.log(engine, 'play ok', ok, 'bad', bad);
await b.close();
srv.close();
process.exit(bad ? 1 : 0);
