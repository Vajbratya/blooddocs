# Rubric docs

Rubric is a rich text editor built for documents that people and models write together. The engine is written in Blood and runs as WebAssembly. The rest is a small JavaScript library with no dependencies.

> [!NOTE]
> This page is a Rubric document. You can edit it, and the buttons under the AI examples run the code above them.

## Start

Try the whole editor on your computer first, with any model:

```bash
npx github:Vajbratya/rubric
AI_URL=http://localhost:11434/v1 AI_MODEL=qwen3.5 npx github:Vajbratya/rubric
```

In your project, install it from its repository and point it at an element that has a height:

```bash
npm install github:Vajbratya/rubric
```


```js
import { loadEngine, Editor } from 'rubric-editor'
import 'rubric-editor/style.css'

const editor = new Editor({
  element: document.querySelector('#page'),
  engine: await loadEngine(),
  content: '# Hello\n\nWrite here.',
  placeholder: 'Write something',
})

editor.on('change', () => save(editor.getJSON()))
```

`content` takes Markdown, HTML or Tiptap JSON, and works out which one it got. The element becomes the scroller. Load the engine once: it serves every editor on the page.

### React

```js
import { Rubric, useRubricState } from 'rubric-editor/react'

function Page() {
  return (
    <Rubric content="# Hello" style={{ height: 600 }} onChange={(ed) => save(ed.getMarkdown())}>
      {(ed) => <Bar editor={ed} />}
    </Rubric>
  )
}
function Bar({ editor }) {
  const words = useRubricState(editor, (ed) => ed.state.words)
  return <button onClick={() => editor.exec('toggle', 'bold')}>Bold, {words} words</button>
}
```

`useRubric(options)` gives you `[ref, editor]` when you want to place the element yourself.

### Vue, Svelte, or no framework

```js
// Vue 3
import { Rubric } from 'rubric-editor/vue'      // <Rubric :content="md" @change="save" />

// Svelte
import { rubric } from 'rubric-editor/svelte'   // <div use:rubric={{ content, onChange }} />

// Any page
import 'rubric-editor/element'                  // <rubric-editor># Hello</rubric-editor>
```

## Documents

A document is a list of blocks, and a block is a type, some attributes and its text. Every block and every character has an identity that lasts, also after it is deleted. That is why undo, versions, comments, authors and merging all work on the same data.

- **Blocks**: paragraph, heading1 to heading3, bullet, number, todo, quote, callout, code, toggle, table row, image, rule, and embed for your own
- **Marks**: bold, italic, underline, strike, code, link, highlight, superscript and subscript, colour, size
- **Attributes**: type, indent, flag (a ticked to-do, a closed toggle), data (a code block's language, an image's address), alignment
- **Objects in a line**: formulas, mentions, and your own

You change a document inside `run`, which draws the page once at the end:

```js
editor.run((doc) => {
  const id = doc.at(3)              // the fourth block
  doc.select(id, 0, id, 5)          // its first five letters
  doc.mark('bold')
  doc.insert('New words')           // replaces the selection
})

editor.doc.group(() => {            // several changes, one step of undo
  editor.exec('type', 'heading2')
  editor.exec('align', 1)
})
```

Read it with `doc.text(id)`, `doc.info(id)`, `doc.next(id)` and `doc.prev(id)`. `editor.state` has the selection, the counts of words and blocks, and the version.

## In and out

```js
editor.getJSON()        // Tiptap JSON
editor.getHTML()
editor.getMarkdown()
editor.getText()
editor.setContent(any)  // Markdown, HTML or Tiptap JSON
editor.exec('insertMarkdown', '- one\n- two')
```

Tiptap JSON goes both ways for headings, lists, tasks, quotes, code, tables with merged cells and column widths, images, details, mentions, formulas, text style and alignment. A node that Rubric does not know keeps its text.

Word files go both ways too:

```js
import { toDocx, fromDocx } from 'rubric-editor/docx'

editor.setContent(await fromDocx(new Uint8Array(await file.arrayBuffer())))
const bytes = await toDocx(editor.getJSON())
```

To keep the history as well as the text, store the edits instead:

```js
const bytes = editor.doc.since(0)

const doc = new Doc(engine)
doc.apply(bytes)
new Editor({ element, engine, doc })
```

