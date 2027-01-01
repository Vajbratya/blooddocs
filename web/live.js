import { b64, un64 } from './store.js';

/** Live editing through a channel that carries small messages: the artifact's room on claude.ai, or
 *  other tabs of the same browser when the page runs anywhere else. */
export const live = {
  io: null,
  /** `ed` is the editor to keep in step, `key` names its page, `me` goes to the others. */
  start(ed, key, me, tell) {
    this.stop();
    Object.assign(this, { ed, key, me, tell });
    if (!this.io) return;
    this.parts = new Map();
    const stop = ed.on('ops', () => this.later());
    this.from = ed.doc.state().versions;
    ed.sent = this.from;
    const sel = ed.on('select', () => this.here());
    this.off = () => {
      stop();
      sel();
    };
    this.hello();
    this.here();
  },
  stop() {
    this.off?.();
    this.off = null;
    if (this.io) this.io.presence({ pin: null, k: null });
  },
  here() {
    const { x, y, ...me } = this.me();
    const s = JSON.stringify([this.key, this.ed.doc.pin(), me]);
    if (s === this.said) return;
    this.said = s;
    this.io.presence({ k: this.key, pin: this.ed.doc.pin(), ...me });
  },
  hello() {
    this.io?.emit('hello', { k: this.key, have: this.ed.doc.have().slice(0, 700) });
  },
  later() {
    this.t ??= setTimeout(() => {
      this.t = null;
      this.flush();
    }, 90);
  },
  flush(from = this.from) {
    if (!this.off) return;
    const n = this.ed.doc.state().versions;
    if (n <= from) return;
    // A merge also carries the branch's edits, and a model writes as an author of its own.
    this.send(this.ed.doc.since(Math.min(from, this.from)));
    this.from = n;
  },
  send(bytes, to) {
    const s = b64(bytes);
    const id = Math.random().toString(36).slice(2, 8);
    const n = Math.ceil(s.length / 3400);
    // A room takes small messages only. What does not fit reaches the others through the database.
    if (n > 300 && !this.io.roomy) return;
    const k = this.key;
    for (let i = 0; i < n; i++)
      setTimeout(
        () => this.io.emit('ops', { k, to, id, i, n, b: s.slice(i * 3400, i * 3400 + 3400) }),
        this.io.roomy ? 0 : i * 40,
      );
  },
  heard(topic, m) {
    if (!this.off || m.sameTab || m.data?.k !== this.key) return;
    const d = m.data;
    const { ed } = this;
    if (topic === 'hello' && Array.isArray(d.have)) {
      const have = d.have.filter((x) => Number.isInteger(x) && x >= 0);
      const mine = new Map();
      const a = ed.doc.have();
      for (let i = 0; i < a.length; i += 2) mine.set(a[i], a[i + 1]);
      let more = false;
      let less = false;
      const theirs = new Map();
      for (let i = 0; i + 1 < have.length; i += 2) {
        theirs.set(have[i], have[i + 1]);
        if ((mine.get(have[i]) ?? 0) < have[i + 1]) less = true;
      }
      for (const [g, n] of mine) if ((theirs.get(g) ?? 0) < n) more = true;
      if (more) this.send(ed.doc.missing(have), m.peer);
      if (less) setTimeout(() => this.hello(), 150 + Math.random() * 200);
      return;
    }
    if (
      topic !== 'ops' ||
      (d.to && d.to !== this.io.me()) ||
      typeof d.b !== 'string' ||
      !(d.i >= 0 && d.i < d.n && d.n < 30000)
    )
      return;
    const key = m.peer + d.id;
    const p = this.parts.get(key) ?? Object.assign([], { got: 0 });
    if (p[d.i] !== undefined) return;
    p[d.i] = d.b;
    this.parts.set(key, p);
    if (++p.got < d.n) return;
    this.parts.delete(key);
    let bytes;
    try {
      bytes = un64(p.join(''));
    } catch {
      return;
    }
    this.flush();
    const code = ed.receive(bytes);
    this.from = ed.doc.state().versions;
    if (code === 2 && !this.asked)
      this.asked = setTimeout(() => {
        this.asked = null;
        this.hello();
      }, 400);
  },
  /** Everyone else who has the page open. */
  peers(list) {
    this.all = list.filter((p) => !p.sameTab);
    this.draw();
  },
  draw() {
    if (!this.ed) return;
    const seen = new Set();
    for (const p of this.off ? (this.all ?? []) : []) {
      const x = p.presence;
      if (x?.k !== this.key || !Array.isArray(x.pin) || x.pin.length !== 4 || !x.pin.every(Number.isInteger)) continue;
      seen.add(p.peer);
      this.ed.peer('net:' + p.peer, { pin: x.pin, ...this.tell(p) });
    }
    for (const k of [...this.ed.peers.keys()]) if (k.startsWith('net:') && !seen.has(k.slice(4))) this.ed.peer(k, null);
    this.tell(null);
  },
  /** Finds the channel. `begin` runs when messages can flow. */
  async connect(begin) {
    const room = await window.claude?.use?.('room').catch(() => null);
    if (!room) {
      if (window.claude?.use || !('BroadcastChannel' in window)) return;
      this.io = tabs(this);
      return begin();
    }
    const quiet = (p) => p?.catch?.(() => {});
    this.io = {
      me: () => room.peers().find((p) => p.sameTab)?.peer,
      emit: (t, d) => quiet(room.emit(t, d)),
      presence: (p) => quiet(room.presence(p)),
    };
    for (const t of ['hello', 'ops'])
      room.on(
        t,
        (m) => this.heard(t, m),
        () => {},
      );
    room.onPeers(
      ({ peers, joined }) => {
        this.peers(peers);
        if (this.off && joined.some((p) => !p.sameTab)) this.flush();
      },
      () => {},
    );
    let first = true;
    room.onConnection(
      (c) => {
        if (!c) return;
        if (first) begin();
        else if (this.off) this.hello();
        first = false;
      },
      () => {},
    );
  },
};
const tabs = (net) => {
  const ch = new BroadcastChannel('blooddocs');
  const id = Math.random().toString(36).slice(2, 10);
  const all = new Map();
  let state = {};
  const tell = () => net.peers([...all.values()]);
  ch.onmessage = ({ data: m }) => {
    if (m.t === 'p') {
      const isNew = !all.has(m.id);
      all.set(m.id, { peer: m.id, isMe: true, sameTab: false, presence: m.d });
      if (isNew) ch.postMessage({ t: 'p', id, d: state });
      tell();
    } else if (m.t === 'bye') {
      all.delete(m.id);
      tell();
    } else net.heard(m.t, { peer: m.id, data: m.d, sameTab: false });
  };
  addEventListener('pagehide', () => ch.postMessage({ t: 'bye', id }));
  return {
    roomy: true,
    me: () => id,
    emit: (t, d) => ch.postMessage({ t, id, d }),
    presence: (p) => {
      state = { ...state, ...p };
      ch.postMessage({ t: 'p', id, d: state });
    },
  };
};
