/** What the AI functions add up to. Each recipe is short on purpose: read it, copy it, change it. */
import { Desk } from './blooddocs.js';
import { agent, edit, json, write } from './ai.js';

/** The caret that a model writes with. */
const caret = (model, pin) => ({ pin, name: model.label ?? 'AI', color: '#9a3fc0' });

// [team]
/** A whole team on one page: one call plans, then every section has a writer of its own, and they all
 *  write at the same moment. Give a list of models and they share the work. */
export async function team(model, ed, brief, { writers = 4, signal } = {}) {
  const models = [model].flat();
  const plan = await json(models[0], `Plan a document as ${writers} sections. Request: ${brief}
Return a JSON array of ${writers} objects {"title": string, "covers": string}.`, { signal }, Array.isArray);

  let at = ed.state.focus;
  ed.run((doc) => {
    for (const s of plan) {
      at = doc.after(at);
      doc.markdown('## ' + s.title);
      s.at = at = doc.state().focus;
    }
  });

  await Promise.all(plan.map(async (s, i) => {
    const m = models[i % models.length];
    const others = plan.map((x) => x.title).filter((x) => x !== s.title).join('; ');
    const key = 'writer' + i;
    await write(m, ed, `Write the section "${s.title}" of a document about: ${brief}. It covers ${s.covers}.
Others are writing: ${others}. The title is already there: start with the first sentence of the text, about 120 words.`,
      { at: s.at, signal, caret: (pin) => ed.peer(key, caret(m, pin)) }).finally(() => ed.peer(key, null));
  }));
}
// [/team]

// [best]
/** The same request done several ways, each on a branch of its own. Give a list of models to see what
 *  each one does with it. Nothing touches the document until you merge the one you like:
 *  `ed.merge(branch.doc.missing(ed.doc.have()))`. */
export function branches(model, ed, ask, styles = ['as briefly as possible', 'warm and personal', 'exact and formal'], { signal } = {}) {
  const ways = Array.isArray(model)
    ? model.map((m) => [m, m.label ?? 'AI', ask])
    : styles.map((style) => [model, style, `${ask}. Do it ${style}.`]);
  return Promise.all(ways.map(async ([m, style, ask]) => {
    const s = ed.state;
    const branch = new Desk({ doc: ed.doc.fork() });
    branch.doc.select(s.anchor, s.anchorOffset, s.focus, s.focusOffset);
    await (s.empty ? agent : edit)(m, branch, ask, { signal });
    return Object.assign(branch, { style });
  }));
}
// [/best]

// [critic]
/** A reader who may comment and nothing else: the tools that write are not given to the model. */
export const critic = (model, ed, who = 'a sharp, kind editor', options) =>
  agent(model, ed, `Read this document as ${who}. Leave a comment on each passage that is wrong, unclear or could be
stronger, with a concrete suggestion. At most ten.`, { ...options, only: ['outline', 'find', 'read', 'comment'] });
// [/critic]

// [mirror]
/** Keeps a second document in another language, block by block, while someone writes the first. Only
 *  the blocks that changed go to the model. Returns a function that stops it. */
export function mirror(model, from, to, language, { wait = 1200, signal, onWork = () => {} } = {}) {
  const done = new Map(); // block in `from` → { to: its twin, text: what was translated }
  const quiet = { focus: false, reveal: false };
  let timer;
  let busy = false;
  let over = false;

  /** The same blocks in the same order, still without their words. */
  const shape = (blocks) => to.run((doc) => {
    let last = null;
    for (const b of blocks) {
      const x = done.get(b.id) ?? { to: last === null ? 0 : doc.after(last), text: '' };
      done.set(b.id, x);
      last = x.to;
      doc.select(x.to, 0);
      const now = doc.info(x.to);
      ['type', 'indent', 'flag'].forEach((name, k) => { if (now[name] !== b.info[name]) doc.setAttr(k, b.info[name]); });
      const data = from.doc.string(b.info.data); // an image's address, a table's widths, an embed
      if (doc.string(now.data) !== data) doc.setAttr(3, doc.intern(data));
    }
    for (const [id, x] of done) {
      if (blocks.some((b) => b.id === id)) continue;
      doc.select(x.to, 0, x.to, doc.info(x.to).length);
      doc.removeBlocks();
      done.delete(id);
    }
  }, quiet);

  const pass = async () => {
    if (busy) return later();
    if (over || from.gone || to.gone) return;
    const blocks = [];
    for (let id = 0; id !== null; id = from.doc.next(id)) blocks.push({ id, info: from.doc.info(id), text: from.doc.text(id) });
    shape(blocks);
    const work = blocks.filter((b) => done.get(b.id).text !== b.text).slice(0, 40);
    if (!work.length) return;
    busy = true;
    onWork(true);
    try {
      const out = await json(model, `Translate each string of this array into ${language}. Keep names, code and any control
characters as they are. Return a JSON array of ${work.length} strings.\n\n${JSON.stringify(work.map((b) => b.text))}`,
        { signal }, (x) => Array.isArray(x) && x.length === work.length);
      if (over || to.gone) return;
      to.run((doc) => work.forEach((b, k) => {
        const x = done.get(b.id);
        if (!x) return;
        x.text = b.text;
        doc.select(x.to, 0, x.to, doc.info(x.to).length);
        doc.insert(typeof out[k] === 'string' && out[k] ? out[k] : b.text);
      }), quiet);
    } finally {
      busy = false;
      onWork(false);
    }
    later(); // for what was written meanwhile, and what did not fit in this pass
  };
  // After a failure it waits for the next change.
  const run = () => pass().catch((e) => from.emit('failed', e));
  const later = () => { clearTimeout(timer); if (!over) timer = setTimeout(run, wait); };
  const off = from.on('change', later);
  run();
  return () => { over = true; off(); clearTimeout(timer); };
}
// [/mirror]

