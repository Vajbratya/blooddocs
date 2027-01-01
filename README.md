<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.png">
    <img src="docs/media/logo-light.png" alt="Blood Docs" height="96">
  </picture>
</p>

<p align="center">
  <b>An open source Google Docs-style editor, written in <a href="https://blood-lang.org">Blood</a>.</b><br>
  War and Peace has 3.2 million characters and <a href="https://support.google.com/drive/answer/37603">Google Docs stops at 1.02 million</a>.<br>
  Here the whole novel opens in 72 ms, turns bold in 10, and <a href="https://vajbratya.github.io/blooddocs/#play">you can play it</a>. The engine is 260 KB.
</p>

<p align="center">
  <a href="https://github.com/Vajbratya/blooddocs/actions/workflows/test.yml"><img src="https://github.com/Vajbratya/blooddocs/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/Vajbratya/blooddocs/releases"><img src="https://img.shields.io/github/v/release/Vajbratya/blooddocs?color=d3160c&label=release" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-d3160c" alt="MIT license"></a>
  <a href="core"><img src="https://img.shields.io/badge/engine-Blood-d3160c" alt="Engine written in Blood"></a>
  <a href="types"><img src="https://img.shields.io/badge/types-included-d3160c" alt="TypeScript types included"></a>
  <a href="https://x.com/nparadise0001"><img src="https://img.shields.io/badge/follow-%40nparadise0001-171314?logo=x" alt="Follow @nparadise0001"></a>
</p>

<p align="center">
  <a href="https://vajbratya.github.io/blooddocs/"><b>Live demo</b></a> &nbsp;·&nbsp;
  <a href="https://vajbratya.github.io/blooddocs/#play"><b>Play War and Peace</b></a> &nbsp;·&nbsp;
  <a href="docs/README.md">Documentation</a> &nbsp;·&nbsp;
  <a href="docs/README.md#recipes">Recipes</a> &nbsp;·&nbsp;
  <a href="#benchmarks">Benchmarks</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center"><a href="https://vajbratya.github.io/blooddocs/#play"><img src="docs/media/war.webp" alt="A shooter drawn with the letters of War and Peace, inside a text editor. Typing Cannon over Pistol changes the gun. Typing Pen over it draws a line of ink through everyone. Deleting the squares after Napoleon's name takes his health." width="860"></a></p>

## Features

- **Multi-agent editing.** People and any number of models write in the same document at the same time.
- **Model agnostic.** OpenAI-compatible APIs, Anthropic, the Vercel AI SDK, Ollama, vLLM, llama.cpp, or any function that returns text.
- **Fast at any length.** 0.4 ms per keystroke, at 100 words or at 562,490.
- **Real-time collaboration.** CRDT sync over any transport. A WebSocket server is included.
- **Suggestions.** Tracked changes from people and models, with accept and reject. Kept in Word files.
- **History.** Undo that survives a reload, versions, branches, merge and document comparison.
- **Attribution.** Every character knows its author, a person or a model.
- **Paint.** A color for each letter, 60 times a second, as one edit per picture. It can be undone and it syncs.
- **Pages.** Paper sizes, headers, footers, footnotes, print and PDF.
- **Import and export.** Word, OpenDocument, EPUB, PDF, Markdown, HTML and Tiptap JSON.
- **Batteries included.** Tables, comments, charts, diagrams, whiteboards, variables, math, mentions, media, code, toggles.
- **Framework support.** React, Vue, Svelte, web component, Node. No runtime dependencies in the browser.

<p align="center"><img src="docs/media/demo.gif" alt="Four AI writers and a person write on one page. Then all 562,490 words of War and Peace turn red in 9.5 ms." width="860"></p>

## War and Peace, the war part

