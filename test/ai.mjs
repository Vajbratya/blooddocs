// The AI layer without a page: scripted models, a real server, and Claude's Messages API spoken by a
// small stand-in, so that the wire format is tested too.
import fs from 'fs';
import http from 'http';
import { Desk, Doc } from '../web/blooddocs.js';
import * as ai from '../web/ai.js';
import * as rc from '../web/recipes.js';
import { sync } from '../web/sync.js';
import { serve } from '../server.js';
let ok = 0,
  bad = 0;
const T = (n, x, i = '') => {
  x ? ok++ : (bad++, console.log('FAIL', n, String(i).slice(0, 900)));
};
const engine = await WebAssembly.compile(fs.readFileSync(new URL('../web/blooddocs.wasm', import.meta.url)));
const wait = (t) => new Promise((r) => setTimeout(r, t));
const desk = (c) => new Desk({ engine, content: c });
const say =
  (f) =>
  async (p, o = {}) => {
    const a = await f(p, o);
    const s = typeof a === 'string' ? a : JSON.stringify(a);
    for (let i = 9; i < s.length + 9; i += 9) {
      await wait(1);
      o.onText?.({ text: s.slice(0, i) });
    }
    return { text: s };
  };
// a team of eight at once
{
  const d = desk('# Report');
  const m = say((p) =>
    p.startsWith('Plan')
      ? Array.from({ length: 8 }, (_, i) => ({ title: 'Part ' + i, covers: 'x' }))
      : `Body of ${/section "(Part \d)"/.exec(p)[1]}.\n\n- one\n- **two**`,
  );
  await rc.team(m, d, 'a report', { writers: 8 });
  T(
    'team',
    d.getMarkdown() ===
      '# Report\n\n' +
        Array.from({ length: 8 }, (_, i) => `## Part ${i}\n\nBody of Part ${i}.\n\n- one\n- **two**`).join('\n\n'),
    d.getMarkdown(),
  );
  T('team credits', rc.credits(d)[0].who === 'ai' && rc.credits(d).length === 2, JSON.stringify(rc.credits(d)));
}
// three branches, one merged
{
  const d = desk('The cat sat on the mat.');
  d.doc.select(0, 0, 0, 23);
  d.st = null;
  const m = say((p) => /Do it (\w+)/.exec(p)[1] + ' cat.');
  const b = await rc.branches(m, d, 'Rewrite');
  T(
    'branches',
    b.map((x) => x.getMarkdown()).join('|') === 'as cat.|warm cat.|exact cat.' &&
      d.getMarkdown() === 'The cat sat on the mat.',
    b.map((x) => x.getMarkdown()).join('|'),
  );
  d.receive(b[1].doc.missing(d.doc.have()));
  T('merged one', d.getMarkdown() === 'warm cat.', d.getMarkdown());
}
// tools: a scripted agent
const script = (steps, end) => async (p, o) => {
  const did = [];
  for (const [n, a] of steps) {
    const t = o.tools.find((x) => x.name === n);
    if (!t) {
      did.push('none');
      continue;
    }
    try {
      did.push(await t.execute(typeof a === 'function' ? a(did) : a));
    } catch (e) {
      did.push('ERROR ' + e.message);
    }
  }
  script.did = did;
  return { text: end };
};
{
  const d = desk('# T\n\nBad werd here.');
  const r = await rc.critic(
    script(
      [
        ['find', { text: 'werd' }],
        ['replace', { block: 1, old: 'werd', new: 'word' }],
        ['comment', (x) => ({ block: +/\[(\d+)\]/.exec(x[0])[1], words: 'werd', text: 'word?' })],
      ],
      'One note.',
    ),
    d,
  );
  T(
    'critic cannot edit',
    script.did[1] === 'none' &&
      d.getMarkdown().includes('werd') &&
      [...d.doc.map('m:').values()][0].text === 'word?' &&
      r.text === 'One note.',
    JSON.stringify(script.did),
  );
}
// a very long document through tools
{
  const book = fs.readFileSync(new URL('../web/war-and-peace.txt', import.meta.url), 'utf8');
  const d = new Desk({ engine });
  d.doc.markdown(book);
  d.st = null;
  const t = performance.now();
  const r = await ai.agent(
    script(
      [
        ['outline', {}],
        ['find', { text: 'Natasha' }],
        ['replace_all', { old: 'Natasha', new: 'Natalia' }],
        ['find', { text: 'Natasha' }],
        ['insert', { after: 0, markdown: '> A note' }],
      ],
      'Renamed her.',
    ),
    d,
    'rename',
  );
  const ms = performance.now() - t;
  T(
    'novel',
    /^1,?\d+ matches/.test(script.did[1]) && script.did[3].startsWith('0 matches') && r.edits === 2,
    JSON.stringify(script.did).slice(0, 300),
  );
  console.log('the whole novel: five tool calls, ' + script.did[2].toLowerCase() + ', ' + ms.toFixed(0) + ' ms');
}
// mirror
{
  const a = desk('# Hello\n\nworld\n\n- [x] done');
  const z = desk('');
  const m = say((p) => JSON.parse(p.split('\n\n').at(-2)).map((s) => s.toUpperCase()));
  const stop = rc.mirror(m, a, z, 'Loud', { wait: 15 });
  await wait(120);
  T('mirror', z.getMarkdown() === '# HELLO\n\nWORLD\n\n- [x] DONE', z.getMarkdown());
  let calls = 0;
  const w = a.doc.next(0);
  a.run((d) => {
    d.select(w, 5);
    d.insert(' more');
    d.after(w);
    d.insert('new line');
  });
  await wait(150);
  T('mirror follows', z.getMarkdown() === '# HELLO\n\nWORLD MORE\n\nNEW LINE\n\n- [x] DONE', z.getMarkdown());
  a.run((d) => {
    d.select(w, 0, w, d.info(w).length);
    d.removeBlocks();
  });
  await wait(120);
  T('mirror drops', z.getMarkdown() === '# HELLO\n\nNEW LINE\n\n- [x] DONE', z.getMarkdown());
  stop();
}
// a teammate on a server, with nobody's page involved
{
  fs.rmSync('/tmp/pk/mate', { recursive: true, force: true });
  const s = await serve({ port: 0, dir: '/tmp/pk/mate' });
  const url = `ws://127.0.0.1:${s.port}/plan`;
  const bot = new Desk({ engine });
  const human = new Desk({ engine });
  const o1 = sync(bot, url, { name: 'AI' });
  const o2 = sync(human, url, { name: 'Ana' });
  await wait(150);
  const stop = rc.teammate(
    script(
      [
        ['find', { text: 'price' }],
        ['insert', (d) => ({ after: 0, markdown: '- tea 2\n- wine 9' })],
      ],
      'Added the list.',
    ),
    bot,
  );
  human.run((d) => {
    d.markdown('# Shop\n\n@ai add a price list');
  });
  await wait(700);
  T('waits for the line to end', !human.getMarkdown().includes('tea'), human.getMarkdown());
  human.run((d) => {
    const n = d.after(d.state().focus);
    d.insert('next');
  });
  await wait(1500);
  T(
    'teammate',
    human.getMarkdown() === '# Shop\n\n- tea 2\n- wine 9\n\n@ai add a price list ✓ Added the list.\n\nnext',
    human.getMarkdown(),
  );
  T('named in the document', [...human.doc.map('u:').values()].includes('ai'));
  stop();
  o1();
  o2();
  await s.close();
}
// the Messages API
{
  const seen = [];
  const srv = http
    .createServer(async (q, r) => {
      let b = '';
      for await (const c of q) b += c;
      const j = JSON.parse(b);
      seen.push(j);
      r.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (e) => r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      if (j.tools && j.messages.length === 1) {
        ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
        ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Looking.' } });
        ev({
          type: 'content_block_start',
          index: 1,
          content_block: { type: 'tool_use', id: 't1', name: 'replace', input: {} },
        });
        for (const p of ['{"block":0,"old":"teh"', ',"new":"the"}'])
          ev({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: p } });
        ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' } });
      } else {
        ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
        for (const p of ['Fixed ', 'it.'])
          ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: p } });
        ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } });
      }
      r.end();
    })
    .listen(0);
  const m = ai.anthropic({ url: `http://127.0.0.1:${srv.address().port}/` });
  const d = desk('teh end');
  const r = await ai.agent(m, d, 'fix');
  T(
    'Messages API',
    d.getMarkdown() === 'the end' &&
      r.text === 'Fixed it.' &&
      seen[1].messages[2].content[0].tool_use_id === 't1' &&
      seen[0].tools[0].input_schema.type === 'object',
    JSON.stringify(seen[1]?.messages),
  );
  srv.close();
}
// The Chat Completions format, the way different services speak it
const sse = (reply) =>
  new Promise((f) => {
    const seen = [];
    const srv = http
      .createServer(async (q, r) => {
        let b = '';
        for await (const c of q) b += c;
        const j = JSON.parse(b);
        seen.push({ ...j, path: q.url, key: q.headers.authorization });
        const a = reply(j, seen.length);
        if (a.status) {
          r.writeHead(a.status, { 'content-type': 'application/json' });
          return r.end(JSON.stringify(a.body));
        }
        if (a.whole) {
          r.writeHead(200, { 'content-type': 'application/json' });
          return r.end(JSON.stringify(a.whole));
        }
        r.writeHead(200, { 'content-type': 'text/event-stream' });
        const raw = a.map((d) => `data: ${JSON.stringify({ choices: [d] })}\r\n\r\n`).join('') + 'data: [DONE]\n\n';
        for (let i = 0; i < raw.length; i += 37) {
          r.write(raw.slice(i, i + 37));
          await wait(0);
        }
        r.end();
      })
      .listen(0, () => f({ url: `http://127.0.0.1:${srv.address().port}/v1`, seen, close: () => srv.close() }));
  });
