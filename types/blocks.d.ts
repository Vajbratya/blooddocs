import type { Editor, Extension } from './blooddocs.js';

export interface Note {
  id: number;
  off: number;
  value: string;
  n: number;
}
export interface Notes extends Extension {
  list(): Note[];
  add(text?: string): Note | undefined;
  set(note: Note, text: string): void;
}
/** Footnotes that number themselves. */
export function notes(options?: { edit?(note: Note, editor: Editor): void }): Notes;

export type Rule = 'text' | 'number' | 'date' | 'email' | 'choice' | `/${string}/`;
export interface Variables extends Extension {
  readonly values: Record<string, unknown>;
  list(): { name: string; type: string; options: string[] }[];
  add(name: string, rule?: { type?: Rule; options?: string[] }): void;
  valid(name: string, value: string): boolean;
  /** Sets a value everywhere it stands. False when it does not fit the rule. */
  set(name: string, value: string): boolean;
}
/** Values that stand in many places and change in all of them at once. */
export function variables(options?: object): Variables;
/** Locks everything except the variables, or unlocks it. */
export function lock(editor: Editor, on?: boolean): void;
export function atomsOf(doc: Editor['doc'], kind: string): { id: number; off: number; value: string }[];

export function ruby(): Extension;
export function pagebreak(): Extension;
/** YouTube, Vimeo, Twitch, Spotify, and audio and video files. */
export function media(): Extension;
export function player(url: string): { kind: 'frame' | 'video' | 'audio'; src: string; low?: boolean } | null;
export interface Chart {
  type?: 'bar' | 'line' | 'pie';
  labels: string[];
  series: { name: string; values: number[] }[];
}
export function charts(): Extension;
export function drawChart(chart: Chart): SVGSVGElement;
export function readData(text: string): Omit<Chart, 'type'>;
/** `load` returns Mermaid, or a promise of it. */
export function diagrams(load: () => Promise<any> | any): Extension;
/** A whiteboard with notes, shapes, arrows and free drawing. */
export function board(): Extension;
