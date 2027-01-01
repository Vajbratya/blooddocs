import type { Editor, Extension, Place } from './blooddocs.js';

export interface Comment {
  id: string;
  from: Place;
  to: Place;
  done: boolean;
  messages: { by: unknown; at: number; text: string }[];
}
export class Comments implements Extension {
  constructor(options?: { me?: unknown });
  setup(editor: Editor): void;
  add(text: string): string | null;
  reply(id: string, text: string): void;
  resolve(id: string, done?: boolean): void;
  remove(id: string): void;
  list(): Comment[];
  quote(comment: Comment): string;
  at(id: number, off: number): Comment[];
  show(id: string | null): void;
}
export function comments(options?: { me?: unknown }): Comments;
export function columns(): Extension;
export function math(load: () => Promise<any> | any): Extension;
