// Draws the pictures of the README from the measured numbers: `node docs/media/make.mjs`
import fs from 'node:fs';
import playwright from 'playwright';

const here = new URL('.', import.meta.url);
const novel = JSON.parse(fs.readFileSync(new URL('../../bench/results-chromium-99999.json', here)));
const names = { blooddocs: 'Blood Docs', lexical: 'Lexical 0.54', slate: 'Slate 0.148', quill: 'Quill 2.0.3', tiptap: 'Tiptap 3.35.4' };
const time = (x) => (x < 10 ? x.toFixed(1) + ' ms' : x < 1000 ? Math.round(x) + ' ms' : (x / 1000).toFixed(1) + ' s');

/** Two jobs side by side, each on its own straight scale. */
const chart = (ink, dim, red) => {
  const jobs = [['type', 'Type a letter'], ['bold', 'Make all of it bold']];
  const W = 860;
  const w = 400;
  const parts = jobs.map(([job, title], k) => {
    const l = Object.keys(names).map((n) => [n, novel[n][job]]).sort((a, b) => a[1] - b[1]);
    const max = l.at(-1)[1];
    const x = k * (w + 60);
    return `<text x="${x}" y="22" font-size="17" font-weight="650" fill="${ink}">${title}</text>` + l.map(([n, t], i) => {
      const y = 44 + i * 34;
      const long = Math.max(2, (t / max) * 200);
      const c = n === 'blooddocs' ? red : ink;
      return `<text x="${x}" y="${y + 15}" font-size="14" fill="${c}" font-weight="${n === 'blooddocs' ? 650 : 400}">${names[n]}</text><rect x="${x + 108}" y="${y}" width="${long.toFixed(1)}" height="20" rx="2" fill="${c}"/><text x="${x + 116 + long}" y="${y + 15}" font-size="14" fill="${c}">${time(t)}</text>`;
    }).join('');
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 250" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif" role="img" aria-label="Time to type a letter in, and to make bold, a document of 562,490 words in five editors">${parts.join('')}<text x="0" y="240" font-size="13" fill="${dim}">War and Peace, 562,490 words in 11,723 blocks. Chromium, 2 cores. Shorter is better.</text></svg>`;
};
fs.writeFileSync(new URL('speed-light.svg', here), chart('#171314', '#6d6563', '#d3160c'));
fs.writeFileSync(new URL('speed-dark.svg', here), chart('#e9e3e1', '#a89f9d', '#ff3527'));

const b = await playwright.chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 2 });
const fonts = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Grenze+Gotisch:wght@600&family=Hanken+Grotesk:wght@500;700&display=swap">';
for (const [name, color] of [['light', '#d3160c'], ['dark', '#ff3527']]) {
  await p.setContent(`${fonts}<body style="margin:0;background:transparent"><h1 style="font:600 120px/1 'Grenze Gotisch';color:${color};margin:0;padding:6px 10px 14px;display:inline-block">Blood Docs</h1>`);
  await p.evaluate(() => document.fonts.ready);
  await p.locator('h1').screenshot({ path: new URL(`logo-${name}.png`, here).pathname, omitBackground: true });
}
await p.setViewportSize({ width: 1280, height: 640 });
const game = fs.readFileSync(new URL('play.jpg', here)).toString('base64');
await p.setContent(`${fonts}<body style="margin:0;background:#d5180f;color:#fff;font-family:'Hanken Grotesk';height:640px;overflow:hidden"><div style="height:184px;display:flex;align-items:center;justify-content:space-between;padding:0 52px"><h1 style="font:600 136px/.8 'Grenze Gotisch';margin:0 0 10px;letter-spacing:-.015em;white-space:nowrap">Blood Docs</h1><p style="font-size:34px;line-height:1.22;font-weight:700;letter-spacing:-.02em;margin:0;text-align:right">The text editor written in Blood.<br>You can play War and Peace in it.</p></div><div style="height:456px;background:url(data:image/jpeg;base64,${game}) 50% 0/1280px auto"></div>`);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: new URL('../../web/social.jpg', here).pathname, type: 'jpeg', quality: 92, scale: 'css' });
await b.close();
