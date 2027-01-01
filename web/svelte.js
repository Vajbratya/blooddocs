/** Blood Docs for Svelte 3 to 5, as an action: `<div use:blooddocs={{ content, onReady, onChange }}></div>` */
import { loadEngine, Editor } from './blooddocs.js';

export function blooddocs(node, options = {}) {
  let ed = null;
  let gone = false;
  let o = options;
  loadEngine(options.wasm).then((m) => {
    if (gone) return;
    ed = new Editor({ ...options, element: node, engine: m });
    ed.on('change', () => o.onChange?.(ed));
    ed.on('ops', (b) => o.onOps?.(b, ed));
    o.onReady?.(ed);
  });
  return {
    update(next) {
      o = next;
    },
    destroy() {
      gone = true;
      ed?.destroy();
    },
  };
}
