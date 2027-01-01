/** The document the page opens with. Every copy builds it with the same author and time, so two
 *  people who open the page start from the same characters. */
export const GUIDE_AUTHOR = 2;
export const GUIDE_TIME = Date.UTC(2026, 11, 31, 12);
export const guide = `# Blood Docs

War and Peace doesn't fit in Google Docs. Here it fits, and you can play it. A Google Docs-style editor, written in [Blood](https://blood-lang.org), with a 260 KB engine.

[Play War and Peace](#play)<br>[GitHub](https://github.com/Vajbratya/blooddocs) · [@nparadise0001](https://x.com/nparadise0001) · [laudobook.com](https://laudobook.com)

## Try it

This page is the editor. Several people and several models can write in it at the same time. Click anywhere and write.

- [ ] Type \`/\` for every block, or \`##\`, \`-\` and \`[]\` for shortcuts
- [ ] Select a sentence and choose **Ask AI**
- [ ] Press \`Alt Enter\` for a suggestion and \`Tab\` to accept it
- [ ] Open **Versions** and drag through every edit
- [ ] Open **Branch**, change both sides and merge
- [ ] Open **War and Peace** and type in the middle of 562,490 words
- [ ] [Play the war part](#play), hold \`Ctrl Z\` when you fall, and type Cannon over Pistol
- [ ] Choose **Play this page** in the Open menu, and this text is the battlefield

## AI

Models edit through tools that run in the engine, under their own author id. They read only what they need, so document length is not limited by the context window. OpenAI, Gemini, Claude and local models are supported.

> [!NOTE]
> The **Docs** include recipes that run on this page: a team of writers, alternative drafts, a reviewer, a live translation and an agent that responds to @ai.

## Performance

Latency of your own keystrokes, from the key press to the finished layout:

<!--embed {"kind":"speed"}-->

The same document and the same operations in Blood Docs and Tiptap 3.35.4:

<!--embed {"kind":"race"}-->

## Compared with Tiptap

| | Blood Docs | Tiptap |
| --- | --- | --- |
| Make 562,490 words bold | 9.5 ms | 8.6 s |
| Undo it | 5.4 ms | 10.5 s |
| Tracked changes | Included | $2,988 a year |
| Compare two documents | Included | From $35,628 a year |
| AI agents that edit the page | Included | Paid add-on |
| Several models writing at once | Included | Not listed |
| Branch a document and merge it | Included | Not listed |
| The author of every character | Included | Not listed |

Everything in the first column is in one package, under the MIT license. Prices are from the [Tiptap pricing page](https://tiptap.dev/pricing) on January 1, 2027, billed annually. Its features are as its documentation lists them. Tiptap has a hosted cloud, a larger ecosystem and years of production use. Documents move in both directions as Tiptap JSON.

## For companies

[Open a contract that came back with changes](#p-contract)

- **Redlines.** Compare two versions, or a Word file with the page. The differences are tracked changes, and a download to Word keeps them.
- **Audit trail.** Every edit is in one log with its author and time. Look at the document as it was after any of them.
- **AI under review.** A model can suggest instead of write. Its changes carry its name and wait for a person.
- **Templates.** Lock the clauses and leave the variables open.
- **Access.** One function on your server decides who reads and who writes each document.
- **Your servers.** Documents are files in a folder that you choose, without an account or a cloud.
- **Integration.** An HTTP API returns Word, EPUB, HTML, Markdown or JSON, and accepts Markdown or JSON. A signed webhook reports each save.

## Architecture

The engine is written in Blood and compiled to WebAssembly. Every edit is an entry in an append-only log. Characters keep their identity after they are deleted, and all features read from the same log.

| Feature | Description |
| --- | --- |
| Undo | Per author, also when others wrote in between |
| Versions | Any point in the log |
| Branches | A copy of the log that merges back without conflicts |
| Review | Accept or reject what changed since any version |
| Attribution | The author of each character, a person or a model |
| Comments | Anchored to characters, not to positions |

<details><summary>Supported content</summary>

Tables with merged cells and resizable columns, lists inside cells, toggles, callouts, code, formulas such as $e^{i\\pi} + 1 = 0$, mentions, emoji, images, colors, sizes and alignment. Import and export of Word, Markdown, HTML and Tiptap JSON.

</details>

## Quick start

\`\`\`js
import { loadEngine, Editor } from 'blooddocs'
import { agent, completion } from 'blooddocs/ai'

const editor = new Editor({
  element: document.querySelector('#editor'),
  engine: await loadEngine(),
  content: '# Hello world',
  extensions: [completion({ model })],
})

await agent(model, editor, 'Fix every typo and comment on claims that need a source')
\`\`\`

`;