> [!NOTE]
> A saved history contains words that were deleted. Export Markdown, HTML or JSON when those must not travel.

## Commands and keys

`editor.exec(name, ...values)` runs a command.

| Command | What it does | Keys |
| --- | --- | --- |
| `toggle`, mark | Turns a mark on or off | Mod B, I, U, E, Mod Shift S, H |
| `set`, mark, value | Gives a mark a value: `set('color', 2)` | |
| `link`, address | Links the selection. An empty address takes it off | |
| `type`, block | Changes the kind of block. In a table cell, the kind of line | Mod Alt 0 to 3, Mod Shift 7 to 9 |
| `align`, 0 to 3 | Left, centre, right, justified | Mod Shift L, E, R, J |
| `indent`, 1 or -1 | Moves a block in or out | Tab, Shift Tab |
| `table`, rows, columns | Adds a table | |
| `rowBelow`, `removeRow`, `column` 1 or -1 | Rows and columns | |
| `mergeCells`, `splitCell`, `headerRow`, `widths` | The shape of a table | |
| `twist`, block | Opens or closes a toggle | Mod Enter |
| `object`, kind, value | Puts an object in the line | |
| `embed`, data | Adds a block of your own | |
| `undo`, `redo` | Your own edits only, whoever wrote in between | Mod Z, Mod Shift Z |
| `complete` | Asks a model for the next words | Alt Enter |

These work as you type: `#`, `-`, `1.`, `[]`, `>`, `!`, `+` and a space for blocks, three backticks for code, `---` for a line, `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `==highlight==`, `[text](address)`, `$x^2$`, `->`, `(c)` and `...`.

## Extensions

An extension is an object. Everything in it is optional.

```js
editor.use({
  keys: { 'Mod-Shift-d': (ed) => ed.exec('insertMarkdown', new Date().toDateString()) },
  rules: [{ match: /:shrug:$/, run: (ed, m, at) => ed.run((d) => {
    d.select(at.id, at.off - m[0].length, at.id, at.off)
    d.insert('¯\\_(ツ)_/¯')
  }) }],
  commands: { shout: (ed) => ed.run((d) => d.insert('!')) },
  embeds: { chart: (data, update, ed) => drawChart(data, (next) => update(next)) },
  atoms: { price: (el, value) => { el.textContent = '€' + value } },
  setup: (ed) => {},
})

editor.exec('embed', { kind: 'chart', series: [3, 5, 8] })
editor.exec('object', 'price', '19')
```

- A rule watches what was just typed. `start: true` keeps it to the start of a paragraph.
- An embed returns an element. `update` changes the block's data, for everyone.
- An atom draws one object inside a line. It moves, copies and deletes as one letter.

## Comments

```js
import { comments } from 'rubric-editor/extras'

const notes = comments({ me: user.id })
editor.use(notes)
editor.on('comment', (c) => openThread(c))   // someone clicked one

const id = notes.add('Is this right?')       // on the selection
notes.reply(id, 'Yes.')
notes.resolve(id)
notes.list()                                 // in the order of the text
```

A comment holds on to its first and last letter, so it stays on its words while everyone edits. Comments live in the document, and merge and sync with it.

`columns()` from the same file lets people drag column edges. `math(load)` draws formulas with KaTeX, loaded the first time one is on screen.

## Editing together

Every change is a few bytes. Send them to the other copies in any order, by any channel, and all copies end up the same:

```js
editor.on('ops', (bytes) => socket.send(bytes))
socket.binaryType = 'arraybuffer'
socket.onmessage = (e) => editor.receive(new Uint8Array(e.data))
```

The package has a server that does the rest: joining, catching up, carets, saving to disk, and coming back after a lost connection.

```js
// On the server:
import { serve } from 'rubric-editor/server'
await serve({
  dir: './docs',
  allow: async (request, name) =>
    request.headers.origin === 'https://app.example.com' && (await mayWrite(request, name)),
})

