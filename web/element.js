/** `<paragore-editor placeholder="Write">Markdown or nothing</paragore-editor>`, for pages without a
 *  framework. The editor is at `element.editor`, and `change`, `ops` and `ready` are events. */
import { loadEngine, Editor } from './paragore.js';

export class ParagoreElement extends HTMLElement {
  async connectedCallback() {
    if (this.editor || this.busy) return;
    this.busy = true;
    this.pending ??= this.textContent.replace(/^\n+|\s+$/g, '');
    this.textContent = '';
    if (getComputedStyle(this).display === 'inline') this.style.display = 'block';
    this.style.overflow = 'auto';
    this.style.position = 'relative';
    const m = await loadEngine(this.getAttribute('wasm') ?? undefined).finally(() => (this.busy = false));
    if (!this.isConnected) return;
    this.editor = new Editor({
      element: this,
      engine: m,
      content: this.pending,
      placeholder: this.getAttribute('placeholder') ?? '',
      editable: !this.hasAttribute('readonly'),
      extensions: this.extensions ?? [],
    });
    this.editor.on('change', () =>
      this.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: this.editor })),
    );
    this.editor.on('ops', (b) => this.dispatchEvent(new CustomEvent('ops', { detail: b })));
    this.dispatchEvent(new CustomEvent('ready', { bubbles: true, detail: this.editor }));
  }
  disconnectedCallback() {
    // Moving the element takes it off the page for a moment. Only a real removal ends the editor.
    queueMicrotask(() => {
      if (!this.isConnected) {
        if (!this.editor) return;
        this.pending = this.editor.getMarkdown();
        this.editor.destroy();
        this.editor = null;
      }
    });
  }
  get value() {
    return this.editor ? this.editor.getMarkdown() : (this.pending ?? this.textContent);
  }
  set value(v) {
    if (this.editor) this.editor.setContent(v);
    else this.pending = v;
  }
}
customElements.get('paragore-editor') ?? customElements.define('paragore-editor', ParagoreElement);
