import type { Comment } from './extras.js';

export type BlockType =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bullet'
  | 'number'
  | 'todo'
  | 'quote'
  | 'code'
  | 'rule'
  | 'row'
  | 'image'
  | 'callout'
  | 'embed'
  | 'toggle';
export type MarkType =
  'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'link' | 'highlight' | 'script' | 'color' | 'size' | 'font';
export interface TiptapNode {
  type: string;
  attrs?: Record<string, any>;
  content?: TiptapNode[];
  marks?: { type: string; attrs?: Record<string, any> }[];
  text?: string;
}
export type Engine = WebAssembly.Module;

export const TYPES: BlockType[];
export const MARKS: MarkType[];
export const INKS: string[];
export const SIZES: string[];
/** Fonts for a stretch of text, as [name, CSS]. */
export const FONTS: [name: string, css: string][];
/** How numbered lists count: `a`, `A`, `i`, `I`, `01`, `word` and `symbol`. */
export const COUNTS: Record<string, (n: number) => string>;
/** Loads and compiles `blooddocs.wasm`. One engine serves any number of editors. */
export function loadEngine(url?: string | URL): Promise<Engine>;

export interface State {
  anchor: number;
  anchorOffset: number;
  focus: number;
  focusOffset: number;
  from: number;
  fromOffset: number;
  to: number;
  toOffset: number;
  /** The version on screen, and how many there are. */
  version: number;
  versions: number;
  undos: number;
  redos: number;
  blocks: number;
  chars: number;
  words: number;
  /** Index into `TYPES` of the block with the caret. */
  type: number;
  /** Whether anyone suggested something in this document. */
  suggested: boolean;
  empty: boolean;
}
export interface BlockInfo {
  type: number;
  indent: number;
  flag: number;
  data: number;
  length: number;
  live: boolean;
  align: number;
  folded: boolean;
  locked: boolean;
}
export interface Place {
  id: number;
  offset: number;
  shown: boolean;
}
export type Pin = [author: number, time: number, author: number, time: number];

export interface PaintOptions {
  /** The letter of the block to start from. */
  offset?: number;
  /** A few bytes to keep with the picture. Undo brings back the ones of the picture before. */
  data?: Uint8Array;
}

/** A document without a page. Works in browsers, workers and Node. */
export class Doc {
  constructor(engine: Engine, author?: number);
  readonly author: number;
  state(): State;
  info(id: number): BlockInfo | null;
  describe(id: number): {
    type: number;
    indent: number;
    flag: number;
    data: number;
    align: number;
    text: string;
    spans: Uint32Array;
  };
  /** The visible words of a block, and the same in pieces with their marks. */
  text(id: number): string;
  rich(id: number): { s: string; marks: Record<string, number> }[];
  /** The block at a row, and the row of a block. */
  at(row: number): number;
  row(id: number): number;
  next(id: number): number | null;
  prev(id: number): number | null;
  /** The next (1) or previous (-1) block that is not inside a closed toggle. */
  seen(id: number, dir: 1 | -1): number | null;
  select(anchor: number, anchorOffset: number, focus?: number, focusOffset?: number): void;
  selectAll(): void;
  insert(text: string, typing?: 0 | 1): void;
  enter(): void;
  remove(back?: boolean): void;
  markdown(md: string): void;
  after(id: number): number;
  /** Moves the selected blocks before block `id`, or to the end. */
  moveTo(id: number | null): void;
  removeBlocks(): void;
  mark(name: MarkType, value?: number): void;
  markAt(name: MarkType): number;
  clearMarks(): void;
  /** 0 type, 1 indent, 2 flag, 3 data, 4 alignment, 6 lock. */
  setAttr(key: 0 | 1 | 2 | 3 | 4 | 6, value: number, mode?: number): void;
  intern(s: string): number;
  string(id: number): string;
  /** Everything `f` does becomes one undo step. */
  group(f: () => void): void;
  undo(): boolean;
  redo(): boolean;
  /** Gives each letter from a block on a color, as one edit. `cells` are pairs: a number of letters, and
   *  0 for none or 1 + a place in `palette` (`0xrrggbb`). Returns how many letters there were. */
  paint(id: number, palette: ArrayLike<number>, cells: ArrayLike<number>, options?: PaintOptions): number;
  /** The colors of a block's letters: pairs of a number of letters and `0x1rrggbb`, or 0 for none. */
  painted(id: number): Uint32Array | null;
  /** The bytes that were kept with the picture a block begins with. */
  paintData(id: number): Uint8Array;
  /** Every match as block, offset, block, offset and so on. */
  find(text: string, exact?: boolean): Uint32Array;
  /** The headings as block, level. The changed blocks. Letters by author. */
  list(name: 'outline' | 'changes' | 'authors'): number[];
  replaceAll(find: string, by: string, exact?: boolean): number;
  export(format?: 'text' | 'html' | 'markdown', selection?: boolean): string;
  /** Small values that sync, merge and travel in time with the text. */
  put(key: string, value: unknown): void;
  map(prefix?: string): Map<string, any>;
  /** Edits from version `from` on. `mine` keeps only this copy's own. */
  since(from?: number, mine?: boolean): Uint8Array;
  have(): number[];
  missing(have: number[]): Uint8Array;
  /** 0 applied, 1 malformed, 2 needs edits that have not arrived. */
  apply(bytes: Uint8Array): 0 | 1 | 2;
  merge(other: Doc): 0 | 1 | 2;
  fork(author?: number): Doc;
  goto(version: number | null): void;
  restore(version: number): void;
  compare(version: number | null): void;
  review(keep: boolean): void;
  /** Suggests from here on. What this copy does waits for a review, for everyone who has the document. */
  suggest(on?: boolean): void;
  readonly suggesting?: boolean;
  /** Accepts or rejects every suggestion. */
  settle(keep: boolean): void;
  /** The suggestion or change at a place. */
  changeAt(
    id: number,
    offset: number,
  ): { id: number; from: number; to: number; who: number; added: string; removed: string; restyled: string } | null;
  /** Makes the steps of an earlier author undoable here. */
  adopt(author: number): void;
  /** Lets this copy change locked blocks. */
  unlocked(on?: boolean): void;
  log(from?: number): { kind: number; author: number; time: number; size: number }[];
  pin(): Pin;
  findPin(author: number, time: number): Place | null;
}

