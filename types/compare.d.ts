import type { Desk, Editor, TiptapNode } from './blooddocs.js';

/** Offers what `content` has different as suggestions. Returns how many blocks differ. */
export function compare(
  editor: Editor | Desk,
  content: string | TiptapNode,
  options?: { name?: string; suggest?: boolean },
): number;
/** Opens JSON whose `insertion` and `deletion` marks become suggestions, such as a Word file with tracked changes. */
export function load(editor: Editor | Desk, json: TiptapNode): void;
