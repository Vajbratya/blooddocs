// Draws the picture that links to the editor show, from its own cover: `node docs/media/social.mjs`
import { open, srv } from '../../test/harness.mjs';

const { b, p } = await open('/web/index.html', { viewport: { width: 900, height: 900 }, deviceScaleFactor: 1280 / 900, colorScheme: 'light' });
await p.addStyleTag({
  content: `header, footer { display: none !important } .rb-caret { opacity: 0 }
    .guide.front .rb-heading1.rb-top { font-size: 186px; padding: 0 0 34px }
    .guide.front .rb-lead { font-size: 23px; font-weight: 600; margin: 0 -70px }
    .guide.front .rb-lead-end { font-size: 0; line-height: 0; padding: 0 0 96px } .guide.front .rb-lead-end * { display: none }`,
});
// The armies march in, and the first shots fall.
await p.waitForTimeout(13500);
const y = await p.evaluate(() => {
  const c = document.querySelector('.cover').getBoundingClientRect();
  return c.bottom - 150;
});
await p.screenshot({ path: new URL('../../web/social.jpg', import.meta.url).pathname, type: 'jpeg', quality: 92, clip: { x: 0, y: y - 400, width: 900, height: 450 } });
await b.close();
srv.close();
process.exit(0);
