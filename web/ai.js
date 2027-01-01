/** AI as a writer in the document. It works on a copy, under an author of its own, and its edits come
 *  in through the same merge that people's do. So several can write while you keep typing, every word
 *  has its author, and everything can be reviewed, taken back or replayed.
 *
 *  A model is a function: `model(prompt, { signal, onText, tools })` resolves to `{ text }`, and calls
 *  `onText({ text })` with the whole answer so far. It may have a `label`, the name its words are
 *  signed with, and `json(prompt, { signal })`, which resolves to a value. The functions at the end
 *  make one from any service: `openai`, `anthropic`, `sdk` and `plain`. */
import { TYPES } from './blooddocs.js';

/** Word by word, what to change to turn `a` into `b`: [from, to, text], last change first. */
export const diff = (a, b) => {
  const cut = (s) => s.match(/\s+|\p{Sc}?\d+(?:[.,]\d+)*%?|[\p{L}\p{N}_'’]+|[^\s]/gu) ?? [];
  const x = cut(a);
  const y = cut(b);
  if (x.length * y.length > 4e6) return [[0, a.length, b]];
  const w = y.length + 1;
  const t = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  let at = 0;
  let cur = null;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      cur = null;
      at += x[i].length;
      i++;
      j++;
      continue;
    }
    if (!cur) out.push((cur = [at, at, '']));
    if (j < y.length && (i >= x.length || t[i * w + j + 1] >= t[(i + 1) * w + j])) cur[2] += y[j++];
    else {
      at += x[i++].length;
      cur[1] = at;
    }
  }
  // Two changes with only a space between them read better as one.
  for (let n = out.length - 1; n > 0; n--) {
    const [p, q] = [out[n - 1], out[n]];
    const gap = a.slice(p[1], q[0]);
    if (gap.trim() || !(q[1] - q[0] + p[1] - p[0]) || !(p[2] + q[2])) continue;
    out.splice(n - 1, 2, [p[0], q[1], p[2] + gap + q[2]]);
  }
  return out.reverse();
};
/** A value from a model that may only know how to write text. Asks once more when the first answer is
 *  not JSON, or is not what `good` looks for. */
export const json = async (model, prompt, o, good = () => true) => {
  for (let last = false; ; last = true) {
    try {
      const x = model.json
        ? await model.json(prompt, o)
        : JSON.parse(
            (await model(prompt + '\n\nAnswer with the JSON only.', o)).text
              .replace(/^[^[{]*/, '')
              .replace(/[^\]}]*$/, ''),
          );
      if (good(x)) return x;
      throw new SyntaxError();
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      if (last || o?.signal?.aborted) throw new Error('The answer came in a shape this page could not use');
    }
  }
};
/** The name in the document's map: `ai`, or `ai:` and the model's label. */
export const sign = (model) => (model.label ? 'ai:' + model.label : 'ai');
const flat = (s) => String(s).replace(/[\x00-\x08\x1e\x1f\ufffc]/g, ' ');

const someone = () => 1000 + Math.floor(Math.random() * 0xffff0000);
const never = new AbortController().signal;

