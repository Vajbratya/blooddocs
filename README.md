<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.png">
    <img src="docs/media/logo-light.png" alt="Rubric" height="96">
  </picture>
</p>

<p align="center">
  <b>A rich text editor where people and AI write at the same time, with any model.</b><br>
  The engine is written in <a href="https://blood-lang.org">Blood</a> and runs as WebAssembly. No dependencies in the page.
</p>

<p align="center">
  <a href="https://vajbratya.github.io/rubric/"><b>Try it in your browser</b></a> &nbsp;·&nbsp;
  <a href="docs/README.md">Docs</a> &nbsp;·&nbsp;
  <a href="docs/README.md#big-things-in-few-lines">AI recipes</a> &nbsp;·&nbsp;
  <a href="https://x.com/nparadise0001">@nparadise0001</a> &nbsp;·&nbsp;
  <a href="https://laudobook.com">laudobook.com</a>
</p>

<p align="center">
  <a href="https://github.com/Vajbratya/rubric/actions/workflows/test.yml"><img src="https://github.com/Vajbratya/rubric/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-d3160c" alt="MIT licence"></a>
</p>

<p align="center"><img src="docs/media/demo.gif" alt="Four AI writers fill one page while a person types above them, then the whole of War and Peace opens, takes a letter and turns bold" width="860"></p>

## Four models on one page, in one line

```js
import { team } from 'rubric-editor/recipes'

await team([gpt, gemini, claude, llama], editor, 'a field guide to octopuses')
```

One call makes a plan. Then every section gets a writer, all of them write at once, and you keep typing in between. Each word knows who wrote it, so you can review one author, take them back, or replay the whole thing letter by letter.

That works because a model is a writer like any other here. It edits a copy under its own name, and its edits come in through the same merge that people's do.

| | |
| --- | --- |
| [A team of writers](docs/README.md#a-whole-team-on-one-page) | Several models, one page, at the same time |
| [Three answers, keep the best](docs/README.md#three-answers-keep-the-best) | Each on its own branch. Merge the one you like |
| [A critic](docs/README.md#a-reader-who-cannot-touch-the-text) | It can comment and cannot change a letter, because it never gets the tools that write |
| [A live translation](docs/README.md#the-same-document-in-another-language-live) | Write on the left, and the other language follows on the right |
| [Living blocks](docs/README.md#blocks-that-know-the-answer) | A block that holds a question and answers it from the document |
| [A colleague](docs/README.md#a-colleague-inside-the-document) | Write `@ai sort this table by price` and go on with the next line |
| [Ask a novel](docs/README.md#ask-a-novel) | The model searches 562,490 words through tools that run in the engine |

Every recipe is between 3 and 62 lines, and you can read it whole in the docs.

## Any model

```js
import { openai, anthropic, sdk, plain } from 'rubric-editor/ai'

openai({ url: 'http://localhost:11434/v1', model: 'qwen3.5' })   // Ollama, LM Studio, llama.cpp, vLLM: no key
openai({ url: '/api/ai', model: 'gpt-6-astra' })                 // GPT, Gemini, Mistral, DeepSeek, Grok, OpenRouter, Groq
anthropic({ url: '/api/claude' })                                // Claude
sdk({ ai, model })                                               // any provider of the Vercel AI SDK
plain(async (prompt) => answer)                                  // any function from text to text
```

`plain` gives tools to models that have none, so even one that only knows how to talk can work through a long document.

## Fast on any length

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/speed-dark.svg">
  <img src="docs/media/speed-light.svg" alt="Typing a letter and making everything bold in War and Peace, in five editors" width="860">
</picture>

<!-- bench -->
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
<!-- /bench -->

Each editor runs in a fresh page and goes through its own fastest way in. Rubric leads in all of it except the HTML of a short document, where three editors are about even. Run it yourself with `node bench/editors.mjs 1000`, or press **Race** in the [demo](https://vajbratya.github.io/rubric/). If an editor you know can do better than we made it do, please open an issue.

## Start

The whole editor on your computer, with live editing and a model of yours:

```sh
AI_URL=http://localhost:11434/v1 AI_MODEL=qwen3.5 npx github:Vajbratya/rubric
```

In your app:

```sh
npm install github:Vajbratya/rubric
```

```js
import { loadEngine, Editor } from 'rubric-editor'
import { openai, agent, completion } from 'rubric-editor/ai'
import 'rubric-editor/style.css'

const model = openai({ url: '/api/ai', model: 'any-model' })
const editor = new Editor({
  element: document.querySelector('#page'),
  engine: await loadEngine(),
  content: '# Hello\n\nMarkdown, HTML or Tiptap JSON',
  extensions: [completion({ model })],        // grey words after the caret, Tab takes them
})

await agent(model, editor, 'Fix every typo, and leave a comment where a fact looks wrong')
```

There are wrappers for [React](docs/README.md#react), [Vue, Svelte and plain HTML](docs/README.md#vue-svelte-or-no-framework), a [server](docs/README.md#editing-together) for live documents, and an [editor without a page](docs/README.md#on-a-server) for agents in Node.

## One log behind everything

Undo, versions, branches, review, authors, comments and live editing are seven views of the same list of edits. So all of them work offline, and all of them merge.

- **Versions**: drag back through every letter ever typed. It costs what the edits touched, whatever the length
- **Branches**: a copy that grows on its own and merges without conflicts
- **Review**: what came and went since any version, kept or taken back piece by piece
- **Together**: a change is a few bytes. Any channel works, in any order
- **In and out**: Tiptap JSON, HTML, Markdown and Word files

Tables with merged cells, lists in cells, toggles, formulas, mentions, emoji, colours, columns you can drag, and block handles are in the box.

## How sure is it?

`npm test` runs the suites in Chromium, Firefox and WebKit. The engine is tested with thousands of random sessions of several people who edit offline and merge in any order, with every state compared, and with damaged and hostile input. Before this went public, two AI reviewers spent an hour trying to break it. What they broke is fixed and [has a test](test).

Two things to know. Blood is younger than 1.0, and its authors do not recommend it for production yet. And the keyboards of iOS and Android are tested through the events they send, so a report from a real phone helps a lot. The rest is under [What to know](docs/README.md#what-to-know-before-you-use-it).

## Contact

[@nparadise0001](https://x.com/nparadise0001) · [laudobook.com](https://laudobook.com) · [Issues](https://github.com/Vajbratya/rubric/issues) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)
