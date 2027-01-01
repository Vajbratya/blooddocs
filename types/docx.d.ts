import type { TiptapNode } from './blooddocs.js';

export interface PageSetup {
  on?: boolean;
  size?: 'A3' | 'A4' | 'A5' | 'Letter' | 'Legal';
  /** Landscape. */
  wide?: boolean;
  /** Millimetres: top, right, bottom, left. */
  margins?: [number, number, number, number];
  /** `{page}`, `{pages}`, `{title}` and `{date}` are filled in. */
  header?: string;
  footer?: string;
}
export type Picture = { bytes: Uint8Array; type: string; width: number; height: number };
export interface FileOptions {
  picture?(src: string): Promise<Picture | null>;
  page?: PageSetup;
  /** The values of variables. */
  vars?: Record<string, unknown>;
}
export const PAPER: Record<string, [width: number, height: number]>;
export function setup(page?: PageSetup): Required<Omit<PageSetup, 'on'>> & PageSetup;
export function toDocx(json: TiptapNode, options?: FileOptions & { now?: Date }): Promise<Uint8Array>;
export function fromDocx(bytes: Uint8Array): Promise<TiptapNode>;
