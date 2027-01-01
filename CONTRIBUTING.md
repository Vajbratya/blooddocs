# Contributing

Issues and pull requests are welcome.

## Setup

```sh
git clone https://github.com/Vajbratya/blooddocs
cd blooddocs
npm install
npx playwright install
npm start        # http://localhost:8787
npm test         # Chromium
```

Run selected suites in selected browsers with `node test/run.mjs firefox,webkit type,ime`.

The JavaScript has no build step. The engine requires [Blood](https://blood-lang.org) 0.0.29: `./build.sh` compiles it and `npm run test:engine` runs its unit tests. The game in `game/` is built and tested the same way.

## Project structure

| Path                          | Contents                                                |
| ----------------------------- | ------------------------------------------------------- |
| `core/`                       | The engine, in Blood                                    |
| `web/blooddocs.js`            | `Doc`, `Editor` and `Desk`                              |
| `web/ai.js`, `web/recipes.js` | Model adapters, agents and recipes                      |
| `game/`, `web/war.js`         | War and Peace, the war part                             |
| `web/app.js`                  | The demo application                                    |
| `server.js`                   | The collaboration server                                |
| `types/`                      | TypeScript definitions                                  |
| `test/`                       | Test suites                                             |
| `bench/`                      | Benchmarks against other editors                        |
| `docs/source.md`              | Documentation source. Run `npm run docs` after a change |

## Pull requests

- Keep each pull request to one change.
- Add a test. A bug fix needs a test that fails without it.
- Run `npx prettier --write .` and `npm test` before you push.
