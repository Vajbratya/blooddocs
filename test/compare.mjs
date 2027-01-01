// Compares versions of documents in Node: accepted, the suggestions give the other version. Refused, they
// leave the first one.
import fs from 'node:fs';
import { Desk } from '../web/blooddocs.js';
import { compare } from '../web/compare.js';

const engine = await WebAssembly.compile(fs.readFileSync(new URL('../web/blooddocs.wasm', import.meta.url)));
let ok = 0;
let bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, bad < 6 && console.log('FAIL', n, i));
};
const check = (n, a, b) => {
  const one = new Desk({ engine, content: a });
  const was = one.getMarkdown();
  const want = new Desk({ engine, content: b }).getMarkdown();
  const changed = compare(one, b, { name: 'v2.docx' });
  const there = new Desk({ engine });
  there.receive(one.doc.since(0));
  T(n + ', others see it', there.doc.list('changes').length === changed);
  T(n + ', counts', changed > 0 === (was !== want), changed);
  there.run((d) => d.settle(true));
  T(n + ', accepted', there.getMarkdown() === want, JSON.stringify([was, want, there.getMarkdown()]));
  T(n + ', nothing waits', there.doc.list('changes').length === 0);
  one.run((d) => d.settle(false));
  T(n + ', refused', one.getMarkdown() === was, JSON.stringify([was, want, one.getMarkdown()]));
  return changed;
};
const doc = `# Plan

The **quick** fox jumps over the lazy dog.

- one
- two
   - deep

| a | b |
| --- | --- |
| c | d |

> said

\`\`\`js
let x = 1
\`\`\`

The end of it.`;
check('same', doc, doc);
T('two words are two words', check('words', doc, doc.replace('lazy', 'sleepy').replace('two', 'second two')) === 2);
check('a mark', doc, doc.replace('**quick**', 'quick').replace('lazy dog', '[lazy dog](https://a.b)'));
check('a block less', doc, doc.replace('- two\n', ''));
check('a block more', doc, doc.replace('> said', '> said\n\nA new paragraph here.\n\n## And a heading'));
check('another title', doc, doc.replace('# Plan', 'Before all this\n\n# Plan'));
check('a cell', doc, doc.replace('| c | d |', '| c | dd |\n| e | f |'));
check('a kind', doc, doc.replace('- one', '1. one'));
check('nothing left', doc, 'Hello');
check('from nothing', '', doc);
// Any two documents.
let s = 12345;
const roll = (n) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
const words = 'red green blue black white **bold** *thin* `code` one two three four five six seven'.split(' ');
const line = () => Array.from({ length: 1 + roll(9) }, () => words[roll(words.length)]).join(' ');
const block = () =>
  [
    () => line(),
    () => line(),
    () => '# ' + line(),
    () => '- ' + line(),
    () => '1. ' + line(),
    () => '> ' + line(),
    () => '- [ ] ' + line(),
    () => '```\n' + line() + '\n```',
    () => `| ${line()} | ${line()} |\n| --- | --- |\n| x | ${line()} |`,
    () => '---',
  ][roll(10)]();
for (let i = 0; i < 400; i++) {
  const a = ['Start ' + line(), ...Array.from({ length: roll(9) }, block)];
  const b = [...a];
  for (let k = 0; k < 1 + roll(4); k++) {
    const at = 1 + roll(b.length);
    const w = roll(3);
    if (w === 0) b.splice(at, 1);
    else if (w === 1) b.splice(at, 0, block());
    else if (b[at]) b[at] = b[at].replace(/\w+/, words[roll(5)]);
  }
  check('any ' + i, a.join('\n\n'), b.join('\n\n'));
}
console.log('compare ok', ok, 'bad', bad);