export interface At {
  id: number;
  off: number;
  type: number;
  base: number;
}
export interface Extension {
  keys?: Record<string, (editor: Editor) => unknown>;
  rules?: { match: RegExp; start?: boolean | 'any'; run(editor: Editor, match: RegExpMatchArray, at: At): unknown }[];
  commands?: Record<string, (editor: Editor, ...args: any[]) => unknown>;
  /** Blocks of your own. Return the element, and call `update` to change the block's data. */
  embeds?: Record<string, (data: any, update: (next: object) => void, editor: Editor) => Node>;
  /** Objects inside a line. Draw into `element`. */
  atoms?: Record<string, (element: HTMLElement, value: string, editor: Editor) => void>;
  onChange?(editor: Editor): void;
  onSelect?(editor: Editor): void;
  setup?(editor: Editor): void;
}
export interface EditorOptions {
  /** Becomes the scroller, so give it a height. */
  element: HTMLElement;
  engine: Engine;
  /** Markdown, HTML, or Tiptap JSON. */
  content?: string | TiptapNode;
  doc?: Doc;
  author?: number;
  editable?: boolean;
  placeholder?: string;
  extensions?: Extension[];
}
export interface Events {
  change: Editor;
  select: Editor;
  draw: Editor;
  focus: Editor;
  blur: Editor;
  /** The version now on screen, or null for the latest. */
  past: number | null;
  /** Nothing comes after this one. */
  destroy: Editor;
  /** What a model call could not do. */
  failed: unknown;
  ops: Uint8Array;
  save: Uint8Array[];
  timed: number;
  recovered: unknown;
  comment: Comment;
  atom: { id: number; off: number; el: HTMLElement };
  online: boolean;
}
export class Editor {
  constructor(options: EditorOptions);
  readonly doc: Doc;
  readonly state: State;
  readonly root: HTMLElement;
  readonly scroller: HTMLElement;
  /** The version on screen when it is an old one. */
  readonly past: number | null | undefined;
  use(extension: Extension): this;
  on<K extends keyof Events>(name: K, f: (x: Events[K]) => void): () => void;
  exec(command: string, ...args: any[]): unknown;
  run(f: (doc: Doc) => void, options?: { reveal?: boolean; focus?: boolean }): void;
  /** `Doc.paint`, drawn at once. Quick enough for every frame. */
  paint(id: number, palette: ArrayLike<number>, cells: ArrayLike<number>, options?: PaintOptions): number;
  setContent(content: string | TiptapNode): void;
  /** With `changes`, suggestions come as `insertion` and `deletion` marks. */
  getJSON(options?: { changes?: boolean }): TiptapNode;
  getHTML(): string;
  getMarkdown(): string;
  getText(): string;
  receive(bytes: Uint8Array): 0 | 1 | 2;
  merge(bytes: Uint8Array): 0 | 1 | 2;
  /** Tells `save` listeners now what they would hear in a moment. */
  save(): void;
  goto(version: number | null): void;
  restore(version: number): void;
  search(text: string, exact?: boolean): number;
  hit(step: 1 | -1): number;
  /** Shows someone else's caret. `null` takes it away. */
  peer(key: string, peer: { pin: Pin; name?: string; color?: string } | null): void;
  focus(where?: 'end'): void;
  destroy(): void;
}

/** An editor without a page, for servers and workers. */
export class Desk {
  constructor(options: { engine?: Engine; doc?: Doc; content?: string | TiptapNode; author?: number });
  readonly doc: Doc;
  readonly state: State;
  on(name: 'change' | 'select' | 'ops' | 'online' | 'failed', f: (x: any) => void): () => void;
  run(f: (doc: Doc) => void): void;
  setContent(content: string | TiptapNode): void;
  /** With `changes`, suggestions come as `insertion` and `deletion` marks. */
  getJSON(options?: { changes?: boolean }): TiptapNode;
  getHTML(): string;
  getMarkdown(): string;
  getText(): string;
  receive(bytes: Uint8Array): 0 | 1 | 2;
  merge(bytes: Uint8Array): 0 | 1 | 2;
  peer(key: string, peer: { pin: Pin; name?: string; color?: string } | null): void;
  destroy(): void;
}
