import type { Desk, Editor } from './rubric.js';

export function sync(editor: Editor | Desk, url: string, me?: { name?: string; color?: string }): () => void;
