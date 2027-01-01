/**
 * The same document and the same five jobs, in Blood Docs and in Tiptap, one after the other, in the
 * reader's own browser. Every time includes the layout the browser has to do to show the result.
 */
import { Editor } from './blooddocs.js';

export const JOBS = [
  ['open', 'Open the document'],
  ['type', 'Type one letter in the middle'],
  ['bold', 'Make everything bold'],
  ['undo', 'Undo that'],
  ['save', 'Write it out as HTML'],
];
const frame = () => new Promise((r) => setTimeout(() => requestAnimationFrame(() => r()), 0));
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const time = async (f) => {
  await frame();
  const t = performance.now();
  const r = f();
  return [performance.now() - t, r];
};
const box = (host) => {
  const d = document.createElement('div');
  d.className = 'race-box';
  host.append(d);
  return d;
};

async function blooddocs(engine, json, host, tell) {
  const el = box(host);
  const out = {};
  let ed;
  try {
    [out.open] = await time(() => {
      ed = new Editor({ element: el, engine, content: json });
      return el.scrollHeight;
    });
    tell('open', out.open);
    const id = ed.doc.at(ed.state.blocks >> 1);
    const n = ed.doc.info(id).length >> 1;
    ed.doc.select(id, n);
    ed.st = null;
    ed.draw();
    ed.reveal(true);
    ed.draw();
    await frame();
    const ts = [];
    for (let i = 0; i < 60; i++) {
      const [t] = await time(() => {
        ed.run((d) => d.insert('x', 1), { focus: false });
        return el.scrollHeight;
      });
      ts.push(t);
    }
    tell('type', (out.type = median(ts)));
    [out.bold] = await time(() => {
      ed.run(
        (d) => {
          d.selectAll();
          d.mark('bold');
        },
        { focus: false },
      );
      return el.scrollHeight;
    });
    tell('bold', out.bold);
    [out.undo] = await time(() => {
      ed.run((d) => d.undo(), { focus: false });
      return el.scrollHeight;
    });
    tell('undo', out.undo);
    [out.save, out.html] = await time(() => ed.getHTML().length);
    tell('save', out.save);
  } finally {
    ed?.destroy();
    el.remove();
  }
  return out;
}

async function tiptap(json, host, tell) {
  const { Editor: Tiptap, StarterKit, AllSelection } = await import('./tiptap.js');
  const el = box(host);
  el.classList.add('blooddocs');
  const out = {};
  let ed;
  try {
    [out.open] = await time(() => {
      ed = new Tiptap({
        element: el,
        extensions: [StarterKit],
        content: json,
        editorProps: { attributes: { class: 'rb-page' } },
      });
      return el.scrollHeight;
    });
    tell('open', out.open);
    const { view } = ed;
    // The middle of the text, and on screen, as it is for Blood Docs.
    let at = 0;
    const half = view.state.doc.childCount >> 1;
    view.state.doc.forEach((n, p, i) => {
      if (i === half) at = p + 1 + (n.content.size >> 1);
    });
    const dom = view.domAtPos(at).node;
    (dom.nodeType === 3 ? dom.parentElement : dom).scrollIntoView({ block: 'center' });
    await frame();
    const ts = [];
    for (let i = 0; i < 60; i++) {
      const [t] = await time(() => {
        view.dispatch(view.state.tr.insertText('x', at + i));
        return el.scrollHeight;
      });
      ts.push(t);
    }
    tell('type', (out.type = median(ts)));
    [out.bold] = await time(() => {
      const { state } = view;
      view.dispatch(
        state.tr
          .setSelection(new AllSelection(state.doc))
          .addMark(0, state.doc.content.size, state.schema.marks.bold.create()),
      );
      return el.scrollHeight;
    });
    tell('bold', out.bold);
    [out.undo] = await time(() => {
      ed.commands.undo();
      return el.scrollHeight;
    });
    tell('undo', out.undo);
    [out.save, out.html] = await time(() => ed.getHTML().length);
    tell('save', out.save);
  } finally {
    ed?.destroy();
    el.remove();
  }
  return out;
}

/** Runs both. `tell(who, job, ms)` hears each result as it lands. */
export async function race({ engine, json, tell }) {
  const host = document.createElement('div');
  host.className = 'race-track';
  host.setAttribute('aria-hidden', 'true');
  host.inert = true;
  document.body.append(host);
  try {
    const a = await blooddocs(engine, json, host, (j, t) => tell('blooddocs', j, t));
    await frame();
    const b = await tiptap(json, host, (j, t) => tell('tiptap', j, t));
    return { blooddocs: a, tiptap: b };
  } finally {
    host.remove();
  }
}
