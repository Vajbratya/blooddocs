/** The document the page opens with. Every copy builds it with the same author and time, so two
 *  people who open the page start from the same characters. */
export const GUIDE_AUTHOR = 2;
export const GUIDE_TIME = Date.UTC(2026, 11, 31, 12);
export const guide = `# Rubric

Scribes used to write titles and instructions in red ink, and that red writing was called a rubric. This page is a text editor that keeps the habit: your words are black, and whatever gives them structure is red. Click anywhere and write.

[GitHub](https://github.com/Vajbratya/rubric) · [@nparadise0001](https://x.com/nparadise0001) · [laudobook.com](https://laudobook.com)

- [ ] Type \`##\` or \`-\` or \`[]\` and a space at the start of a line, or press \`/\` for every block
- [ ] Select a sentence and choose **Ask AI**, then review what it changed word by word
- [ ] Press \`Alt Enter\` at the end of a line, and \`Tab\` to take the words it suggests
- [ ] Open **Versions** and pull the red bar back to the first letter you typed
- [ ] Open **Branch**, change both sides, then merge them
- [ ] Choose **War and Peace** under Open, type in the middle of it, then search for *natasha*

## Made for writing with models

A model here is a writer like any other. It works under its own name, on its own copy, and its words come in through the same merge that yours do. So models can write in four places while you type in a fifth, and nothing waits for anything else.

It can work on a document of any length, because it does not get the text at once. It searches, reads and edits through tools that run on the engine. Everything it did can be reviewed, taken back, or replayed letter by letter.

> [!NOTE]
> The **Docs** at the top have the whole library, and examples you can run: a team of writers on one page, three versions side by side, a live translation, a colleague who answers when you write @ai. Any model works: OpenAI, Gemini, Claude, or an open one on your own computer.

## How fast it is

The engine is written in Blood, a language that came out on December 22, and it runs here as WebAssembly. It holds the whole document, and the browser draws only the blocks near your screen. This is what your keystrokes cost, from the key to the finished layout:

<!--embed {"kind":"speed"}-->

This is the same document and the same five jobs in Rubric and in Tiptap 3.35.4:

<!--embed {"kind":"race"}-->

The docs have the same test with Lexical, Quill and Slate.

## One log behind everything

Every edit is an entry in a log, and a character keeps its identity after it is deleted. Six features read that one log:

| Feature | What it reads |
| --- | --- |
| Undo | Your own entries, even when other people wrote in between |
| Versions | The log up to any point, letter by letter |
| Branch | A copy of the log that grows on its own and merges back |
| Review | What was visible then, against what is visible now |
| Authors | Who wrote each character, a person or a model |
| Comments | The first and last letter they are on, wherever those move |

Merging has no conflicts to resolve. 40,000 random sessions with three people editing at once, offline and in any order, all ended with three identical documents.

<details><summary>What else is in here</summary>

Tables with merged cells, lists inside cells and columns you can drag. Toggles, like this one. Formulas such as $e^{i\\pi} + 1 = 0$, mentions with \`@\` and emoji with \`:\`. Colours, sizes and alignment. Word files in and out, and Markdown, HTML and Tiptap JSON.

</details>

## Use it in your app

\`\`\`js
import { loadEngine, Editor } from 'rubric-editor'
import { agent, completion } from 'rubric-editor/ai'

const editor = new Editor({
  element: document.querySelector('#page'),
  engine: await loadEngine(),
  content: savedTiptapJSON,
  extensions: [completion({ model })],
})

await agent(model, editor, 'Fix every typo and leave a comment where a fact looks wrong')

// Live collaboration is sending bytes. Any channel works.
editor.on('ops', (bytes) => socket.send(bytes))
socket.binaryType = 'arraybuffer'
socket.onmessage = (e) => editor.receive(new Uint8Array(e.data))
\`\`\`

`;