/** Changes the selected blocks the way `ask` says. Resolves to the number of edits. */
export async function edit(
  model,
  ed,
  ask,
  { author = someone(), signal = never, as = sign(model), suggest = !!ed.doc.suggesting } = {},
) {
  const s = ed.state;
  const ids = [];
  for (let id = s.from; id !== null && ids.length < 60; id = ed.doc.next(id)) {
    if (ed.doc.info(id).length) ids.push(id);
    if (id === s.to) break;
  }
  if (!ids.length) return 0;
  const texts = ids.map((id) => ed.doc.text(id));
  const fork = ed.doc.fork(author);
  let r;
  if (texts.length === 1) {
    // One block needs no JSON, which small models get wrong.
    const { text } = await model(
      `Rewrite a text as its writer asks. Keep its language and any wording that the request does not touch. Answer with the new text only: no introduction, and no quotes around it.\n\nThe request: ${ask}\n\nThe text:\n${texts[0]}`,
      { signal },
    );
    const said = bare(text).trim();
    r = [/^["“][^"“”]*["”]$/.test(said) && !/^["“]/.test(texts[0]) ? said.slice(1, -1) : said];
    if (!said) return 0;
  } else
    r = await json(
      model,
      `You edit text for a writer. Each item of the array is one block of their document.\nTheir request: ${ask}\nReturn a JSON array of exactly ${texts.length} strings: the same blocks in the same order with the request applied. Keep the language and any wording that the request does not touch. No commentary.\n\n${JSON.stringify(texts)}`,
      { signal },
      (x) => Array.isArray(x) && x.length === texts.length && x.every((t) => typeof t === 'string'),
    );
  if (ed.gone || signal.aborted) return 0;
  fork.tick();
  fork.put('u:' + author, as);
  if (suggest) fork.suggest();
  fork.group(() =>
    r.forEach((b, k) => {
      for (const [x, y, t] of diff(texts[k], flat(b))) {
        fork.select(ids[k], x, ids[k], y);
        if (t) fork.insert(t);
        else fork.remove(true);
      }
    }),
  );
  const v = ed.doc.state().versions;
  ed.merge(fork.missing(ed.doc.have()));
  return ed.doc.state().versions - v;
}

/** The next finished piece of `s`, or null. A list item, a heading or a quote ends with its line, a
 *  table or a paragraph with the line after it, and a code block with its closing fence. */
const piece = (s) => {
  const m = /^\s*```/.test(s)
    ? /^\s*```[^\n]*\n(?:[\s\S]*?\n)?\s*```[^\n]*\n/.exec(s)
    : /^\s*\|/.test(s)
      ? /^\s*(?:\|[^\n]*\n)+(?=[^|\n]|\n)/.exec(s)
      : /^\s*(?:#{1,6} |[-*+] |\d+[.)] |> )/.test(s)
        ? /^\s*[^\n]*\n/.exec(s)
        : /^[\s\S]*?\n\s*\n/.exec(s);
  return m ? m[0] : null;
};

/** Some models put a whole answer in a Markdown code block. Nothing shows until the first line tells. */
const bare = (s) =>
  /^\s*`{1,3}\w*$/.test(s)
    ? ''
    : /^\s*```(?:markdown|md)[ \t]*\n/.test(s)
      ? s.replace(/^\s*[^\n]*\n/, '').replace(/\n`{1,3}\s*$/, '\n')
      : s;

/** A piece that is still coming, as it will look: the block it is going to be, and its words without
 *  the signs around them. Longer text only ever adds to what this returns. */
