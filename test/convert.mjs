// Writes Word, OpenDocument and EPUB files in Node and lets other programs read them, when those are here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Desk } from '../web/blooddocs.js';
import { toDocx } from '../web/docx.js';
import { toEpub, toOdt } from '../web/convert.js';

const engine = await WebAssembly.compile(fs.readFileSync(new URL('../web/blooddocs.wasm', import.meta.url)));
let ok = 0;
let bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, String(i).slice(0, 600)));
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blooddocs-'));
const has = (cmd, ...a) => spawnSync(cmd, a).status === 0;
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB4AAAAUCAIAAAAVyRqTAAAAH0lEQVR4nGNQSDhAI8QwavSo0aNGjxo9avSo0UPRaAAwQ+4f5T4z9gAAAABJRU5ErkJggg==';
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const para = (...content) => ({ type: 'paragraph', content });
const cell = (text, attrs) => ({ type: 'tableCell', attrs, content: [para(t(text))] });
const json = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [t('First & <title>')] },
    para(
      t('Plain, '),
      t('bold', { type: 'bold' }),
      t(' and  Georgia', { type: 'textStyle', attrs: { fontFamily: 'Georgia, serif', color: '#1d49c9' } }),
      { type: 'atom', attrs: { kind: 'note', value: 'A footnote & more' } },
      t('.'),
    ),
    para(
      t('old', { type: 'deletion', attrs: { author: 'Ana' } }),
      t('new', { type: 'insertion', attrs: { author: 'Ana' } }),
      t(' words by '),
      { type: 'atom', attrs: { kind: 'var', value: 'client' } },
    ),
    {
      type: 'orderedList',
      attrs: { type: 'i' },
      content: [
        {
          type: 'listItem',
          content: [
            para(t('one')),
            { type: 'bulletList', content: [{ type: 'listItem', content: [para(t('deep'))] }] },
          ],
        },
        { type: 'listItem', content: [para(t('two'))] },
      ],
    },
    { type: 'orderedList', attrs: { type: 'symbol' }, content: [{ type: 'listItem', content: [para(t('starred'))] }] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [para(t('done'))] }] },
    { type: 'blockquote', content: [para(t('said'))] },
    { type: 'codeBlock', attrs: { language: 'js' }, content: [t('let  x = 1\n  y()')] },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [cell('wide', { colspan: 2, rowspan: 1 }), cell('tall', { colspan: 1, rowspan: 2 })],
        },
        { type: 'tableRow', content: [cell('a'), cell('b')] },
      ],
    },
    { type: 'image', attrs: { src: png } },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [t('More')] },
        { type: 'detailsContent', content: [para(t('inside'))] },
      ],
    },
    { type: 'horizontalRule' },
    { type: 'heading', attrs: { level: 1 }, content: [t('Second')] },
    para(t('漢字 and the end'), { type: 'atom', attrs: { kind: 'note', value: 'Another' } }),
  ],
};
const page = { size: 'A5', header: 'Report {page} of {pages}', footer: 'Private', margins: [20, 15, 20, 15] };
const opt = { page, vars: { client: 'Acme Ltd' } };
const files = {
  docx: await toDocx(json, opt),
  odt: await toOdt(json, opt),
  epub: await toEpub(json, opt),
};
for (const k in files) {
  fs.writeFileSync(`${dir}/a.${k}`, files[k]);
  T(k + ' is a zip', files[k][0] === 0x50 && files[k][1] === 0x4b);
}
const list = spawnSync('python3', [
  '-c',
  `
import zipfile,sys
import xml.dom.minidom as x
for f in ['docx','odt','epub']:
  z=zipfile.ZipFile('${dir}/a.'+f)
  for n in z.namelist():
    if n.endswith(('.xml','.rels','.xhtml','.opf')): x.parseString(z.read(n))
  print(f, z.namelist()[0], z.infolist()[0].compress_type)
`,
]);
T('every part is XML', list.status === 0, list.stderr);
T('mimetype first and stored', /odt mimetype 0[\s\S]*epub mimetype 0/.test(String(list.stdout)), list.stdout);
if (has('soffice', '--version') && has('pdftotext', '-v')) {
  for (const k of ['docx', 'odt']) {
    spawnSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', dir, `${dir}/a.${k}`], { timeout: 90000 });
    const s = String(spawnSync('pdftotext', ['-layout', `${dir}/a.pdf`, '-']).stdout);
    for (const w of [
      'First & <title>',
      'Acme Ltd',
      'A footnote & more',
      'Report 1 of',
      'Private',
      'ii.',
      'deep',
      'wide',
      'let x = 1',
      'new words',
    ])
      T(`${k} in LibreOffice: ${w}`, s.replace(/ +/g, ' ').includes(w), s);
    const size = String(spawnSync('pdfinfo', [`${dir}/a.pdf`]).stdout);
    T(k + ' keeps the paper', /Page size:\s+4(19|20)/.test(size), size);
    fs.rmSync(`${dir}/a.pdf`, { force: true });
  }
} else console.log('LibreOffice is not installed, so its check is left out');
if (has('python3', '-c', 'import epubcheck')) {
  const r = spawnSync('python3', [
    '-c',
    `
from epubcheck import EpubCheck
r=EpubCheck('${dir}/a.epub')
print(r.valid, [(m.level,m.id,m.message,m.location) for m in r.messages])
`,
  ]);
  T('epubcheck', /^True/.test(String(r.stdout)), r.stdout + r.stderr);
} else console.log('epubcheck is not installed, so its check is left out');
// The same document from an editor in Node.
const desk = new Desk({ engine, content: json });
const back = desk.getJSON();
T('list style stays', JSON.stringify(back).includes('"attrs":{"type":"i"}'), JSON.stringify(back).slice(0, 900));
T('footnote stays', JSON.stringify(back).includes('"kind":"note","value":"A footnote & more"'));
T('font stays', JSON.stringify(back).includes('Georgia, serif'));
fs.rmSync(dir, { recursive: true, force: true });
console.log('convert ok', ok, 'bad', bad);
