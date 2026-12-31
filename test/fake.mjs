// A stand-in for the claude.ai runtime, for tests only. Pages of one browser context share a room
// and a database. `?u=ana` says who is looking, `?view` is someone who may not write.
export const fake = () => {
  const q = new URLSearchParams(location.search);
  const uid = q.get('u') || 'ana';
  const names = { ana: 'Ana Lima', bia: 'Bia Reis', caio: 'Caio Melo' };
  const ch = new BroadcastChannel('fake');
  const id = Math.random().toString(36).slice(2, 12);
  // room
  const H = {},
    P = new Map();
  let mine = {},
    cb = [];
  const all = () => [
    { peer: id, sameTab: true, isMe: true, presence: mine },
    ...[...P].map(([peer, x]) => ({ peer, presence: x.p, sameTab: false, isMe: x.u === uid })),
  ];
  const tell = (joined = []) => cb.forEach((f) => f({ peers: all(), joined, left: [], updated: [] }));
  const room = {
    peers: all,
    emit: async (t, d) => {
      if (JSON.stringify(d).length > 4096) throw new Error('too big');
      ch.postMessage({ id, t, d });
    },
    on: (t, f) => {
      (H[t] ??= []).push(f);
    },
    presence: async (p) => {
      if (JSON.stringify(p).length > 4096) throw new Error('too big');
      Object.assign(mine, p);
      ch.postMessage({ id, u: uid, p: mine });
    },
    onPeers: (f) => {
      cb.push(f);
      setTimeout(tell, 5);
    },
    onConnection: (f) => setTimeout(() => f(true), 20),
  };
  // database
  // One key for each document, so that two tabs that save at once cannot undo each other here.
  // The messages between tabs carry the value too: Firefox can show another tab an old one for a while.
  const late = new Map();
  const D = () =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter((k) => k.startsWith('fdb:'))
        .sort()
        .map((k) => [k.slice(4), JSON.parse(localStorage.getItem(k) ?? 'null')])
        .concat([...late])
        .filter((x) => x[1]),
    );
  window.fakeDb = () => JSON.stringify(D());
  const subs = [];
  let writes = 0;
  const seg = (p, odd) => {
    const n = p.split('/').length;
    if (n % 2 !== (odd ? 1 : 0)) throw new TypeError('bad path ' + p);
    return p;
  };
  const put = (p, v) => {
    if (q.has('view')) return Promise.reject({ code: 'invalid_argument', message: 'no' });
    if (v && JSON.stringify(v).length > 262144) return Promise.reject({ code: 'invalid_argument', message: 'too big' });
    if (v) localStorage.setItem('fdb:' + p, JSON.stringify(v));
    else localStorage.removeItem('fdb:' + p);
    writes++;
    late.delete(p);
    ch.postMessage({ db: [p, v] });
    poke();
    return Promise.resolve();
  };
  const snap = (p, v) => ({
    id: p.split('/').pop(),
    exists: v !== undefined,
    data: () => v && structuredClone(v),
    metadata: { fromCache: false },
  });
  const inside = (c) =>
    Object.entries(D()).filter(([p]) => p.startsWith(c + '/') && p.split('/').length === c.split('/').length + 1);
  const poke = () => subs.forEach((f) => f());
  const col = (c) => ({
    path: seg(c, true),
    doc: (x = Math.random().toString(36).slice(2)) => doc(c + '/' + x),
    get: async () => ({
      docs: inside(c).map(([p, v]) => snap(p, v)),
      docChanges: () => [],
      metadata: { fromCache: false },
    }),
    onSnapshot: (f) => {
      const had = new Map();
      const go = () => {
        const now = inside(c);
        const ch = [];
        for (const [p, v] of now) {
          const s = JSON.stringify(v);
          if (had.get(p) !== s) {
            ch.push({ type: had.has(p) ? 'modified' : 'added', doc: snap(p, v) });
            had.set(p, s);
          }
        }
        const keys = new Set(now.map((x) => x[0]));
        for (const p of [...had.keys()])
          if (!keys.has(p)) {
            had.delete(p);
            ch.push({ type: 'removed', doc: snap(p, {}) });
          }
        if (ch.length || !go.once) {
          go.once = 1;
          f({ docs: now.map(([p, v]) => snap(p, v)), docChanges: () => ch, metadata: { fromCache: false } });
        }
      };
      subs.push(go);
      setTimeout(go, 30);
      return () => subs.splice(subs.indexOf(go), 1);
    },
  });
  const doc = (p) => ({
    path: seg(p, false),
    id: p.split('/').pop(),
    set: (v) => put(p, v),
    delete: () => put(p, null),
    get: async () => snap(p, D()[p]),
  });
  const db = { collection: col, doc };
  const user = {
    id: async () => uid,
    can: async () => !q.has('view'),
    profiles: async (l) => Object.fromEntries(l.map((x) => [x, { name: names[x] || '' }])),
    search: async (s) =>
      Object.entries(names)
        .filter(([, n]) => n.toLowerCase().includes(s.toLowerCase()))
        .map(([id, name]) => ({ id, name })),
  };
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const sample = async (input, o = {}) => {
    window.asked = input;
    let text = '';
    for (const c of (window.answer || 'Plain answer.').match(/[\s\S]{1,7}/g)) {
      if (o.signal?.aborted) throw Object.assign(new Error('stopped'), { code: 'aborted' });
      await wait(window.pace ?? 8);
      text += c;
      o.onText?.({ text, delta: c });
    }
    return { text, truncated: false };
  };
  // A scripted model: `window.plan` holds the tool calls, and `window.did` what each one answered.
  const plain = sample;
  const polish = (x) =>
    x.replace('several models', 'crimson models').replace('Click anywhere and write.', 'Click and write, please.');
  const withTools = async (input, o = {}) => {
    if (/^Rewrite a text/.test(input)) return { text: polish(input.split('The text:\n')[1]), truncated: false };
    if (!o.tools) return plain(input, o);
    window.asked = input;
    window.did = [];
    for (const [n, a] of window.plan ?? []) {
      await wait(15);
      const t = o.tools.find((x) => x.name === n);
      try {
        window.did.push(await t.execute(typeof a === 'function' ? a(window.did) : a));
      } catch (e) {
        window.did.push('ERROR ' + e.message);
      }
    }
    return { text: window.answer, truncated: false };
  };
  sample.json = async (s) => {
    if (s.startsWith('Plan')) return Array.from({ length: 4 }, (_, i) => ({ title: 'Part ' + (i + 1), covers: 'x' }));
    if (s.startsWith('Translate')) {
      await wait(20);
      return JSON.parse(s.slice(s.lastIndexOf('\n\n') + 2)).map((x) => x.toUpperCase());
    }
    const a = JSON.parse(s.slice(s.lastIndexOf('\n\n') + 2));
    return a.map(polish);
  };
  const saved = [];
  const downloads = {
    save: async (x) => {
      saved.push(x);
      return { status: 'saved' };
    },
  };
  window.savedFiles = saved;
  const assets = {
    upload: async (b) => ({ id: 'pic1', url: '/web/app.css?pic', sizeBytes: b.size, contentType: b.type }),
  };
  const V = {};
  const dictation = {
    start: async () => V.onState?.({ state: 'listening' }),
    stop: async () => V.onState?.({ state: 'idle', reason: 'stopped' }),
    onPartial: (f) => (V.onPartial = f),
    onFinal: (f) => (V.onFinal = f),
    onState: (f) => (V.onState = f),
  };
  window.voice = V;
  ch.onmessage = ({ data: m }) => {
    if (m.db) {
      late.set(...m.db);
      return poke();
    }
    if (m.p) {
      const j = !P.has(m.id);
      P.set(m.id, m);
      if (j) ch.postMessage({ id, u: uid, p: mine });
      tell(j ? [{ peer: m.id, sameTab: false }] : []);
    } else (H[m.t] ?? []).forEach((f) => f({ topic: m.t, data: m.d, peer: m.id, sameTab: false }));
  };
  setTimeout(() => ch.postMessage({ id, u: uid, p: mine }), 30);
  withTools.json = sample.json;
  const have = { room, db, user, sample: withTools, downloads, assets, dictation };
  const off = (q.get('off') || '').split(',');
  window.claude = { use: async (n) => (off.includes(n) ? null : (have[n] ?? null)) };
  window.fakeWrites = () => writes;
};