// In the page:
import { sync } from 'rubric-editor/sync'
const stop = sync(editor, 'wss://docs.example.com/plan', { name: 'Ana', color: '#1d49c9' })
```

`allow` decides who may open a document. Return `'read'` for someone who may look and not write. Without it, only pages on the same computer get in. Check `origin` as above when you go by a cookie, because a browser sends cookies along for pages of any site. The server listens on this computer only, unless you give it `host: '0.0.0.0'`.

> [!NOTE]
> Everyone you let write is trusted with the document. Broken edits are refused, but nothing proves that an edit comes from the author it names, so let people in by name and keep strangers on `'read'`.

When you use a channel of your own, a new copy asks for what it lacks: send `doc.have()`, and answer with `doc.missing(have)`. `receive` returns 2 when edits are missing, which is the moment to ask, and 1 when the bytes make no sense, which is the moment to hang up.

## Versions, branches and review

```js
editor.goto(120)             // the document after its first 120 edits, to look at
editor.goto(null)            // back to now
editor.restore(120)          // go back for good. Undo returns you

const branch = editor.doc.fork()             // a copy that grows on its own
editor.merge(branch.missing(editor.doc.have()))

editor.run((doc) => doc.compare(version))  // marks what changed since then
editor.run((doc) => doc.review(true))      // keeps the selected changes. false takes them back
```

Going back in time costs what the edits touched, not the length of the document, so a slider can drag through every letter. `doc.log()` lists the edits, with author and time.

## AI

A model is a writer like any other. It works on a copy under an author of its own, and its edits come in through the same merge that people's do. So a model never locks the page, never overwrites what you typed meanwhile, and everything it did can be reviewed, taken back or replayed.

### Bring any model

A model is one function: `model(prompt, { signal, onText, tools })` resolves to `{ text }`. Four helpers make one, so Rubric is not tied to a company:

```js
import { openai, anthropic, sdk, plain } from 'rubric-editor/ai'

// Anything that speaks the OpenAI format: GPT, Gemini, Mistral, DeepSeek, Grok, Qwen, OpenRouter, Groq
const cloud = openai({ url: '/api/ai', model: 'gpt-6-astra' })

// An open model on your own computer, with Ollama, LM Studio, llama.cpp or vLLM. No key, no bill
const mine = openai({ url: 'http://localhost:11434/v1', model: 'qwen3.5' })

// Claude
const claude = anthropic({ url: '/api/claude', model: 'claude-opus-5-6' })

// Any provider of the Vercel AI SDK
import * as ai from 'ai'
const viaSdk = sdk({ ai, model: provider('some-model') })

// Any function from text to text, even one that knows nothing about tools
const tiny = plain(async function* (prompt) { yield* myModel.stream(prompt) }, { label: 'tiny' })
```

`openai` takes the base address of a service, or an endpoint of your own that adds the key and passes the request on:

```js
// The endpoint, for example in a route handler
export async function POST(request) {
  return fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.AI_KEY}`, 'content-type': 'application/json' },
    body: await request.text(),
  })
}
```

> [!NOTE]
> Never put a key in a page that others open. Check who is asking in that endpoint, and set a limit for each person.

Each model signs its words with its name, so `credits(editor)` and the colours of authors tell GPT from Gemini from Ana. `label` changes that name.

### Four functions

```js
import { edit, write, agent, completion } from 'rubric-editor/ai'

await edit(model, editor, 'Make it warmer')             // the selected blocks, word by word
await write(model, editor, 'Explain why')               // streams in at the caret, as real blocks
await agent(model, editor, 'Fix every typo')            // the whole document, through tools
editor.use(completion({ model, auto: true }))           // grey words after the caret, Tab takes them
```

The first three take `{ signal, author, as }`, and `write` and `agent` also take `caret`. `caret(pin)` lets you show where the model is writing: `editor.peer('ai', { pin, name: 'AI' })`.

`agent` never sends the document. The model gets tools that run on the engine, and reads what it needs:

| Tool | What it does |
| --- | --- |
| `outline` | The headings, and how long the document is |
| `find` | Every place a text appears, whatever the case or accents |
| `read` | Blocks in order, a page at a time |
| `replace` | Exact words in one block. The rest keeps its formatting |
| `replace_all` | A text everywhere |
| `insert`, `rewrite`, `delete` | Whole blocks, in Markdown |
| `comment` | A note on exact words, for the writer to decide |

`only` limits them. A model with `only: ['find', 'read']` can answer questions and cannot change a letter.

### Review what it did

