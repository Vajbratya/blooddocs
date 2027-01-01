import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TiptapNode } from './blooddocs.js';

export interface ServeOptions {
  port?: number;
  /** The address to listen on. This computer only, unless you say '0.0.0.0'. */
  host?: string;
  /** Where documents are kept, one file each. */
  dir?: string;
  /** Who may open a document. Without it, only pages on this computer. */
  allow?(request: IncomingMessage, name: string): boolean | 'read' | Promise<boolean | 'read'>;
  /** Serves documents over HTTP at /api/documents. */
  api?: boolean;
  /** Is told about every document that was saved. `secret` signs the body as `x-blooddocs-signature`. */
  webhook?: { url: string; secret?: string } | null;
  saved?(what: Saved): unknown;
  /** Answers plain requests. */
  page?(request: IncomingMessage, response: ServerResponse): unknown;
}
export interface Saved {
  event: 'document.saved';
  name: string;
  versions: number;
  words: number;
  at: string;
}
export type Format = 'json' | 'html' | 'md' | 'text' | 'docx' | 'odt' | 'epub';
export interface Server {
  port: number;
  list(): Promise<string[]>;
  /** Null when there is no such document. */
  read(name: string, format?: 'json'): Promise<TiptapNode | null>;
  read(name: string, format: 'html' | 'md' | 'text'): Promise<string | null>;
  read(name: string, format: 'docx' | 'odt' | 'epub'): Promise<Uint8Array | null>;
  /** Makes a document what `content` says, with as few edits as that takes. Returns how many blocks differ. */
  write(name: string, content: string | TiptapNode, options?: { as?: string; suggest?: boolean }): Promise<number>;
  append(name: string, markdown: string): Promise<void>;
  remove(name: string): Promise<void>;
  close(): Promise<void>;
}
export function serve(options?: ServeOptions): Promise<Server>;
