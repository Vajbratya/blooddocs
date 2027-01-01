import type { Editor, Extension } from './paragore.js';

/** `<paragore-editor>`. Fires `ready`, `change` and `ops`. */
export class ParagoreElement extends HTMLElement {
  editor: Editor | null;
  extensions?: Extension[];
  /** The document as Markdown. */
  value: string;
}
