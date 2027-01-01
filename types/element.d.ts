import type { Editor, Extension } from './blooddocs.js';

/** `<blood-docs>`. Fires `ready`, `change` and `ops`. */
export class BloodDocsElement extends HTMLElement {
  editor: Editor | null;
  extensions?: Extension[];
  /** The document as Markdown. */
  value: string;
}