const soon = (s) => {
  const m = /^(#{1,3}) |^[-*+] (?!\[)|^\d+[.)] |^> /.exec(s);
  const type = !m ? 0 : m[1] ? m[1].length : /^\d/.test(m[0]) ? 5 : m[0] === '> ' ? 7 : 4;
  return {
    type,
    text: s
      .slice(m ? m[0].length : 0)
      .replace(/\*\*|`/g, '')
      .replace(/[*_\s]+$/, ''),
  };
};

/** Writes while the model answers, after block `at`, or where the caret is. `caret(pin)` gets the
 *  writer's caret as it moves. Any number of these can run on one document at the same time. */
export async function write(
  model,
  ed,
  ask,
  {
    at = ed.state.focus,
    author = someone(),
    signal = never,
    caret = () => {},
    as = sign(model),
    suggest = !!ed.doc.suggesting,
  } = {},
) {
  const fork = ed.doc.fork(author);
  const near = [];
  for (let id = at, i = 0; i < 12 && id !== null; i++, id = ed.doc.prev(id)) near.unshift(ed.doc.text(id));
  let sent = fork.state().versions;
  fork.tick();
  fork.put('u:' + author, as);
  if (suggest) fork.suggest();
  // The paragraph being written, and the last block that is finished.
  let block = null;
  let last = at;
  let raw = '';
  let done = 0;
  const begin = () => {
    if (block !== null) return;
    const i = fork.info(last);
    block = i.length || i.type ? fork.after(last) : last;
  };
  const show = (said, end) => {
    const text = bare(said);
    if (ed.gone || !text.startsWith(raw)) return;
    raw = text;
    fork.tick();
    for (let x; (x = piece(raw.slice(done)) ?? (end ? raw.slice(done) : ''));) {
      done += x.length;
      if (!x.trim()) continue;
      begin();
      fork.select(block, 0, block, fork.info(block).length);
      fork.markdown(flat(x.replace(/^\n+|\s+$/g, '')));
      last = fork.state().focus;
      block = null;
    }
    const rest = flat(raw.slice(done)).replace(/^\s+/, '');
    if (rest) {
      begin();
      const x = soon(rest);
      const i = fork.info(block);
      fork.select(block, i.length);
      if (x.type !== i.type) fork.setAttr(0, x.type);
      if (x.text.length > i.length) fork.insert(x.text.slice(i.length), 1);
    }
    const n = fork.state().versions;
    if (n > sent) {
      ed.merge(fork.since(sent, true));
      sent = n;
    }
    caret(fork.pin());
  };
  fork.select(last, fork.info(last).length);
  caret(fork.pin());
  let drawn = 0;
  let late;
  try {
    const r = await model(
      `You write inside someone's document, at the caret. Write only the text that goes there, in Markdown, with no introduction and no closing remark, and never repeat what the document already says. Use headings, lists or tables only when the request needs them. Write in the language of the request, or of the document when the request does not say.\n\nThe document starts with: ${JSON.stringify(ed.doc.text(0).slice(0, 200))}\nThe text just before the caret:\n${JSON.stringify(near.join('\n').slice(-3000))}\n\nThe request: ${ask}`,
      {
        signal,
        onText: ({ text }) => {
          clearTimeout(late);
          const go = () => {
            drawn = performance.now();
            if (!signal.aborted) show(text, false);
          };
          if (performance.now() - drawn > 40) go();
          else late = setTimeout(go, 40);
        },
      },
    );
    clearTimeout(late);
    show(r.text, true);
  } finally {
    clearTimeout(late);
    // Stopped halfway: what is there stays, as real blocks.
    if (raw.slice(done).trim()) show(raw, true);
  }
}

/** Gives a model the whole document to work on, however long it is. It never gets the text at once:
 *  it searches, reads and edits through tools that run on the engine, so a novel costs no more than a
 *  note. `only` names the tools it may use, for a model that may comment but not edit, say. Resolves
 *  to `{ text, edits }`, the closing words and how many changes were made. */
export async function agent(
  model,
  ed,
  ask,
  {
    author = someone(),
    signal = never,
    caret = () => {},
    as = sign(model),
    only = null,
    suggest = !!ed.doc.suggesting,
  } = {},
) {
  const fork = ed.doc.fork(author);
  let sent = fork.state().versions;
  let edits = 0;
  fork.tick();
  fork.put('u:' + author, as);
  if (suggest) fork.suggest();
  /** Before a tool runs, this copy takes in what people wrote meanwhile. */
  const fresh = () => {
    if (ed.gone || signal.aborted) throw new Error('The document was closed');
    push();
    if (fork.apply(ed.doc.missing(fork.have())) !== 0) throw new Error('The document could not be read');
    sent = fork.state().versions;
    fork.tick();
  };
  const push = () => {
    const n = fork.state().versions;
    if (n > sent) {
      ed.merge(fork.since(sent, true));
      sent = n;
    }
    caret(fork.pin());
  };
  const live = (id) => {
    const i = Number.isInteger(id) ? fork.info(id) : null;
    if (!i?.live) throw new Error(`There is no block ${id}. Read or find again: people may have changed the text.`);
    return i;
  };
  const line = (id) => {
    const i = fork.info(id);
    const t = fork
      .text(id)
      .replace(/[\x01-\x08]/g, '')
      .replace(/\x1f/g, ' | ');
    const more = i.type === 6 ? (i.flag ? ' done' : ' open') : '';
    return `[${id}] ${'  '.repeat(i.indent)}${TYPES[i.type]}${more}: ${t}`;
  };
  const wrote = (what) => {
    edits++;
    push();
    return what;
  };
  const tool = (name, description, properties, required, execute) => ({
    name,
    description,
    inputSchema: { type: 'object', properties, required },
    execute: async (x) => {
      fresh();
      return execute(x);
    },
  });
  const int = { type: 'integer' };
  const str = { type: 'string' };
  const tools = [
    tool('outline', 'The headings, with the block number of each, and the size of the document.', {}, [], () => {
      const l = fork.list('outline');
      const out = [];
      for (let i = 0; i < Math.min(l.length, 800); i += 2)
        out.push(`[${l[i]}] ${'#'.repeat(l[i + 1])} ${fork.text(l[i]).slice(0, 120)}`);
      const s = fork.state();
      return `${s.blocks} blocks, ${s.words} words. First block: 0.\n${out.join('\n') || 'No headings.'}`;
    }),
    tool(
      'find',
      'Finds text anywhere in the document, ignoring case and accents. Gives the number of matches and the first blocks that have one.',
      { text: str, limit: int },
      ['text'],
      ({ text, limit = 20 }) => {
        const l = fork.find(String(text));
        const ids = [...new Set(l.filter((_, i) => i % 2 === 0))];
        return `${l.length / 2} matches in ${ids.length} blocks.\n${ids
          .slice(0, Math.min(limit, 60))
          .map((id) => line(id).slice(0, 400))
          .join('\n')}`;
      },
    ),
    tool(
      'read',
      'Reads blocks in order, starting at a block number. At most 80 blocks or 14,000 characters at a time. The last line says where to go on.',
      { from: int, count: int },
      ['from'],
      ({ from, count = 40 }) => {
        live(from);
        const out = [];
        let n = 0;
        let id = from;
        for (let i = 0; id !== null && i < Math.min(count, 80) && n < 14000; i++, id = fork.next(id)) {
          const t = line(id);
          out.push(t);
          n += t.length;
        }
        return out.join('\n') + (id === null ? '\nEnd of the document.' : `\nNext block: ${id}`);
      },
    ),
    tool(
      'replace',
      'Replaces exact words inside one block. `old` must appear in the block exactly once. Best for small fixes: everything else in the block keeps its formatting.',
      { block: int, old: str, new: str },
      ['block', 'old', 'new'],
      ({ block, old, new: by }) => {
        live(block);
        const t = fork.text(block);
        const at = t.indexOf(old);
        if (!old || at < 0)
          throw new Error(`Block ${block} does not have those exact words. It says: ${t.slice(0, 600)}`);
        if (t.indexOf(old, at + 1) >= 0)
          throw new Error('Those words appear more than once in the block. Give more of the text around them.');
        for (const [x, y, s] of diff(old, flat(by))) {
          fork.select(block, at + x, block, at + y);
          if (s) fork.insert(s);
          else fork.remove(true);
        }
        return wrote('Done');
      },
    ),
    tool(
      'replace_all',
      'Replaces a text everywhere in the document, ignoring case. For renames and repeated mistakes.',
      { old: str, new: str },
      ['old', 'new'],
      ({ old, new: by }) => {
        if (!old) throw new Error('Give the text to replace');
        const n = fork.replaceAll(String(old), flat(by));
        return n ? wrote(`Replaced ${n}`) : 'Nothing matched';
      },
    ),
    tool(
      'insert',
      'Adds new blocks, written in Markdown, after a block.',
      { after: int, markdown: str },
      ['after', 'markdown'],
      ({ after, markdown }) => {
        live(after);
        const p = fork.after(after);
        fork.markdown(flat(markdown));
        return wrote(`Added, starting at block ${p}`);
      },
    ),
    tool(
      'rewrite',
      'Replaces a whole block with new Markdown, which may be several blocks.',
      { block: int, markdown: str },
      ['block', 'markdown'],
      ({ block, markdown }) => {
        const i = live(block);
        const t = fork.text(block);
        if (i.type < 8 && !/\n|^\s*([#>|-]|\d+\.)|[*_`[$]/.test(markdown)) {
          for (const [x, y, s] of diff(t, flat(markdown))) {
            fork.select(block, x, block, y);
            if (s) fork.insert(s);
            else fork.remove(true);
          }
        } else {
          fork.select(block, 0, block, i.length);
          if (i.length) fork.remove(true);
          fork.select(block, 0);
          fork.setAttr(0, 0);
          fork.markdown(flat(markdown));
        }
        return wrote('Done');
      },
    ),
    tool(
      'delete',
      'Deletes blocks, from one block number to another.',
      { from: int, to: int },
      ['from'],
      ({ from, to = from }) => {
        live(from);
        live(to);
        fork.select(from, 0, to, fork.info(to).length);
        fork.removeBlocks();
        return wrote('Deleted');
      },
    ),
    tool(
      'comment',
      'Leaves a comment on exact words in a block, for the writer to decide. Use it when a change is a matter of taste or needs a fact you do not have.',
      { block: int, words: str, text: str },
      ['block', 'words', 'text'],
      ({ block, words, text }) => {
        live(block);
        const at = fork.text(block).indexOf(words);
        if (!words || at < 0) throw new Error('Those words are not in the block');
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        fork.select(block, at + 1);
        const a = fork.pin().slice(2);
        fork.select(block, at + words.length);
        fork.put('c:' + id, { a, z: fork.pin().slice(2) });
        fork.put(`m:${id}:${id}`, { by: as, at: Date.now(), text: flat(text) });
        return wrote('Commented');
      },
    ),
  ].filter((t) => !only || only.includes(t.name));
  const s = ed.state;
  const place = s.empty
    ? `The caret is in block ${s.focus}.`
    : `The writer has selected from block ${s.from} to block ${s.to}: ${JSON.stringify(ed.doc.export('text', true).slice(0, 1500))}`;
  const r = await model(
    `You work inside a writer's document through tools. Every change you make shows up at once under your name, and the writer reviews it after. Change only what the request needs, keep the writer's voice and language, and prefer many small replacements to rewriting. When the request is a question, answer it from what you read and change nothing. When you are done, close with one or two plain sentences for the writer: the answer, or what you changed. Do not use Markdown in them.\n\nThe document starts with ${JSON.stringify(ed.doc.text(0).slice(0, 200))} and has ${s.blocks} blocks and ${s.words} words. ${place}\n\nThe request: ${ask}`,
    { signal, tools, onText: () => {} },
  );
  if (!ed.gone) push();
  return { text: r.text.trim(), edits };
}

/** Grey words after the caret that a model suggests. Alt+Enter asks for them, Tab takes them, and any
 *  other key drops them. With `auto`, they come by themselves when typing stops for `delay` ms. */
export const completion = ({ model, auto = false, delay = 700, words = 25 } = {}) => {
  let g = null;
  let t = 0;
  const drop = () => {
    clearTimeout(t);
    if (!g) return;
    g.stop.abort();
    const v = g.ed.views.get(g.id);
    if (v?.el) delete v.el.dataset.ghost;
    g = null;
  };
  const start = async (ed) => {
    drop();
    const m = typeof model === 'function' && model.length === 0 ? model() : model;
    const s = ed.state;
    const v = ed.views.get(s.focus);
    // Only at the end of a line of prose: in the middle of a sentence it would be in the way.
    if (!m || !s.empty || !v || v.cells || (v.type >= 8 && v.type !== 12) || s.focusOffset !== v.text.length)
      return false;
    const me = (g = {
      ed,
      id: s.focus,
      off: s.focusOffset,
      version: s.versions,
      text: '',
      stop: new AbortController(),
    });
    const near = [];
    for (let id = s.focus, i = 0; i < 10 && id !== null; i++, id = ed.doc.prev(id)) near.unshift(ed.doc.text(id));
    const show = (x) => {
      if (g !== me) return;
      me.text = flat(x)
        .replace(/\n[\s\S]*/, '')
        .slice(0, 400);
      const w = ed.views.get(me.id);
      if (w?.el && me.text) w.el.dataset.ghost = me.text;
    };
    try {
      const r = await m(
        `Continue this text from exactly where it stops, in the same language and voice, with at most ${words} words. Give only the words that come next, starting with a space if one is needed.\n\n${near.join('\n').slice(-2500)}`,
        { signal: me.stop.signal, onText: ({ text }) => show(text) },
      );
      show(r.text);
      if (g === me && !me.text) drop();
    } catch (e) {
      if (g === me) {
        drop();
        if (!auto) ed.emit('failed', e);
      }
    }
  };
  return {
    commands: { complete: start },
    setup(ed) {
      const tab = ed.keys.get('Tab');
      ed.keys.set('Alt-Enter', (e) => {
        start(e);
        return true;
      });
      ed.keys.set('Tab', (e) => {
        if (g?.ed !== e || !g.text) return tab(e);
        const { id, off, text } = g;
        drop();
        e.run((d) => {
          d.select(id, off);
          d.insert(text);
        });
      });
      ed.keys.set('Escape', () => {
        if (!g) return false;
        drop();
        return true;
      });
      ed.on('select', () => {
        if (g && g.ed === ed) {
          const s = ed.state;
          if (s.focus !== g.id || s.focusOffset !== g.off || !s.empty || ed.doc.info(g.id)?.length !== g.off) drop();
        }
      });
      ed.on('blur', drop);
      if (auto)
        ed.on('change', () => {
          clearTimeout(t);
          t = setTimeout(() => {
            if (ed.focused && !ed.composing) start(ed);
          }, delay);
        });
    },
  };
};

// ── models ────────────────────────────────────────────────────────────────────────────────

/** The server-sent events of an answer, parsed. */
async function* events(body) {
  const rd = body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await rd.read();
    const lines = (rest += value ?? (done ? '\n' : '')).split(/\r?\n/);
    rest = lines.pop();
    for (const l of lines) if (l.startsWith('data:') && l.slice(5).trim() !== '[DONE]') yield JSON.parse(l.slice(5));
    if (done) return;
  }
}
const post = async (url, headers, body, signal) => {
  const r = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (r.ok) return r;
  let why = await r.text();
  try {
    const e = [JSON.parse(why)].flat()[0];
    why = e.error?.message ?? e.message ?? why;
  } catch {}
  throw Object.assign(new Error(String(why).slice(0, 300) || `The model answered ${r.status}`), {
    code: r.status === 429 ? 'rate_limited' : 'failed',
    status: r.status,
  });
};
/** Asks, runs the tools the answer calls, and asks again until it calls none. `turn` does one request
 *  and gives `{ text, calls, cut }`, and `back` puts the answer and the results into the messages. */
const talk = (label, turn, back) =>
  Object.assign(
    async (prompt, { signal, onText, tools } = {}) => {
      const messages = typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : [...prompt];
      let last = '';
      for (let i = 0; i < 80; i++) {
        const r = await turn(messages, { signal, tools, say: (text) => onText?.({ text: unthink(text) }) });
        last = unthink(r.text) || last;
        if (!r.calls.length || !tools) return { text: last, truncated: !!r.cut };
        const results = [];
        for (const c of r.calls) {
          signal?.throwIfAborted();
          try {
            const t = tools.find((x) => x.name === c.name);
            if (!t) throw new Error(`There is no tool called ${c.name}`);
            results.push({
              id: c.id,
              name: c.name,
              text: String(
                await t.execute(typeof c.input === 'string' ? JSON.parse(c.input || '{}') : (c.input ?? {})),
              ),
            });
          } catch (e) {
            results.push({ id: c.id, name: c.name, text: e.message, bad: true });
          }
        }
        back(messages, r, results);
      }
      return { text: last, truncated: true };
    },
    { label },
  );
/** Some open models think out loud before they answer. */
const unthink = (s) => s.replace(/^\s*<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>\s*|$)/, '');

/** Any model that speaks the Chat Completions format: OpenAI, Gemini, Mistral, DeepSeek, Grok, Qwen,
 *  OpenRouter, Groq, Vercel AI Gateway, and Ollama, LM Studio, llama.cpp or vLLM on your own machine.
 *  `url` is the base address, such as http://localhost:11434/v1, or your own endpoint, which adds the
 *  key. `body` holds anything else that the service takes. */
export function openai({ url, model, label = model, headers = {}, body = {} }) {
  const to = /\/v\d[^/]*(?:\/openai)?\/?$/.test(url) ? url.replace(/\/$/, '') + '/chat/completions' : url;
  return talk(
    label,
    async (messages, { signal, tools, say }) => {
      const r = await post(
        to,
        headers,
        {
          ...(model ? { model } : {}),
          stream: true,
          messages,
          ...(tools
            ? {
                tools: tools.map((t) => ({
                  type: 'function',
                  function: {
                    name: t.name,
                    description: t.description,
                    parameters: t.inputSchema ?? { type: 'object', properties: {} },
                  },
                })),
              }
            : {}),
          ...body,
        },
        signal,
      );
      const m = { content: '' };
      const calls = [];
      let cut = false;
      const take = (c, whole) => {
        const d = c?.delta ?? c?.message;
        cut ||= c?.finish_reason === 'length';
        if (!d) return;
        if (typeof d.content === 'string' && d.content) say((m.content += d.content));
        // What a thinking model needs to get back with the results of its tools.
        if (d.reasoning_content) m.reasoning_content = (m.reasoning_content ?? '') + d.reasoning_content;
        if (d.reasoning_details) (m.reasoning_details ??= []).push(...d.reasoning_details);
        if (d.extra_content) m.extra_content = d.extra_content;
        for (const x of d.tool_calls ?? []) {
          // Parts of a call share an index. Services that send none send each call in one piece.
          const n = x.index ?? (x.id || whole || !calls.length ? calls.length : calls.length - 1);
          const t = (calls[n] ??= { type: 'function', function: { name: '', arguments: '' } });
          const { index, function: f, ...more } = x;
          Object.assign(t, Object.fromEntries(Object.entries(more).filter(([, v]) => v != null && v !== '')));
          if (f?.name) t.function.name ||= f.name;
          const a = f?.arguments;
          if (a != null) t.function.arguments += typeof a === 'string' ? a : JSON.stringify(a);
        }
      };
      if (/json/.test(r.headers.get('content-type') ?? '')) take((await r.json()).choices?.[0], true);
      else
        for await (const e of events(r.body)) {
          if (e.error) throw new Error(e.error.message ?? 'The model stopped');
          take(e.choices?.[0]);
        }
      const all = calls.filter(Boolean);
      all.forEach((c, i) => {
        c.id ||= 'call_' + i + '_' + messages.length;
        c.function.arguments ||= '{}';
      });
      return {
        text: m.content,
        cut,
        message: { role: 'assistant', ...m, ...(all.length ? { tool_calls: all } : {}) },
        calls: all.map((c) => ({ id: c.id, name: c.function.name, input: c.function.arguments })),
      };
    },
    (messages, r, results) =>
      messages.push(
        r.message,
        ...results.map((x) => ({ role: 'tool', tool_call_id: x.id, content: x.bad ? 'Error: ' + x.text : x.text })),
      ),
  );
}

/** The input of a tool. An answer that was cut short leaves half of one. */
const parsed = (raw) => {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
};

/** Any model that speaks the Messages format, such as Claude. `url` is your own endpoint, which adds
 *  the key. */
export function anthropic({ url, model = 'claude-opus-5-6', label = model, max = 8000, headers = {}, body = {} }) {
  return talk(
    label,
    async (messages, { signal, tools, say }) => {
      const r = await post(
        url,
        headers,
        {
          model,
          max_tokens: max,
          stream: true,
          messages,
          ...(tools
            ? {
                tools: tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  input_schema: t.inputSchema ?? { type: 'object' },
                })),
              }
            : {}),
          ...body,
        },
        signal,
      );
      const parts = [];
      let why = '';
      let text = '';
      for await (const e of events(r.body)) {
        const p = parts[e.index];
        if (e.type === 'content_block_start') parts[e.index] = { ...e.content_block, raw: '' };
        else if (e.type === 'content_block_delta') {
          const d = e.delta;
          if (d.type === 'text_delta') {
            p.text += d.text;
            say((text += d.text));
          } else if (d.type === 'input_json_delta') p.raw += d.partial_json;
          else if (d.type === 'thinking_delta') p.thinking += d.thinking;
          else if (d.type === 'signature_delta') p.signature = d.signature;
        } else if (e.type === 'message_delta') why = e.delta.stop_reason ?? why;
        else if (e.type === 'error') throw new Error(e.error?.message ?? 'The model stopped');
      }
      const content = parts
        .filter((p) => p && (p.type !== 'text' || p.text))
        .map(({ raw, ...p }) => (p.type === 'tool_use' ? { ...p, input: parsed(raw) } : p));
      return {
        text,
        cut: why === 'max_tokens',
        content,
        calls: why === 'tool_use' ? content.filter((c) => c.type === 'tool_use') : [],
      };
    },
    (messages, r, results) =>
      messages.push(
        { role: 'assistant', content: r.content },
        {
          role: 'user',
          content: results.map((x) => ({
            type: 'tool_result',
            tool_use_id: x.id,
            content: x.text,
            ...(x.bad ? { is_error: true } : {}),
          })),
        },
      ),
  );
}