const d1 = (delta, finish_reason = null) => ({ index: 0, delta, finish_reason });
{
  const s = await sse((j) =>
    j.messages.length === 1
      ? [
          d1({ role: 'assistant', content: '' }),
          d1({ tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'replace', arguments: '' } }] }),
          d1({ tool_calls: [{ index: 1, id: 'b', type: 'function', function: { name: 'outline', arguments: '' } }] }),
          d1({ tool_calls: [{ index: 0, function: { arguments: '{"block":0,"old":"teh",' } }] }),
          d1({
            tool_calls: [
              { index: 0, function: { arguments: '"new":"the"}' } },
              { index: 1, function: { arguments: '{}' } },
            ],
          }),
          d1({}, 'tool_calls'),
        ]
      : [d1({ content: 'Fixed ' }), d1({ content: 'it.' }), d1({}, 'stop')],
  );
  const m = ai.openai({ url: s.url, model: 'gpt-x', headers: { authorization: 'Bearer k' } });
  const d = desk('teh end');
  const r = await ai.agent(m, d, 'fix');
  const [q1, q2] = s.seen;
  T(
    'chat completions',
    d.getMarkdown() === 'the end' &&
      r.text === 'Fixed it.' &&
      q1.path === '/v1/chat/completions' &&
      q1.key === 'Bearer k' &&
      q1.tools[0].function.parameters.type === 'object' &&
      q2.messages[1].tool_calls.length === 2 &&
      q2.messages[2].tool_call_id === 'a' &&
      q2.messages[3].tool_call_id === 'b' &&
      q2.messages[2].content === 'Done',
    JSON.stringify(q2?.messages),
  );
  T(
    'signed by the model',
    rc.credits(d).some((x) => x.who === 'ai:gpt-x'),
    JSON.stringify(rc.credits(d)),
  );
  s.close();
}
{
  const s = await sse((j) =>
    j.messages.length === 1
      ? [
          d1(
            {
              role: 'assistant',
              tool_calls: [
                {
                  id: 'g1',
                  type: 'function',
                  extra_content: { google: { thought_signature: 'SIG' } },
                  function: { name: 'replace', arguments: '{"block":0,"old":"teh","new":"the"}' },
                },
                { id: 'g2', type: 'function', function: { name: 'find', arguments: '{"text":"end"}' } },
              ],
            },
            'stop',
          ),
        ]
      : [d1({ content: 'Done.' }, 'stop')],
  );
  const d = desk('teh end');
  await ai.agent(ai.openai({ url: s.url, model: 'gemini-x' }), d, 'fix');
  const m = s.seen[1]?.messages;
  T(
    'calls without an index, and a signature that goes back',
    d.getMarkdown() === 'the end' &&
      m?.[1].tool_calls[0].extra_content.google.thought_signature === 'SIG' &&
      m[1].tool_calls.length === 2 &&
      /1 matches/.test(m[3].content),
    JSON.stringify(m),
  );
  s.close();
}
{
  const s = await sse((j) =>
    j.messages.length === 1
      ? [
          d1({ reasoning_content: 'Let me ' }),
          d1({ reasoning_content: 'look.' }),
          d1(
            { tool_calls: [{ index: 0, id: 'd1', type: 'function', function: { name: 'nothing', arguments: '{}' } }] },
            'tool_calls',
          ),
        ]
      : [d1({ content: '<think>hm' }), d1({ content: ' ok</think>\n\nAll good.' }, 'stop')],
  );
  const heard = [];
  const r = await ai.openai({ url: s.url, model: 'ds' })('x', {
    tools: [{ name: 'one', description: '', execute: () => 1 }],
    onText: (x) => heard.push(x.text),
  });
  const m = s.seen[1].messages;
  T(
    'thinking goes back, and stays out of the text',
    m[1].reasoning_content === 'Let me look.' &&
      /^Error: There is no tool/.test(m[2].content) &&
      r.text === 'All good.' &&
      !heard.some((x) => /think|hm/.test(x)),
    JSON.stringify([m, r, heard]),
  );
  s.close();
}
{
  const s = await sse(() => ({
    whole: { choices: [{ message: { role: 'assistant', content: 'In one piece.' }, finish_reason: 'length' }] },
  }));
  const r = await ai.openai({ url: s.url + '/chat/completions', model: 'x' })('x');
  T(
    'an answer that is not streamed',
    r.text === 'In one piece.' && r.truncated && s.seen[0].path === '/v1/chat/completions',
  );
  s.close();
}
{
  const s = await sse(() => ({ status: 429, body: [{ error: { message: 'Slow down' } }] }));
  const e = await ai
    .openai({ url: s.url, model: 'x' })('x')
    .catch((e) => e);
  T('a refusal', e.message === 'Slow down' && e.code === 'rate_limited');
  s.close();
}
{
  const s = await sse((j, n) => [
    d1({ content: n === 1 ? 'Sure! Here you go: [1,' : '```json\n["The End.", "Of It."]\n```' }, 'stop'),
  ]);
  const d = desk('the end\n\nof it');
  d.doc.select(0, 0, 1, 5);
  d.st = null;
  await ai.edit(ai.openai({ url: s.url, model: 'x' }), d, 'capitals');
  T('asks again for JSON', d.getMarkdown() === 'The End.\n\nOf It.' && s.seen.length === 2, d.getMarkdown());
  s.close();
}
// a function that only knows text
{
  const said = [
    'I will look first. {"tool":"find","input":{"text":"teh"}}',
    { tool: 'replace', input: { block: 0, old: 'teh', new: 'the {best}' } },
    'Fixed one word.',
  ];
  const got = [];
  const m = ai.plain(
    async (p) => {
      got.push(p);
      const s = said[got.length - 1];
      return typeof s === 'string' ? s : JSON.stringify(s);
    },
    { label: 'tiny' },
  );
  const d = desk('teh end');
  const r = await ai.agent(m, d, 'fix');
  T(
    'tools in words',
    d.getMarkdown() === 'the {best} end' &&
      r.text === 'Fixed one word.' &&
      /Result of find:\n1 matches/.test(got[1]) &&
      got.length === 3,
    JSON.stringify([d.getMarkdown(), r, got[1]]),
  );
}
{
  const d = desk('');
  await ai.write(
    ai.plain(async function* () {
      for (const c of '```markdown\n# Hi\n\nA **bold** word\n```'.match(/[\s\S]{1,3}/g)) {
        await wait(1);
        yield c;
      }
    }),
    d,
    'x',
  );
  T('an answer in a code block', d.getMarkdown() === '# Hi\n\nA **bold** word', d.getMarkdown());
}
// several models on one page, and side by side
{
  const one = (n) =>
    Object.assign(
      say((p) =>
        p.startsWith('Plan')
          ? [1, 2, 3].map((i) => ({ title: 'S' + i, covers: 'x' }))
          : p.startsWith('Rewrite a text')
            ? `"${n} says"`
            : 'By ' + n + '.',
      ),
      { label: n },
    );
  const d = desk('# R');
  await rc.team([one('a'), one('b')], d, 'r', { writers: 3 });
  T(
    'two models share a page',
    d.getMarkdown() === '# R\n\n## S1\n\nBy a.\n\n## S2\n\nBy b.\n\n## S3\n\nBy a.' &&
      rc.credits(d).filter((x) => /^ai:[ab]$/.test(x.who)).length === 2,
    d.getMarkdown(),
  );
  const e = desk('hello');
  e.doc.select(0, 0, 0, 5);
  e.st = null;
  const l = await rc.branches([one('a'), one('b')], e, 'Rewrite');
  T(
    'two models side by side',
    l.map((x) => x.style + '=' + x.getMarkdown()).join() === 'a=a says,b=b says',
    l.map((x) => x.getMarkdown()).join(),
  );
}
// the Vercel AI SDK, when it is there
{
  const kit = await import('ai').catch(() => null);
  const mock = kit && (await import('ai/test'));
  if (kit) {
    let n = 0;
    const usage = {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    };
    const M = mock.MockLanguageModelV4 ?? mock.MockLanguageModelV3;
    const m = new M({
      modelId: 'mock-1',
      doStream: async () => ({
        stream: kit.simulateReadableStream({
          chunks:
            n++ === 0
              ? [
                  { type: 'stream-start', warnings: [] },
                  {
                    type: 'tool-call',
                    toolCallId: 't',
                    toolName: 'replace',
                    input: '{"block":0,"old":"teh","new":"the"}',
                  },
                  { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'x' }, usage },
                ]
              : [
                  { type: 'stream-start', warnings: [] },
                  { type: 'text-start', id: '1' },
                  { type: 'text-delta', id: '1', delta: 'Fixed ' },
                  { type: 'text-delta', id: '1', delta: 'it.' },
                  { type: 'text-end', id: '1' },
                  { type: 'finish', finishReason: { unified: 'stop', raw: 'x' }, usage },
                ],
        }),
      }),
    });
    const d = desk('teh end');
    const r = await ai.agent(ai.sdk({ ai: kit, model: m }), d, 'fix');
    T(
      'AI SDK',
      d.getMarkdown() === 'the end' && r.text === 'Fixed it.' && rc.credits(d).some((x) => x.who === 'ai:mock-1'),
      JSON.stringify([d.getMarkdown(), r]),
    );
  } else console.log('no AI SDK here');
}
console.log('ai ok', ok, 'bad', bad);
process.exit(bad ? 1 : 0);