```js
const before = editor.state.versions
await agent(model, editor, 'Tighten the introduction')
editor.run((doc) => doc.compare(before))  // new words in blue, removed ones struck out
editor.restore(before)                    // or take all of it back, formatting too
```

## Big things in few lines

These are the functions in `rubric-editor/recipes`, whole. Use them as they are, or copy one and change it. The buttons run them here, on a new page, with the model this page has. On claude.ai that is Claude, the only one a page there may call. Anywhere else it is the one you choose under More, AI model.

### A whole team on one page

One call makes a plan, then every section gets a writer, and all of them write at the same moment. You can keep typing between them. Pass a list, `team([gpt, gemini, claude], …)`, and different models write side by side on the same page.

```js
export async function team(model, ed, brief, { writers = 4, signal } = {}) {
  const models = [model].flat();
  const plan = await json(models[0], `Plan a document as ${writers} sections. Request: ${brief}
Return a JSON array of ${writers} objects {"title": string, "covers": string}.`, { signal }, Array.isArray);

  let at = ed.state.focus;
  ed.run((doc) => {
    for (const s of plan) {
      at = doc.after(at);
      doc.markdown('## ' + s.title);
      s.at = at = doc.state().focus;
    }
  });

  await Promise.all(plan.map(async (s, i) => {
    const m = models[i % models.length];
    const others = plan.map((x) => x.title).filter((x) => x !== s.title).join('; ');
    const key = 'writer' + i;
    await write(m, ed, `Write the section "${s.title}" of a document about: ${brief}. It covers ${s.covers}.
Others are writing: ${others}. The title is already there: start with the first sentence of the text, about 120 words.`,
      { at: s.at, signal, caret: (pin) => ed.peer(key, caret(m, pin)) }).finally(() => ed.peer(key, null));
  }));
}
```

<!--embed {"kind":"run","name":"team"}-->

### Three answers, keep the best

Each version lives on its own branch. Read them side by side, and merge the one you like as if a colleague had written it. Pass a list of models to give all of them the same request, and keep the best answer.

```js
export function branches(model, ed, ask, styles = ['as briefly as possible', 'warm and personal', 'exact and formal'], { signal } = {}) {
  const ways = Array.isArray(model)
    ? model.map((m) => [m, m.label ?? 'AI', ask])
    : styles.map((style) => [model, style, `${ask}. Do it ${style}.`]);
  return Promise.all(ways.map(async ([m, style, ask]) => {
    const s = ed.state;
    const branch = new Desk({ doc: ed.doc.fork() });
    branch.doc.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
    await (s.empty ? agent : edit)(m, branch, ask, { signal });
    return Object.assign(branch, { style });
  }));
}
```

<!--embed {"kind":"run","name":"best"}-->

### A reader who cannot touch the text

Give a model only the tools that read and comment, and it becomes a critic. It is not a matter of trust: the tools that write are not there.

```js
export const critic = (model, ed, who = 'a sharp, kind editor', options) =>
  agent(model, ed, `Read this document as ${who}. Leave a comment on each passage that is wrong, unclear or could be
stronger, with a concrete suggestion. At most ten.`, { ...options, only: ['outline', 'find', 'read', 'comment'] });
```

<!--embed {"kind":"run","name":"critic"}-->

### The same document in another language, live

Write on the left, and the translation follows on the right, block by block. Only what changed goes to the model.

```js
export function mirror(model, from, to, language, { wait = 1200, signal, onWork = () => {} } = {}) {
  const done = new Map(); // block in `from` → { to: its twin, text: what was translated }
  const quiet = { focus: false, reveal: false };
  let timer;
  let busy = false;
  let over = false;

  /** The same blocks in the same order, still without their words. */
  const shape = (blocks) => to.run((doc) => {
    let last = null;
    for (const b of blocks) {
      const x = done.get(b.id) ?? { to: last === null ? 0 : doc.after(last), text: '' };
      done.set(b.id, x);
      last = x.to;
      doc.select(x.to, 0);
      const now = doc.info(x.to);
      ['type', 'indent', 'flag'].forEach((name, k) => { if (now[name] !== b.info[name]) doc.setAttr(k, b.info[name]); });
      const data = from.doc.string(b.info.data); // an image's address, a table's widths, an embed
      if (doc.string(now.data) !== data) doc.setAttr(3, doc.intern(data));
    }
    for (const [id, x] of done) {
      if (blocks.some((b) => b.id === id)) continue;
      doc.select(x.to, 0, x.to, doc.info(x.to).length);
      doc.removeBlocks();
      done.delete(id);
    }
  }, quiet);

  const pass = async () => {
    if (busy) return later();
    if (over || from.gone || to.gone) return;
    const blocks = [];
    for (let id = 0; id !== null; id = from.doc.next(id)) blocks.push({ id, info: from.doc.info(id), text: from.doc.text(id) });
    shape(blocks);
    const work = blocks.filter((b) => done.get(b.id).text !== b.text).slice(0, 40);
    if (!work.length) return;
    busy = true;
    onWork(true);
    try {
      const out = await json(model, `Translate each string of this array into ${language}. Keep names, code and any control