// [living]
/** A block that holds a question instead of an answer. It answers from the document around it, and
 *  the answer is saved in the block, so everyone sees the same one. `{ kind: 'living', ask: '…' }` */
export const living = (model) => ({
  embeds: {
    living: (data, update, ed) => {
      const make = (tag, props) => Object.assign(document.createElement(tag), props);
      const ask = make('input', { value: data.ask ?? '', placeholder: 'What should this block always know?', ariaLabel: 'Question for this block' });
      const out = make('p', { textContent: data.text ?? 'Press Enter to answer from this document.' });
      const go = async () => {
        const m = model();
        if (!m || !ask.value.trim()) return;
        out.textContent = 'Reading the document';
        try {
          const { text } = await agent(m, ed, `Answer in at most three sentences, from the document only: ${ask.value}`, { only: ['outline', 'find', 'read'] });
          update({ ask: ask.value, text });
        } catch (e) {
          out.textContent = e.message ?? 'No answer';
        }
      };
      ask.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
      const box = make('div', { className: 'rb-living' });
      box.append(ask, out, make('button', { type: 'button', textContent: 'Answer again', onclick: go }));
      return box;
    },
  },
});
// [/living]

// [mate]
/** A colleague who lives in the document. Write "@ai sort this table by price" and press Enter, on any
 *  copy: it does the work and marks the line as done. Runs in a page or on a server. */
export function teammate(model, ed, { name = '@ai', signal, onWork = () => {} } = {}) {
  const taken = new Set();
  const { doc } = ed;
  const word = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** Whether someone still has their caret in the line. */
  const writing = (id) => ed.state.focus === id || [...ed.peers.values()].some((p) => p.pin && doc.findPin(p.pin[2], p.pin[3])?.id === id);
  /** What a line asks for, or null: it needs the name as a word of its own, a request, and no tick. */
  const request = (id) => {
    const text = doc.text(id);
    const [, ask] = text.match(new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])(.*)`, 'iu')) ?? [];
    return !ask || ask.trim().length < 4 || text.includes('✓') ? null : ask.trim();
  };

  const look = async () => {
    for (const id of new Set(doc.find(name).filter((_, i) => i % 2 === 0))) {
      const ask = !ed.gone && !taken.has(id) && !writing(id) && request(id);
      if (!ask) continue;
      taken.add(id);
      onWork(ask);
      try {
        const { text } = await agent(model, ed, `${ask}\n(This was asked in block ${id}. Leave that block as it is.)`,
          { signal, caret: (pin) => ed.peer('mate', caret(model, pin)) });
        ed.run((doc) => {
          const was = doc.pin();
          doc.select(id, doc.info(id).length);
          doc.insert(' ✓ ' + text);
          const back = doc.findPin(was[2], was[3]);
          if (back) doc.select(back.id, back.offset);
        }, { focus: false, reveal: false });
      } catch (e) {
        ed.emit('failed', e);
      }
      ed.peer('mate', null);
      onWork(null);
    }
  };
  let timer;
  const soon = () => { clearTimeout(timer); timer = setTimeout(look, 500); };
  const off = [ed.on('change', soon), ed.on('select', soon)];
  return () => { off.forEach((f) => f()); clearTimeout(timer); };
}
// [/mate]

// [blame]
/** How much of the text each author wrote, people and models alike: `[{ who, characters }]`. */
export function credits(ed) {
  const names = ed.doc.map('u:');
  const by = new Map();
  const list = ed.doc.list('authors');
  for (let i = 0; i < list.length; i += 2) {
    const who = names.get('u:' + list[i]) ?? 'author ' + list[i];
    by.set(who, (by.get(who) ?? 0) + list[i + 1]);
  }
  return [...by].map(([who, characters]) => ({ who, characters })).filter((x) => x.characters).sort((a, b) => b.characters - a.characters);
}
// [/blame]
