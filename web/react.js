/** Blood Docs for React 18 and 19. */
import {
  createElement,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  forwardRef,
} from 'react';
import { loadEngine, Editor } from './blooddocs.js';

/** Makes an editor when the element is on the page, and destroys it when it leaves.
 *  Returns [ref, editor]; `editor` is null until the engine has loaded. */
export function useBloodDocs(options = {}, deps = []) {
  const ref = useRef(null);
  const [editor, set] = useState(null);
  const last = useRef(options);
  last.current = options;
  useEffect(() => {
    let ed = null;
    let off = false;
    loadEngine(options.wasm).then((m) => {
      if (off || !ref.current) return;
      ed = new Editor({ ...options, element: ref.current, engine: m });
      ed.on('change', () => last.current.onChange?.(ed));
      ed.on('ops', (b) => last.current.onOps?.(b, ed));
      set(ed);
    });
    return () => {
      off = true;
      ed?.destroy();
      set(null);
    };
  }, deps);
  return [ref, editor];
}

/** Reads something from the editor, and draws again only when it changes. */
export function useBloodDocsState(editor, read) {
  const memo = useRef({ v: undefined, key: '' });
  const get = () => {
    if (!editor || editor.gone) return undefined;
    const v = read(editor);
    const key = JSON.stringify(v);
    if (key !== memo.current.key) memo.current = { v, key };
    return memo.current.v;
  };
  return useSyncExternalStore(
    (f) => {
      if (!editor) return () => {};
      const a = editor.on('change', f);
      const b = editor.on('select', f);
      return () => {
        a();
        b();
      };
    },
    get,
    () => undefined,
  );
}

export const BloodDocs = forwardRef(function BloodDocs(
  { content, placeholder, extensions, editable, onChange, onOps, wasm, className, style, children },
  out,
) {
  const [ref, editor] = useBloodDocs({ content, placeholder, extensions, editable, onChange, onOps, wasm });
  useImperativeHandle(out, () => editor, [editor]);
  return createElement(
    'div',
    { className, style: { display: 'flex', flexDirection: 'column', ...style } },
    typeof children === 'function' && editor ? children(editor) : null,
    createElement('div', { ref, style: { flex: 1, minHeight: 0, overflow: 'auto', position: 'relative' } }),
  );
});
