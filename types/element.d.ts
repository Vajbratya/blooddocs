import type { Editor, Extension } from './rubric.js';

/** `<rubric-editor>`. Fires `ready`, `change` and `ops`. */
export class RubricElement extends HTMLElement {
  editor: Editor | null;
  extensions?: Extension[];
  /** The document as Markdown. */
  value: string;
}