characters as they are. Return a JSON array of ${work.length} strings.\n\n${JSON.stringify(work.map((b) => b.text))}`,
        { signal }, (x) => Array.isArray(x) && x.length === work.length);
      if (over || to.gone) return;
      to.run((doc) => work.forEach((b, k) => {
        const x = done.get(b.id);
        if (!x) return;
        x.text = b.text;
        doc.select(x.to, 0, x.to, doc.info(x.to).length);
        doc.insert(typeof out[k] === 'string' && out[k] ? out[k] : b.text);
      }), quiet);
    } finally {
      busy = false;
      onWork(false);
    }
    later(); // for what was written meanwhile, and what did not fit in this pass
  };
  // After a failure it waits for the next change.
  const run = () => pass().catch((e) => from.emit('failed', e));
  const later = () => { clearTimeout(timer); if (!over) timer = setTimeout(run, wait); };
  const off = from.on('change', later);
  run();
  return () => { over = true; off(); clearTimeout(timer); };
}
```

<!--embed {"kind":"run","name":"mirror"}-->

### Blocks that know the answer

A block that holds a question. It reads the document, answers, and keeps the answer for everyone.

```js
export const living = (model) => ({
  embeds: {
    living: (data, update, ed) => {
      const make = (tag, props) => Object.assign(document.createElement(tag), props);
      const ask = make('input', { value: data.ask ?? '', placeholder: 'What should this block always know?', ariaLabel: 'Question for this block' });
      const out = make('p', { textContent: data.text ?? 'Press Enter to answer from this document.' });
      const go = async () => {
        const m = model();
        if (!m || !ask.value.trim()) return;
        out.textContent = 'Reading the document';
        try {
          const { text } = await agent(m, ed, `Answer in at most three sentences, from the document only: ${ask.value}`, { only: ['outline', 'find', 'read'] });
          update({ ask: ask.value, text });
        } catch (e) {
          out.textContent = e.message ?? 'No answer';
        }
      };
      ask.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
      const box = make('div', { className: 'rb-living' });
      box.append(ask, out, make('button', { type: 'button', textContent: 'Answer again', onclick: go }));
      return box;
    },
  },
});
```

<!--embed {"kind":"run","name":"living"}-->

### A colleague inside the document

Write `@ai sort this by price` on a line and go on to the next. It does the work where you asked, and ticks the line. The same function runs in a page or on your server, where it works for everyone who has the document open.

