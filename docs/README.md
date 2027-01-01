# Documentation

Blood Docs is a Google Docs-style rich text editor for documents that people and AI models write together. The engine is a CRDT written in [Blood](https://blood-lang.org) and compiled to WebAssembly. The library around it is plain JavaScript with TypeScript types and no runtime dependencies in the browser.

# Start

## Installation

Run the full editor locally, with or without a model:

```bash
npx github:Vajbratya/blooddocs
AI_URL=http://localhost:11434/v1 AI_MODEL=qwen3.5 npx github:Vajbratya/blooddocs
```

Install it in a project:

```bash
npm install github:Vajbratya/blooddocs
```

## Quick start

The editor mounts on an element that has a height.

```js
import { loadEngine, Editor } from 'blooddocs'
import 'blooddocs/style.css'

const editor = new Editor({
  element: document.querySelector('#page'),
  engine: await loadEngine(),
  content: '# Hello\n\nWrite here.',
  placeholder: 'Write something',
})

editor.on('change', () => save(editor.getJSON()))
```

`content` accepts Markdown, HTML or Tiptap JSON and detects the format. The element becomes the scroll container. Load the engine once and share it between editors.

### React

```js
import { BloodDocs, useBloodDocsState } from 'blooddocs/react'

function Page() {
  return (
    <BloodDocs content="# Hello" style={{ height: 600 }} onChange={(ed) => save(ed.getMarkdown())}>
      {(ed) => <Bar editor={ed} />}
    </BloodDocs>
  )
}
function Bar({ editor }) {
  const words = useBloodDocsState(editor, (ed) => ed.state.words)
  return <button onClick={() => editor.exec('toggle', 'bold')}>Bold, {words} words</button>
}
```

`useBloodDocs(options)` returns `[ref, editor]` for a custom layout.

### Vue, Svelte and web components

```js
// Vue 3
import { BloodDocs } from 'blooddocs/vue'      // <BloodDocs :content="md" @change="save" />

// Svelte
import { blooddocs } from 'blooddocs/svelte'   // <div use:blooddocs={{ content, onChange }} />

// Any page
import 'blooddocs/element'                  // <blood-docs># Hello</blood-docs>
```

# The document

## Document model

A document is a list of blocks. A block has a type, attributes and text. Blocks and characters have permanent identities, which undo, versions, comments, attribution and merging rely on.

- **Blocks**: paragraph, heading1 to heading3, bullet, number, todo, quote, callout, code, toggle, table row, image, rule, and embed for your own
- **Marks**: bold, italic, underline, strike, code, link, highlight, superscript and subscript, color, size, font
- **Attributes**: type, indent, flag (a ticked to-do, a closed toggle), data (a code block's language, an image's address), alignment
- **Objects in a line**: formulas, mentions, footnotes, variables, and your own

Change a document inside `run`, which renders once at the end:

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

## Import and export

```js
editor.getJSON()        // Tiptap JSON
editor.getHTML()
editor.getMarkdown()
editor.getText()
editor.setContent(any)  // Markdown, HTML or Tiptap JSON
editor.exec('insertMarkdown', '- one\n- two')
```

Tiptap JSON goes both ways for headings, lists, tasks, quotes, code, tables with merged cells and column widths, images, details, mentions, formulas, text style and alignment. A node that Blood Docs does not know keeps its text.

Word files go both ways too:

```js
import { toDocx, fromDocx } from 'blooddocs/docx'

editor.setContent(await fromDocx(new Uint8Array(await file.arrayBuffer())))
const bytes = await toDocx(editor.getJSON())
```

OpenDocument and EPUB use the same JSON, in the browser and in Node:

```js
import { toOdt, toEpub } from 'blooddocs/convert'

const odt = await toOdt(editor.getJSON(), { page: editor.pages.now, vars: editor.variables.values })
const epub = await toEpub(editor.getJSON(), { title: 'Field guide', author: 'Ana' })
```

Store the operation log to keep the history:

```js
const bytes = editor.doc.since(0)

const doc = new Doc(engine)
doc.apply(bytes)
new Editor({ element, engine, doc })
```

> [!NOTE]
> The log contains deleted text. Export Markdown, HTML or JSON when deleted text must not leave the application.

## Commands and shortcuts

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

## Blocks and objects

Extensions from `blooddocs/blocks`. Each one is optional.

```js
import { notes, variables, lock, charts, diagrams, board, media, ruby, pagebreak } from 'blooddocs/blocks'

editor.use(notes({ edit: (note) => openForm(note) }))
editor.notes.add('Source: annual report')            // a footnote at the caret

editor.use(variables())
editor.variables.add('client')                       // {{client}} in Markdown
editor.variables.add('status', { type: 'choice', options: ['draft', 'sent'] })
editor.variables.set('client', 'Acme')               // changes everywhere, for everyone
lock(editor)                                         // everything else is read-only

editor.use(charts())
editor.exec('chart', 'bar')                          // from the table at the caret
editor.use(diagrams(() => import('mermaid')))
editor.exec('diagram')
editor.use(board())
editor.exec('board')                                 // a shared whiteboard
editor.use(media())
editor.exec('embed', { kind: 'media', url: 'https://www.youtube.com/watch?v=…' })
editor.exec('count', 'i')                            // i, ii, iii in the numbered list at the caret
```

| Extension | Adds |
| --- | --- |
| `notes` | Footnotes that number themselves, at the end of the document or of their page |
| `variables` | Values that stand in many places, with rules: `text`, `number`, `date`, `email`, `choice` or `/pattern/` |
| `lock` | Locked blocks. The engine rejects local edits to them, models included |
| `charts` | Bar, line and pie charts from a table or from lines of numbers |
| `diagrams` | Mermaid diagrams |
| `board` | A whiteboard with notes, shapes, arrows and free drawing |
| `media` | YouTube, Vimeo, Twitch, Spotify, and audio and video files |
| `ruby`, `pagebreak` | Reading aids above words, and forced page breaks |

> [!NOTE]
> Locks guide honest users. To keep someone from writing, return `'read'` for them in the server's `allow`.

## Pages and print

`pages()` adds a page view with real page breaks, headers, footers and footnotes. The setup is stored in the document and shared by everyone.

```js
import { pages, print } from 'blooddocs/pages'

editor.use(pages())
editor.pages.set({
  on: true,
  size: 'A4',                          // A3, A4, A5, Letter, Legal
  wide: false,                         // landscape
  margins: [25, 25, 25, 25],           // millimetres: top, right, bottom, left
  header: '{title}',
  footer: 'Page {page} of {pages}',
})
editor.pages.count                     // number of pages
await print(editor)                    // the print dialog, which also saves as PDF
```

Print and PDF use the pages on the screen: same breaks, same numbers.

## Extensions

An extension is an object. Every field is optional.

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

## Styling

Colors are CSS variables, and every block has a class:

```css
.blooddocs { --red: #0a7; --ink: #111; --bg: #fff }
.rb-heading1 { font: 700 40px/1.1 Georgia }
.rb-callout { background: #eef }
```

The parts are `.rb-page`, `.rb-paragraph`, `.rb-heading1` to `3`, `.rb-bullet`, `.rb-number`, `.rb-todo`, `.rb-quote`, `.rb-callout`, `.rb-code`, `.rb-toggle`, `.rb-row` with `.rb-cell`, `.rb-image`, `.rb-embed`, `.rb-atom` and `.rb-peer`. `.rb-first` and `.rb-last` mark the ends of a stretch of the same kind. Highlights are `::highlight(rb-hit)`, `rb-note` and `rb-t1` to `rb-t5` for code.

# Together

## Collaboration

Every change is a small binary update. Updates can arrive in any order, over any transport, and all replicas converge:

```js
editor.on('ops', (bytes) => socket.send(bytes))
socket.binaryType = 'arraybuffer'
socket.onmessage = (e) => editor.receive(new Uint8Array(e.data))
```

The included server handles joining, catch-up, presence, persistence and reconnection:

```js
// On the server:
import { serve } from 'blooddocs/server'
await serve({
  dir: './docs',
  allow: async (request, name) =>
    request.headers.origin === 'https://app.example.com' && (await mayWrite(request, name)),
})

// In the page:
import { sync } from 'blooddocs/sync'
const stop = sync(editor, 'wss://docs.example.com/plan', { name: 'Ana', color: '#1d49c9' })
```

`allow` authorizes each connection. Return `'read'` for read-only access. Without it, only pages on the same machine can connect. Check `origin` as above when you authenticate with cookies. The server binds to localhost unless you pass `host: '0.0.0.0'`.

> [!NOTE]
> Writers are trusted. Malformed updates are rejected, but updates are not signed, so author ids can be forged by anyone with write access.

### HTTP API and webhooks

```js
const server = await serve({
  dir: './docs',
  allow,
  api: true,
  webhook: { url: 'https://example.com/hooks/blooddocs', secret: process.env.HOOK_SECRET },
})

await server.write('plan', '# Plan', { as: 'Importer' })
const word = await server.read('plan', 'docx')
```

| Request | Does |
| --- | --- |
| `GET /api/documents` | Lists the documents |
| `GET /api/documents/:name?format=` | `json`, `html`, `md`, `text`, `docx`, `odt` or `epub` |
| `PUT /api/documents/:name` | Replaces the content, in Markdown or Tiptap JSON. `?suggest` offers the difference as suggestions |
| `POST /api/documents/:name` | Adds Markdown at the end |
| `DELETE /api/documents/:name` | Deletes the document |

Every request goes through `allow`. Changes reach everyone who has the document open. The webhook receives `{ event, name, versions, words, at }` after each save, signed with HMAC SHA-256 in `x-blooddocs-signature`.

With a custom transport, a new replica sends `doc.have()` and gets `doc.missing(have)` back. `receive` returns 0 on success, 1 for malformed data and 2 when earlier updates are missing.

## Comments

```js
import { comments } from 'blooddocs/extras'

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

## Suggestions

In suggesting mode, edits are visible to everyone and wait for a review. Insertions, deletions, formatting and block changes are tracked, for people and for models.

```js
editor.doc.suggest()                   // suggest from here on
editor.doc.suggest(false)              // back to editing

await edit(model, editor, 'Shorten this', { suggest: true })   // a model that only suggests

editor.doc.list('changes')             // the blocks that have suggestions
editor.run((doc) => doc.review(true))  // accepts the ones in the selection. false rejects them
editor.run((doc) => doc.settle(true))  // accepts all of them
editor.getJSON({ changes: true })      // with `insertion` and `deletion` marks
```

Suggestions are part of the document: they sync, they are saved, and an accepted or rejected one can be undone. Word files keep them as tracked changes in both directions.

### Comparing documents

`compare` shows the difference with another version as suggestions. It accepts Markdown, HTML, Tiptap JSON or an imported Word file.

```js
import { compare } from 'blooddocs/compare'

compare(editor, await fromDocx(bytes), { name: 'contract-v2.docx' })
compare(editor, markdown, { suggest: false })   // applies it, with as few edits as possible
```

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

`goto` costs what the edits touched, not the length of the document. `doc.log()` lists the operations with author and time.

# AI

A model is an author. It works on a fork under its own author id, and its edits merge like those of any collaborator. It never locks the document or overwrites concurrent typing, and its changes can be reviewed, reverted or replayed.

## Providers

A model is a function: `model(prompt, { signal, onText, tools })` resolves to `{ text }`. Four adapters create one:

```js
import { openai, anthropic, sdk, plain } from 'blooddocs/ai'

// OpenAI-compatible APIs: GPT, Gemini, Mistral, DeepSeek, Grok, Qwen, OpenRouter, Groq
const cloud = openai({ url: '/api/ai', model: 'gpt-6-astra' })

// Local models: Ollama, LM Studio, llama.cpp, vLLM
const mine = openai({ url: 'http://localhost:11434/v1', model: 'qwen3.5' })

// Claude
const claude = anthropic({ url: '/api/claude', model: 'claude-opus-5-6' })

// Any provider of the Vercel AI SDK
import * as ai from 'ai'
const viaSdk = sdk({ ai, model: provider('some-model') })

// Any function from text to text. Tool calls are emulated
const tiny = plain(async function* (prompt) { yield* myModel.stream(prompt) }, { label: 'tiny' })
```

`openai` accepts the base URL of a service, or a proxy endpoint that adds the key:

```js
// Route handler
export async function POST(request) {
  return fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.AI_KEY}`, 'content-type': 'application/json' },
    body: await request.text(),
  })
}
```

> [!NOTE]
> Never ship an API key to the browser. Authenticate and rate limit the proxy endpoint.

Each model signs its text with its name, which `credits(editor)` reports. Override it with `label`.

## Editing functions

```js
import { edit, write, agent, completion } from 'blooddocs/ai'

await edit(model, editor, 'Make it warmer')             // the selected blocks, word by word
await write(model, editor, 'Explain why')               // streams in at the caret, as real blocks
await agent(model, editor, 'Fix every typo')            // the whole document, through tools
editor.use(completion({ model, auto: true }))           // grey words after the caret, Tab takes them
```

The first three accept `{ signal, author, as, suggest }`. `write` and `agent` also accept `caret(pin)`, which reports where the model is writing: `editor.peer('ai', { pin, name: 'AI' })`.

`agent` does not send the document to the model. The model reads and edits through tools that run in the engine:

| Tool | What it does |
| --- | --- |
| `outline` | The headings, and how long the document is |
| `find` | Every place a text appears, whatever the case or accents |
| `read` | Blocks in order, a page at a time |
| `replace` | Exact words in one block. The rest keeps its formatting |
| `replace_all` | A text everywhere |
| `insert`, `rewrite`, `delete` | Whole blocks, in Markdown |
| `comment` | A note on exact words, for the writer to decide |

`only` restricts the tools. With `only: ['find', 'read']` the model can answer questions but not edit.

## Reviewing changes

```js
const before = editor.state.versions
await agent(model, editor, 'Tighten the introduction')
editor.run((doc) => doc.compare(before))  // new words in blue, removed ones struck out
editor.restore(before)                    // or take all of it back, formatting too
```

# Recipes

Ready-made functions from `blooddocs/recipes`, with their full source. In the live demo, each one runs on a new page with the model selected under **More → AI model**.

## team

Plans a document, then writes every section in parallel. Pass a list, `team([gpt, gemini, claude], …)`, to share the work between models.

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

## branches

Creates alternative versions on separate branches. Merge the one to keep. Pass a list of models to compare their answers to the same request.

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

## critic

A reviewer with read and comment tools only. The model has no tool that changes text.

```js
export const critic = (model, ed, who = 'a sharp, kind editor', options) =>
  agent(model, ed, `Read this document as ${who}. Leave a comment on each passage that is wrong, unclear or could be
stronger, with a concrete suggestion. At most ten.`, { ...options, only: ['outline', 'find', 'read', 'comment'] });
```

## mirror

Keeps a translated copy in sync, block by block. Only changed blocks are sent to the model.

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

## living

A block that holds a question, answers it from the document and stores the answer for all collaborators.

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

## teammate

An agent that picks up `@ai` requests from the text, works in place and ticks the line. Runs in the browser or on a server.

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

## Long documents

The engine searches 562,490 words in about 10 ms, so a model can answer questions about documents that do not fit in its context.

```js
const { text } = await agent(model, editor, 'What does Pierre do on the night of the comet, and in which chapter?', {
  only: ['outline', 'find', 'read'],
})
```

## blame

Reports how much of the text each author wrote.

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

# Reference

## Painting

`editor.paint` gives every letter of a range its own background color. It is one edit, however many letters there are, so it is quick enough to run on every frame: a heat map, a syntax highlighter, the confidence of a model for each word.

```js
const id = editor.doc.at(0)                    // the block to start from
const palette = [0xffe3de, 0xf7aaa0, 0xd5180f]

// Pairs: how many letters, and 1 + the place of their color. 0 is no color.
editor.paint(id, palette, [5, 1, 1, 0, 8, 3])
```

Letters are counted from the start of the block, or from `offset`, and go on in the blocks that follow. Each letter keeps its color when text is typed around it, and in every copy of the document. A picture replaces the one before it, and undo brings that one back.

| Option | Description |
| --- | --- |
| `offset` | The letter of the block to start from |
| `data` | A `Uint8Array` that is kept with the picture. `doc.paintData(id)` reads it back, also after undo |

Colors are drawn on a canvas behind the text, so a new picture costs no layout. In Chromium, 18,000 letters in 2,295 stretches take 0.1 ms in the engine and 1.5 ms to draw. Paint is for the screen: it is not part of exports, and a copied letter has no color.

[War and Peace, the war part](https://vajbratya.github.io/blooddocs/#play) is a game that is drawn this way. Each of its frames is one edit, and `data` holds its state, so undo takes the game back in time. Its source is in [`web/war.js`](https://github.com/Vajbratya/blooddocs/blob/main/web/war.js) and [`game/`](https://github.com/Vajbratya/blooddocs/tree/main/game).

## Node

`Desk` is a headless editor for workers and Node 22. `sync`, `agent`, `write` and the recipes accept one wherever they accept an editor.

```js
import { readFile } from 'node:fs/promises'
import { Desk } from 'blooddocs'
import { sync } from 'blooddocs/sync'
import { openai } from 'blooddocs/ai'
import { teammate } from 'blooddocs/recipes'

const engine = await WebAssembly.compile(await readFile('node_modules/blooddocs/web/blooddocs.wasm'))
const desk = new Desk({ engine })
sync(desk, 'ws://localhost:8787/plan', { name: 'AI' })
teammate(openai({ url: 'http://localhost:11434/v1', model: 'qwen3.5' }), desk)
```

## Performance

Milliseconds, including layout. Chromium, 2 cores, a fresh page for each editor, each through its fastest API.

**1,000 blocks, 41,787 words**

| | Open | Type a letter | All bold | Undo | HTML |
| --- | --- | --- | --- | --- | --- |
| Blood Docs | 23 | 0.4 | 5.6 | 2.5 | 3.5 |
| Tiptap 3.35.4 | 83 | 1.2 | 183 | 111 | 4.2 |
| Lexical 0.54 | 73 | 1.5 | 79 | 46 | 15 |
| Quill 2.0.3 | 96 | 2.8 | 78 | 212 | 10 |
| Slate 0.148 | 148 | 2.3 | 102 | 76 | none built in |

**All of War and Peace: 11,723 blocks, 562,490 words**

| | Open | Type a letter | All bold | Undo | HTML |
| --- | --- | --- | --- | --- | --- |
| Blood Docs | 72 | 0.5 | 9.5 | 5.4 | 29 |
| Tiptap 3.35.4 | 814 | 7.0 | 8.6 s | 10.5 s | 35 |
| Lexical 0.54 | 663 | 11 | 699 | 650 | 145 |
| Quill 2.0.3 | 1.3 s | 33 | 1.5 s | 17.3 s | 368 |
| Slate 0.148 | 1.3 s | 16 | 1.0 s | 1.0 s | none built in |

Reproduce with `node bench/editors.mjs 1000`. Two design choices account for most of the difference: formatting a range is a single operation regardless of its length, and only the blocks near the viewport are in the DOM.

## API reference

### Editor

| Member | What it does |
| --- | --- |
| `new Editor({ element, engine, content, doc, author, editable, placeholder, extensions })` | |
| `state` | Selection, counts, version. A fresh object after each change |
| `run(f, { reveal, focus })` | Changes the document, then draws |
| `exec(command, ...values)` | |
| `paint(id, palette, cells, { offset, data })` | A color for each letter. See [Painting](#painting) |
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

| Member | What it does |
| --- | --- |
| `select(a, offset, b, offset)`, `selectAll()` | |
| `insert(text)`, `remove(back)`, `markdown(md)`, `after(id)`, `moveTo(id)`, `removeBlocks()` | |
| `mark(name, value)`, `markAt(name)`, `clearMarks()` | |
| `setAttr(key, value)` | 0 type, 1 indent, 2 flag, 3 data, 4 alignment |
| `group(f)`, `undo()`, `redo()` | |
| `at(row)`, `row(id)`, `next(id)`, `prev(id)`, `text(id)`, `info(id)` | |
| `find(text, exact)`, `replaceAll(text, by, exact)` | |
| `paint(id, palette, cells, options)`, `painted(id)`, `paintData(id)` | |
| `export('html' or 'markdown' or 'text', selection)` | |
| `put(key, value)`, `map(prefix)` | Small values that sync with the text |
| `since(version)`, `have()`, `missing(have)`, `apply(bytes)`, `fork()` | |
| `goto`, `restore`, `compare`, `review`, `log` | |
| `suggest(on)`, `settle(keep)`, `changeAt(id, offset)` | Suggestions |
| `adopt(author)` | Makes what an earlier session wrote undoable |
| `pin()`, `findPin(author, time)` | A place that survives other people's edits |

TypeScript definitions are in [`types/`](https://github.com/Vajbratya/blooddocs/tree/main/types).

## Limitations

- **Beta.** The engine is built with Blood 0.0.29, a pre-1.0 compiler that its authors do not recommend for production yet. If the engine stops, the editor restarts it and restores the document.
- **Mobile.** Tested with the event sequences of Gboard, iOS and macOS keyboards, not on physical devices.
- **Virtualized view.** The browser's own Find and Print only see the blocks near the viewport. Use `editor.search` and `print`.
- **Moving blocks.** Text that a collaborator types in a block while it is being moved stays at the original position.
- **Links.** A click places the caret. Ctrl or ⌘ and a click opens the link.
- **Tables.** Cells hold lines, lists, tasks and small headings. They do not hold nested tables or images.
- **Page view.** Paragraphs break between lines. Other blocks move to the next page whole.
- **HTML and Word import** require a browser. Markdown and JSON work everywhere, and so does every export.
- **History** grows with every edit.
