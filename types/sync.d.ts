import type { Desk, Editor } from './blooddocs.js';

export function sync(editor: Editor | Desk, url: string, me?: { name?: string; color?: string }): () => void;
