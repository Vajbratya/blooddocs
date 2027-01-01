import type { Editor, EditorOptions } from './blooddocs.js';

export function blooddocs(
  node: HTMLElement,
  options?: Partial<EditorOptions> & {
    wasm?: string | URL;
    onReady?(e: Editor): void;
    onChange?(e: Editor): void;
    onOps?(b: Uint8Array, e: Editor): void;
  },
): { update(next: any): void; destroy(): void };