```js
export function teammate(model, ed, { name = '@ai', signal, onWork = () => {} } = {}) {
  const taken = new Set();
  const { doc } = ed;
  const word = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** Whether someone still has their caret in the line. */
  const writing = (id) => ed.state.focus === id || [...ed.peers.values()].some((p) => p.pin && doc.findPin(p.pin[2], p.pin[3])?.id === id);
  /** What a line asks for, or null: it needs the name as a word of its own, a request, and no tick. */
  const request = (id) => {
    const text = doc.text(id);
    const [, ask] = text.match(new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])(.*)`, 'iu')) ?? [];
    return !ask || ask.trim().length < 4 || text.includes('✓') ? null : ask.trim();
  };

  const look = async () => {
    for (const id of new Set(doc.find(name).filter((_, i) => i % 2 === 0))) {
      const ask = !ed.gone && !taken.has(id) && !writing(id) && request(id);
      if (!ask) continue;
      taken.add(id);
      onWork(ask);
      try {
        const { text } = await agent(model, ed, `${ask}\n(This was asked in block ${id}. Leave that block as it is.)`,
          { signal, caret: (pin) => ed.peer('mate', caret(model, pin)) });
        ed.run((doc) => {
          const was = doc.pin();
          doc.select(id, doc.info(id).length);
          doc.insert(' ✓ ' + text);
          const back = doc.findPin(was[2], was[3]);
          if (back) doc.select(back.id, back.offset);
        }, { focus: false, reveal: false });
      } catch (e) {
        ed.emit('failed', e);
      }
      ed.peer('mate', null);
      onWork(null);
    }
  };
  let timer;
  const soon = () => { clearTimeout(timer); timer = setTimeout(look, 500); };
  const off = [ed.on('change', soon), ed.on('select', soon)];
  return () => { off.forEach((f) => f()); clearTimeout(timer); };
}
```

<!--embed {"kind":"run","name":"mate"}-->

### Ask a novel

562,490 words do not fit in most prompts. They do not have to: the engine searches the whole book in about ten milliseconds, and the model reads the pages it needs.

```js
const { text } = await agent(model, editor, 'What does Pierre do on the night of the comet, and in which chapter?', {
  only: ['outline', 'find', 'read'],
})
```

<!--embed {"kind":"run","name":"novel"}-->

### Who wrote this

Every letter knows its author, so the share a model wrote is a sum and not a guess.

```js
export function credits(ed) {
  const names = ed.doc.map('u:');
  const by = new Map();
  const list = ed.doc.list('authors');
  for (let i = 0; i < list.length; i += 2) {
    const who = names.get('u:' + list[i]) ?? 'author ' + list[i];
    by.set(who, (by.get(who) ?? 0) + list[i + 1]);
  }
  return [...by].map(([who, characters]) => ({ who, characters })).filter((x) => x.characters).sort((a, b) => b.characters - a.characters);
}
```

## On a server

`Desk` is an editor without a page. It runs in workers and in Node 22, and everything that takes an editor takes one: `sync`, `agent`, `write`, the recipes.

```js
import { readFile } from 'node:fs/promises'
import { Desk } from 'rubric-editor'
import { sync } from 'rubric-editor/sync'
import { openai } from 'rubric-editor/ai'
import { teammate } from 'rubric-editor/recipes'

