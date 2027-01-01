import type { FileOptions } from './docx.js';
import type { TiptapNode } from './paragore.js';

export function toOdt(json: TiptapNode, options?: FileOptions): Promise<Uint8Array>;
export function toEpub(
  json: TiptapNode,
  options?: FileOptions & { title?: string; author?: string; language?: string; now?: Date },
): Promise<Uint8Array>;
export function titleOf(json: TiptapNode): string;