/** Any model of the Vercel AI SDK: `sdk({ ai, model })`, where `ai` is `import * as ai from 'ai'`. */
export function sdk({ ai, model, label = typeof model === 'string' ? model : model.modelId, ...more }) {
  return Object.assign(
    async (prompt, { signal, onText, tools } = {}) => {
      let failed;
      const r = ai.streamText({
        model,
        messages: typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt,
        abortSignal: signal,
        onError: ({ error }) => {
          failed = error;
        },
        ...(tools
          ? {
              stopWhen: ai.stepCountIs(80),
              tools: Object.fromEntries(
                tools.map((t) => [
                  t.name,
                  {
                    description: t.description,
                    inputSchema: ai.jsonSchema(t.inputSchema ?? { type: 'object', properties: {} }),
                    execute: (x) => t.execute(x),
                  },
                ]),
              ),
            }
          : {}),
        ...more,
      });
      let text = '';
      for await (const x of r.textStream) onText?.({ text: unthink((text += x)) });
      if (failed) throw failed;
      signal?.throwIfAborted();
      // With tools, the closing words are those of the last step.
      return { text: unthink(await r.text), truncated: (await r.finishReason) === 'length' };
    },
    { label },
  );
}

/** The first JSON object in a text that calls a tool, or null. */
const called = (s, tools) => {
  for (const { index: i } of s.matchAll(/\{(?=\s*"(?:tool|input)"\s*:)/g)) {
    for (let j = s.indexOf('}', i); j >= 0; j = s.indexOf('}', j + 1)) {
      let x;
      try {
        x = JSON.parse(s.slice(i, j + 1));
      } catch {
        continue;
      }
      if (tools.some((t) => t.name === x.tool)) return { id: '', name: x.tool, input: x.input ?? {} };
      break;
    }
  }
  return null;
};
/** Anything that answers a text with a text: `ask(prompt, { signal })` returns a string, a promise of
 *  one, or a stream of pieces. It gets the tools in words, so a model that has no tool calls of its own,
 *  or one that runs inside the browser, can work on a document too. */
export function plain(ask, { label } = {}) {
  return talk(
    label,
    async (messages, { signal, tools, say }) => {
      const words = messages
        .map((m) => (messages.length === 1 ? m.content : `${m.role === 'user' ? 'User' : 'You'}: ${m.content}`))
        .join('\n\n');
      const how = tools
        ? `You have tools. To use one, answer with one JSON object and nothing else: {"tool": "name", "input": {…}}. You then get its result and may use another. When the work is done, answer in plain words without JSON.\n\nThe tools:\n${tools.map((t) => `- ${t.name}: ${t.description} Input: ${JSON.stringify(t.inputSchema ?? {})}`).join('\n')}\n\n`
        : '';
      let text = '';
      const r = await ask(how + words, { signal });
      if (typeof r === 'string') say((text = r));
      else for await (const x of r) say((text += x));
      const c = tools && called(unthink(text), tools);
      return { text: c ? '' : text, said: text, calls: c ? [c] : [] };
    },
    (messages, r, results) =>
      messages.push(
        { role: 'assistant', content: unthink(r.said).trim() },
        {
          role: 'user',
          content: results.map((x) => `${x.bad ? 'Error from' : 'Result of'} ${x.name}:\n${x.text}`).join('\n\n'),
        },
      ),
  );
}
