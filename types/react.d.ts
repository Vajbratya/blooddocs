import type { Editor, EditorOptions } from './rubric.js';

export function useRubric(
  options?: Partial<EditorOptions> & {
    wasm?: string | URL;
    onChange?(e: Editor): void;
    onOps?(b: Uint8Array, e: Editor): void;
  },
  deps?: unknown[],
): [ref: { current: any }, editor: Editor | null];
export function useRubricState<T>(editor: Editor | null, read: (e: Editor) => T): T | undefined;
export const Rubric: any;
