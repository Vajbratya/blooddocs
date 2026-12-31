// Compiled, never run: `npx tsc -p test`. It uses the library the way the docs do.
import { Desk, Doc, Editor, loadEngine } from 'rubric-editor';
import { agent, anthropic, completion, edit, openai, plain, sdk, write } from 'rubric-editor/ai';
import { fromDocx, toDocx } from 'rubric-editor/docx';
import { columns, comments, math } from 'rubric-editor/extras';
import { useRubric } from 'rubric-editor/react';
import { branches, credits, critic, mirror, teammate, team } from 'rubric-editor/recipes';
import { serve } from 'rubric-editor/server';
import { board, charts, notes as footnotes, variables } from 'rubric-editor/blocks';
import { compare } from 'rubric-editor/compare';
import { toEpub, toOdt } from 'rubric-editor/convert';
import { pages, print } from 'rubric-editor/pages';
import { sync } from 'rubric-editor/sync';

export async function use(element: HTMLElement) {
  const engine = await loadEngine();
  const gpt = openai({ url: '/api/ai', model: 'some-model' });
  const claude = anthropic({ url: '/api/claude' });
  const tiny = plain(async (prompt) => prompt.toUpperCase(), { label: 'tiny' });
  const notes = comments({ me: 'ana' });
  const editor = new Editor({
    element,
    engine,
    content: '# Hi',
    extensions: [notes, columns(), math(() => null), completion({ model: gpt })],
  });
  const stop = editor.on('past', (version) => version?.toFixed());
  editor.run((doc) => {
    const id = doc.at(3);
    doc.select(id, 0, id, 5);
    doc.mark('bold');
    doc.clearMarks();
    doc.compare(1);
    if (doc.undo()) doc.moveTo(null);
  });
  await edit(gpt, editor, 'Shorter');
  await write(claude, editor, 'A paragraph', { caret: (pin) => editor.peer('ai', { pin }) });
  const { edits } = await agent(tiny, editor, 'Fix it', { only: ['find', 'replace'] });
  await team([gpt, claude], editor, 'a report', { writers: edits });
  const [first] = await branches([gpt, claude], editor, 'Rewrite');
  editor.merge(first.doc.missing(editor.doc.have()));
  await critic(gpt, editor);
  mirror(gpt, editor, new Desk({ engine }), 'French')();
  teammate(gpt, editor, { name: '@ai' })();
  credits(editor).map((c) => c.who.length + c.characters);
  editor.setContent(await fromDocx(await toDocx(editor.getJSON())));
  editor.doc.suggest();
  editor
    .use(pages())
    .use(footnotes({ edit: (n) => n.value }))
    .use(variables())
    .use(charts())
    .use(board());
  compare(editor, '# Other', { name: 'v2' }).toFixed();
  await print(editor);
  (await toEpub(editor.getJSON({ changes: true }), { title: 'A book' })).length +
    (await toOdt(editor.getJSON())).length;
  sync(editor, 'ws://localhost:8787/plan', { name: 'Ana' })();
  const server = await serve({ allow: async (request, name) => (request.headers.origin === name ? 'read' : false) });
  await server.remove('plan');
  (await server.read('plan', 'md'))?.trim();
  await server.write('plan', '# Hi', { suggest: true });
  new Doc(engine).apply(editor.doc.since());
  const [ref] = useRubric({ content: '' });
  // @ts-expect-error there is no such mark
  editor.doc.mark('blink');
  // @ts-expect-error the AI functions are not in the main entry
  type Wrong = import('rubric-editor').edit;
  return [stop, ref, sdk({ ai: {}, model: 'x' })];
}
