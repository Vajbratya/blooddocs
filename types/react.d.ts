import type { Editor, EditorOptions } from './blooddocs.js';

export function useBloodDocs(
  options?: Partial<EditorOptions> & {
    wasm?: string | URL;
    onChange?(e: Editor): void;
    onOps?(b: Uint8Array, e: Editor): void;
  },
  deps?: unknown[],
): [ref: { current: any }, editor: Editor | null];
export function useBloodDocsState<T>(editor: Editor | null, read: (e: Editor) => T): T | undefined;
export const BloodDocs: any;
