# Changelog

## 0.6.0

### Changed

- The editor has a new name, Paragore. The package is `paragore`, the files are `paragore.js` and `paragore.css`, the class is `.paragore` and the element is `<paragore-editor>`. Saved pages move to the new name by themselves.

### Added

- Five more weapons in the game. What you hold is a word on the page, and typing another one changes it.
- Hussars, grenadiers and Napoleon. Cannon balls and grenades open walls, and the map, which is text, changes with them.
- Any text can be the screen of the game: **Play your own text**, or **Play this page** in the Open menu. A link holds the text and opens the same battle.
- Bread and powder, drums, and a result to post.
- An example contract with tracked changes and comments, at `#p-contract` and in the Open menu.
- Comparisons treat amounts such as `$4,000` as one word, and join changes that only a space separates.
- The cover of the guide is a battle in miniature: two armies fight over the first line of the novel, its letters fly when a shell lands, and who falls feeds the blood that runs down the page. A click calls a shell.

## 0.5.0

### Added

- `editor.paint` gives each letter of a range its own color, as one edit. 18,000 letters take 1.6 ms, so it works on every frame. `doc.painted` and `doc.paintData` read it back.
- War and Peace, the war part: a first-person shooter whose screen is the text of the novel. Undo takes the game back in time, and its numbers and its map can be edited while you play.

### Changed

- The engine is built with Blood 0.0.29 and is 260 KB, 7 KB more for painting.
- Diagrams use the colors and the font of the page, in both themes.
- Reading a Word file outside a browser says that it needs one.

## 0.4.1

### Added

- New look for the app, the guide and the documentation: a cover, chapters, a table of contents that follows the reader, and code on dark panels with a Copy button.
- Classes `rb-top`, `rb-lead` and `rb-lead-end` for the title of a document and the paragraphs under it.
- Code spans with more than one backtick, in and out of Markdown.

### Fixed

- The caret stays where it is when a block is redrawn without an edit, such as while the authors are shown.
- Heights are measured again after a font arrives or the width changes, so jumps to a heading land on it.
- Embeds of later extensions are drawn when page view is on the list before them.
- Extensions with embeds or objects that are added after the start redraw the blocks that need them.

## 0.4.0

### Added

- Suggesting mode: tracked changes for people and models, with accept, reject and undo.
- Document comparison: `compare` offers the difference with another version as suggestions.
- Page view with paper sizes, margins, headers, footers and page numbers. Print and PDF use the same pages.
- Footnotes, variables, locked content, charts, Mermaid diagrams, whiteboards, media players, reading aids and page breaks.
- OpenDocument and EPUB export. Tracked changes, footnotes, fonts, list formats and page setup in Word files.
- Fonts, and numbered lists that count in letters, roman numerals, words and symbols.
- HTTP API and signed webhooks in the server.
- Undo continues after the page was closed.

### Fixed

- Undo and redo work when nothing is focused.
- Menus answer keys that arrive before the next frame.

## 0.3.0

First public release.
