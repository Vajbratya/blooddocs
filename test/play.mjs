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
T('fires, and the page counts', s.shots < shots && s.shots > shots - 4, [shots, s]);

// Undo is time travel.
await p.keyboard.down('Control');
await p.keyboard.down('z');
await until((n) => blooddocs.game.read('shots') === n, shots);
await until((a) => Math.hypot(blooddocs.game.war.radar()[0] - a[0], blooddocs.game.war.radar()[1] - a[1]) < 40, from);
await p.keyboard.up('z');
await p.keyboard.up('Control');
await p.waitForTimeout(150);
s = await look();
T('undo takes the game back and it goes on', s.running && s.shots === shots, s);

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
await type('Shots');
await p.keyboard.type('500');
s = await look();
T('a number typed on the page counts', s.shots === 500 && !s.running, s);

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

await p.evaluate(() => blooddocs.open('war-and-peace'));
await p.waitForTimeout(500);
T('leaves nothing behind', (await p.locator('.war-go, .war-pad, .rb-under').count()) === 0);
T('no errors', !p.errs.length, p.errs);
console.log(engine, 'play ok', ok, 'bad', bad);
await b.close();
srv.close();
process.exit(bad ? 1 : 0);