const engine = await WebAssembly.compile(await readFile('node_modules/rubric-editor/web/rubric.wasm'))
const desk = new Desk({ engine })
sync(desk, 'ws://localhost:8787/plan', { name: 'AI' })
teammate(openai({ url: 'http://localhost:11434/v1', model: 'qwen3.5' }), desk)   // now it answers everyone
```

## Speed

The same document and the same jobs, each in a fresh page, each editor through its own fastest way in. Times are in milliseconds and include the layout.

**1,000 blocks, 41,787 words**

| | Open | Type a letter | All bold | Undo | HTML |
| --- | --- | --- | --- | --- | --- |
| Rubric | 32 | 0.4 | 5.5 | 2.8 | 3.4 |
| Tiptap 3.35.4 | 85 | 0.9 | 117 | 87 | 4.8 |
| Lexical 0.54 | 70 | 1.0 | 60 | 38 | 11 |
| Quill 2.0.3 | 80 | 2.1 | 70 | 199 | 9.6 |
| Slate 0.148 | 115 | 1.7 | 88 | 75 | none built in |

**All of War and Peace: 11,723 blocks, 562,490 words**

| | Open | Type a letter | All bold | Undo | HTML |
| --- | --- | --- | --- | --- | --- |
| Rubric | 55 | 0.4 | 7.2 | 5.4 | 29 |
| Tiptap 3.35.4 | 688 | 5.4 | 7.5 s | 7.0 s | 36 |
| Lexical 0.54 | 490 | 6.0 | 465 | 398 | 95 |
| Quill 2.0.3 | 1.3 s | 32 | 1.3 s | 17.1 s | 200 |
| Slate 0.148 | 1.0 s | 16 | 924 | 914 | none built in |

Run it yourself with `node bench/editors.mjs 1000`. Rubric is fast for two reasons. The engine works on whole stretches of text, and marking a novel bold is one edit instead of eleven thousand. And the browser holds only the blocks near the screen, where the others keep every block in the page. In a short document the second reason gives less, which is why both sizes are here.

## Styling

`style.css` has the look. Colours are variables, and every block is a plain class:

```css
.rubric { --red: #0a7; --ink: #111; --bg: #fff }
.rb-heading1 { font: 700 40px/1.1 Georgia }
.rb-callout { background: #eef }
```

The parts are `.rb-page`, `.rb-paragraph`, `.rb-heading1` to `3`, `.rb-bullet`, `.rb-number`, `.rb-todo`, `.rb-quote`, `.rb-callout`, `.rb-code`, `.rb-toggle`, `.rb-row` with `.rb-cell`, `.rb-image`, `.rb-embed`, `.rb-atom` and `.rb-peer`. `.rb-first` and `.rb-last` mark the ends of a stretch of the same kind. Highlights are `::highlight(rb-hit)`, `rb-note` and `rb-t1` to `rb-t5` for code.

## Reference

### Editor

| | |
| --- | --- |
| `new Editor({ element, engine, content, doc, author, editable, placeholder, extensions })` | |
| `state` | Selection, counts, version. A fresh object after each change |
| `run(f, { reveal, focus })` | Changes the document, then draws |
| `exec(command, ...values)` | |
| `use(extension)` | |
| `on(event, f)` | Returns a function that stops listening |
| `setContent`, `getJSON`, `getHTML`, `getMarkdown`, `getText` | |
| `receive(bytes)` | Edits from another copy. 0 fine, 1 malformed, 2 something is missing |
| `merge(bytes)` | Edits made here by a model or on a branch. Passes them on to the others |
| `goto`, `restore` | |
| `search(text, exact)`, `hit(1)` | Finds, then goes from one match to the next |
| `peer(key, { pin, name, color })` | Shows someone's caret. `null` takes it away |
| `focus()`, `destroy()` | |

Events: `change`, `select`, `ops`, `save`, `destroy`, `draw`, `focus`, `blur`, `past`, `comment`, `atom`, `timed`, `recovered`, `online`, `failed`.

### Doc

| | |
| --- | --- |
| `select(a, offset, b, offset)`, `selectAll()` | |
| `insert(text)`, `remove(back)`, `markdown(md)`, `after(id)`, `moveTo(id)`, `removeBlocks()` | |
| `mark(name, value)`, `markAt(name)`, `clearMarks()` | |
| `setAttr(key, value)` | 0 type, 1 indent, 2 flag, 3 data, 4 alignment |
| `group(f)`, `undo()`, `redo()` | |
| `at(row)`, `row(id)`, `next(id)`, `prev(id)`, `text(id)`, `info(id)` | |
| `find(text, exact)`, `replaceAll(text, by, exact)` | |
| `export('html' or 'markdown' or 'text', selection)` | |
| `put(key, value)`, `map(prefix)` | Small values that sync with the text |
| `since(version)`, `have()`, `missing(have)`, `apply(bytes)`, `fork()` | |
| `goto`, `restore`, `compare`, `review`, `log` | |
| `pin()`, `findPin(author, time)` | A place that survives other people's edits |

The types are in `index.d.ts`.

## What to know before you use it

- Blood is younger than 1.0, and its authors do not recommend it for production yet. If the engine stops, the editor starts it again with your text.
- Tested in Chromium, Firefox and WebKit, with the event orders that Gboard, iOS and macOS keyboards send. Not tested on a phone in the hand.
- The browser holds only the blocks near the screen, so the browser's own Find and Print see only those. Use `editor.search`, and export to print.
- Moving a block writes it again in its new place. Words that someone else types in it at that very moment stay where the block was.
- A click in a link puts the caret there. Ctrl or ⌘ and a click opens it.
- Marking changes shows words that came and went. Formatting is taken back with them by `restore`, and is not marked.
- In a table cell you can have lines, lists, to-dos and small headings, not tables or images.
- HTML import needs a browser, because it uses the browser's parser. Markdown and JSON work anywhere.
- The history grows with every edit. A document of 562,490 words opens from its history in under 50 ms.

## Contact

[Issues](https://github.com/Vajbratya/rubric/issues) · [@nparadise0001](https://x.com/nparadise0001) · [laudobook.com](https://laudobook.com)
