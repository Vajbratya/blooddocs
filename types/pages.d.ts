import type { PageSetup } from './docx.js';
import type { Editor, Extension } from './blooddocs.js';

export interface Pager extends Extension {
  /** Whether the page view is on. */
  readonly on: boolean;
  /** How many pages there are. */
  readonly count: number;
  readonly now: PageSetup;
  /** Changes the page setup for everyone who has the document. */
  set(setup: PageSetup): void;
}
export function pages(): Pager;
/** Builds every page in a document of its own, ready to print. */
export function press(editor: Editor, target?: Document): Promise<{ pages: number; element: HTMLElement }>;
/** Opens the print dialog, where the document can be saved as PDF. */
export function print(editor: Editor): Promise<number>;
