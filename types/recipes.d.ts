import type { AskOptions, Model } from './ai.js';
import type { Desk, Editor, Extension } from './blooddocs.js';

export function team(
  model: Model | Model[],
  editor: Editor | Desk,
  brief: string,
  options?: { writers?: number; signal?: AbortSignal },
): Promise<void>;
export function branches(
  model: Model | Model[],
  editor: Editor | Desk,
  ask: string,
  styles?: string[],
  options?: { signal?: AbortSignal },
): Promise<(Desk & { style: string })[]>;
export function critic(
  model: Model,
  editor: Editor | Desk,
  who?: string,
  options?: AskOptions,
): Promise<{ text: string; edits: number }>;
export function mirror(
  model: Model,
  from: Editor | Desk,
  to: Editor | Desk,
  language: string,
  options?: { wait?: number; signal?: AbortSignal; onWork?(on: boolean): void },
): () => void;
export function living(model: () => Model | null): Extension;
export function teammate(
  model: Model,
  editor: Editor | Desk,
  options?: { name?: string; signal?: AbortSignal; onWork?(ask: string | null): void },
): () => void;
export function credits(editor: Editor | Desk): { who: string; characters: number }[];
