import type { TiptapNode } from './rubric.js';

export function toDocx(
  json: TiptapNode,
  options?: {
    picture?(src: string): Promise<{ bytes: Uint8Array; type: string; width: number; height: number } | null>;
  },
): Promise<Uint8Array>;
export function fromDocx(bytes: Uint8Array): Promise<TiptapNode>;
