import type { DefineComponent } from 'vue';
import type { Editor, Extension, TiptapNode } from './blooddocs.js';

/** `<BloodDocs :content="md" @change="save" />`. Emits `ready` and `change` with the editor, `ops` with bytes. */
export const BloodDocs: DefineComponent<{
  content?: string | TiptapNode;
  placeholder?: string;
  extensions?: Extension[];
  editable?: boolean;
  wasm?: string | URL;
  onReady?: (editor: Editor) => void;
  onChange?: (editor: Editor) => void;
  onOps?: (bytes: Uint8Array) => void;
}>;
