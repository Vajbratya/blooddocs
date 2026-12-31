import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ServeOptions {
  port?: number;
  /** The address to listen on. This computer only, unless you say '0.0.0.0'. */
  host?: string;
  /** Where documents are kept, one file each. */
  dir?: string;
  /** Who may open a document. Without it, only pages on this computer. */
  allow?(request: IncomingMessage, name: string): boolean | 'read' | Promise<boolean | 'read'>;
  /** Answers plain requests. */
  page?(request: IncomingMessage, response: ServerResponse): unknown;
}
export function serve(
  options?: ServeOptions,
): Promise<{ port: number; remove(name: string): Promise<void>; close(): Promise<void> }>;
