import type { Desk, Editor, Extension, Pin } from './blooddocs.js';

export interface Tool {
  name: string;
  description: string;
  inputSchema?: object;
  execute(input: any): any;
}
export interface Model {
  /** The name its words are signed with. */
  label?: string;
  (
    prompt: any,
    options?: { signal?: AbortSignal; onText?(x: { text: string }): void; tools?: Tool[] },
  ): Promise<{ text: string }>;
  json?(prompt: string, options?: { signal?: AbortSignal }): Promise<any>;
}
export interface AskOptions {
  author?: number;
  signal?: AbortSignal;
  caret?(pin: Pin): void;
  as?: string;
}
export function edit(model: Model, editor: Editor | Desk, ask: string, options?: AskOptions): Promise<number>;
export function write(
  model: Model,
  editor: Editor | Desk,
  ask: string,
  options?: AskOptions & { at?: number },
): Promise<void>;
export function agent(
  model: Model,
  editor: Editor | Desk,
  ask: string,
  options?: AskOptions & { only?: string[] | null },
): Promise<{ text: string; edits: number }>;
export function completion(options: {
  model: Model | (() => Model | null);
  auto?: boolean;
  delay?: number;
  words?: number;
}): Extension;
/** Any service that speaks the Chat Completions format. `url` is a base address or your own endpoint. */
export function openai(options: {
  url: string;
  model?: string;
  label?: string;
  headers?: Record<string, string>;
  body?: object;
}): Model;
/** Any service that speaks the Messages format. */
export function anthropic(options: {
  url: string;
  model?: string;
  label?: string;
  max?: number;
  headers?: Record<string, string>;
  body?: object;
}): Model;
/** A model of the Vercel AI SDK. `ai` is `import * as ai from 'ai'`. */
export function sdk(options: { ai: any; model: any; label?: string; [more: string]: any }): Model;
/** Any function from text to text. Tools reach it in words. */
export function plain(
  ask: (
    prompt: string,
    options: { signal?: AbortSignal },
  ) => string | Promise<string> | AsyncIterable<string> | Promise<AsyncIterable<string>>,
  options?: { label?: string },
): Model;
