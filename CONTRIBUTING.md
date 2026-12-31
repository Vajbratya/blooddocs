# Working on Rubric

```sh
git clone https://github.com/Vajbratya/rubric && cd rubric
npm install
npx playwright install chromium
npm start                 # the editor at http://localhost:8787
npm test                  # every suite, in Chromium
node test/run.mjs firefox,webkit type,ime     # some suites, in other browsers
```

The JavaScript needs no build. The engine does: with [Blood](https://blood-lang.org) 0.0.28, `./build.sh` writes `web/rubric.wasm`, and `npm run test:engine` runs its tests.

## Where things are

| Folder                                | What is in it                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `core/`                               | The engine, in Blood. Start with `doc.blood` for the data and `ops.blood` for edits, undo and versions  |
| `web/rubric.js`                       | The library: the engine's wrapper (`Doc`), the editor (`Editor`), and an editor without a page (`Desk`) |
| `web/ai.js`, `web/recipes.js`         | Models as writers, and what that adds up to                                                             |
| `web/extras.js`, `docx.js`, `sync.js` | Comments, columns and formulas, Word files, the network                                                 |
| `web/app.js`                          | The demo app                                                                                            |
| `server.js`                           | The server for live documents                                                                           |
| `test/`                               | A bug that is fixed gets a test here                                                                    |
| `bench/`                              | The comparison with other editors                                                                       |
| `docs/source.md`                      | The docs. `npm run docs` fills in the code and the numbers                                              |

## Good places to start

- **Phones.** The keyboards of iOS and Android are tested through the events they send. Reports from a real phone are worth a lot.
- **A framework.** Solid, Angular and Lit have no wrapper yet. `web/svelte.js` is 25 lines.
- **A recipe.** Something surprising that a model can do with a document, in under 40 lines.
- **A language.** The app speaks English only.

Say in the pull request what someone will notice, and keep it to one thing.