[Play it in the browser](https://vajbratya.github.io/blooddocs/#play), on a computer or a phone. It is an ordinary document:

- The screen is the novel. Each frame gives about 27,000 letters a color, with [`editor.paint`](docs/README.md#painting).
- Every frame is one edit. Hold `Ctrl Z` and the battle runs backwards. Open Versions and it is a replay.
- Health, shots and soldiers are text. Type a bigger number, and you have it. Type 0 soldiers, and there is peace.
- What you hold is a word. Type Musket, Blunderbuss, Cannon or Sabre over Pistol. There is one more, and it is the best of them.
- The map is text too. Click a wall to open it, or let the cannon do it.
- Any text can be the screen. Paste an email, a contract or your code, and send the link to someone. The link holds the text.

Four battles of the novel, hussars, grenadiers, and Napoleon at the end. The game is 1,800 lines of Blood in [`game/`](game), compiled to 95 KB.

## Installation

```sh
npm install github:Vajbratya/blooddocs
```

Or run the full editor locally:

```sh
npx github:Vajbratya/blooddocs
```

## Quick start

```js
import { loadEngine, Editor } from 'blooddocs'
import 'blooddocs/style.css'

const editor = new Editor({
  element: document.querySelector('#editor'),
  engine: await loadEngine(),
  content: '# Hello world',        // Markdown, HTML or Tiptap JSON
})

editor.on('change', () => save(editor.getJSON()))
```

See the guides for [React](docs/README.md#react), [Vue, Svelte and web components](docs/README.md#vue-svelte-and-web-components), [collaboration](docs/README.md#collaboration) and [Node](docs/README.md#node).

## AI

```js
import { openai, anthropic, agent, completion } from 'blooddocs/ai'
import { team } from 'blooddocs/recipes'

const gpt = openai({ url: '/api/openai', model: 'gpt-6-astra' })
const claude = anthropic({ url: '/api/anthropic', model: 'claude-opus-5-6' })
const local = openai({ url: 'http://localhost:11434/v1', model: 'qwen3.5' })

await agent(gpt, editor, 'Fix every typo and comment on claims that need a source')
await team([gpt, claude, local], editor, 'A field guide to octopuses')
editor.use(completion({ model: local }))
```

A model edits through tools that run inside the engine, under its own author id. It never receives the whole document, never locks it, and everything it does can be reviewed or reverted.

| Recipe | Description |
| --- | --- |
| [`team`](docs/README.md#team) | Several models write one document in parallel |
| [`branches`](docs/README.md#branches) | Alternative drafts on separate branches, merge the best |
| [`critic`](docs/README.md#critic) | A reviewer with read and comment access only |
| [`mirror`](docs/README.md#mirror) | A live translation, block by block |
| [`living`](docs/README.md#living) | Blocks that answer a question from the document |
| [`teammate`](docs/README.md#teammate) | An agent that responds to `@ai` in the text |

## Compared with Tiptap

Everything below is in this repository under the MIT license. The last column is what the [Tiptap documentation](https://tiptap.dev/docs/editor/extensions/overview) lists for each feature, as of December 2026. Prices are from its [pricing page](https://tiptap.dev/pricing) on January 1, 2027, billed annually.

| | Blood Docs | Tiptap |
| --- | :---: | --- |
| AI agents that edit the document | ✓ | Paid add-on |
| Tracked changes | ✓ | Paid add-on, $2,988 a year |
| Compare documents | ✓ | Paid add-on, from $35,628 a year |
| Comments | ✓ | Start plan |
| Version history | ✓ Every edit | Start plan, snapshots |
| Word import and export | ✓ | Start plan |
| PDF, OpenDocument and EPUB export | ✓ | Start plan |
| Paste from Word, Excel and Google Docs | ✓ | Team plan |
| Pages, headers and footers | ✓ | Pilot program |
| Footnotes | ✓ | Pilot program |
| Variables and templates | ✓ | Pilot program |
| Locked content | ✓ | Pilot program |
| Charts and diagrams | ✓ | Pilot program |
| Whiteboard | ✓ | Pilot program |
| List number formats | ✓ | Pilot program |
| Real-time collaboration | ✓ | ✓ Open source |
| Several models writing at once | ✓ | |
| Branch and merge | ✓ | |
| Who wrote each character | ✓ | |
| Make War and Peace bold | 9.5 ms | 8.6 s |

Tiptap has a hosted cloud, a larger ecosystem and years of production use. Blood Docs reads and writes Tiptap JSON, so documents move in both directions.

## For companies

[Open a contract that came back with changes](https://vajbratya.github.io/blooddocs/#p-contract), and accept or reject each one.

- **Redlines.** Compare two versions, or a Word file with the page. The differences are tracked changes, and Word files keep them in both directions.
- **Audit trail.** Every edit is in one append-only log with its author and time. Open the document as it was after any of them.
- **AI under review.** A model can suggest instead of write. Its changes carry its name and wait for a person.
- **Templates.** Lock the clauses and leave the variables open.
- **Access.** [One function](docs/README.md#collaboration) on your server decides who reads and who writes each document.
- **Your servers.** Documents are files in a folder that you choose, without an account or a cloud.
- **Integration.** An [HTTP API](docs/README.md#http-api-and-webhooks) returns Word, OpenDocument, EPUB, HTML, Markdown or JSON, and accepts Markdown or JSON. Webhooks are signed with HMAC.

## Benchmarks

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/speed-dark.svg">
  <img src="docs/media/speed-light.svg" alt="Typing a letter and making everything bold in War and Peace, in five editors" width="860">
</picture>

Milliseconds, including layout. Chromium, 2 cores, a fresh page for each editor.

<!-- bench -->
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
<!-- /bench -->

Reproduce with `node bench/editors.mjs 1000`.

## Architecture

| | |
| --- | --- |
| **Engine** | A CRDT text engine written in [Blood](https://blood-lang.org), compiled to a 260 KB WebAssembly module |
| **View** | Renders only the blocks near the viewport. Input goes through native `beforeinput` and IME events |
| **Storage** | One append-only log. Undo, versions, branches, review, attribution and sync all read from it |
| **AI** | Models are authors. Their edits merge like those of any collaborator |

## Browser support

Chromium, Firefox and WebKit. Every commit runs the [test suite](test) in all three.

## Status

Beta. The API can change before 1.0. The engine is built with Blood 0.0.29, a pre-1.0 compiler. See [Limitations](docs/README.md#limitations).

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues through [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

<p align="center"><a href="https://x.com/nparadise0001">@nparadise0001</a> &nbsp;·&nbsp; <a href="https://laudobook.com">laudobook.com</a></p>
