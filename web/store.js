/** Keeps pages. In the artifact's database when there is one, so that everyone who opens the page
 *  sees the same text, and in this browser always. What is stored is edits, never a finished
 *  document: two people who save at the same moment both keep their work. */

export const b64 = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
  return btoa(s);
};
export const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const local = {
  get(k) {
    try {
      return localStorage.getItem('paragore.' + k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      v === null ? localStorage.removeItem('paragore.' + k) : localStorage.setItem('paragore.' + k, v);
      return true;
    } catch {
      return false;
    }
  },
  keys() {
    try {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith('paragore.'))
        .map((k) => k.slice('paragore.'.length));
    } catch {
      return [];
    }
  },
};
// Pages that were saved under the earlier names of the editor.
try {
  for (const k of Object.keys(localStorage)) {
    const [, rest] = /^(?:rubric|blooddocs)\.(.*)/s.exec(k) ?? [];
    if (rest === undefined) continue;
    localStorage.setItem('paragore.' + rest, localStorage.getItem(k));
    localStorage.removeItem(k);
  }
} catch {}
const rnd = () => Math.random().toString(36).slice(2, 10);
/** A database document holds 256 KB, and base64 text is a third longer than its bytes. */
const PART = 170000;
const above = (have, base) => {
  const b = new Map();
  for (let i = 0; i < base.length; i += 2) b.set(base[i], base[i + 1]);
  for (let i = 0; i < have.length; i += 2) if ((b.get(have[i]) ?? 0) < have[i + 1]) return true;
  return false;
};
const join = (x, y) => {
  const b = new Map();
  for (const a of [x, y]) for (let i = 0; i < a.length; i += 2) b.set(a[i], Math.max(b.get(a[i]) ?? 0, a[i + 1]));
  return [...b].flat();
};

export class Store {
  constructor() {
    this.db = null;
    this.writes = null;
    this.pages = new Map(Object.entries(JSON.parse(local.get('pages') ?? '{}')));
    this.tell = () => {};
    this.list = () => {};
  }
  /** `db` is the artifact's database, `writes` is whether this person may change shared data. */
  connect(db, writes, uid) {
    Object.assign(this, { db, writes, uid });
    db.collection('docs').onSnapshot(
      (q) => {
        for (const c of q.docChanges()) {
          if (c.type === 'removed') {
            this.pages.delete(c.doc.id);
            if (this.page?.id === c.doc.id) {
              this.page.dead = true;
              this.page.save();
            }
          } else {
            const d = c.doc.data();
            if (typeof d.title === 'string')
              this.pages.set(c.doc.id, { title: d.title.slice(0, 120), at: +d.at || 0, shared: true });
          }
        }
        this.list();
      },
      () => {},
    );
    this.page?.join();
  }
  /** Starts keeping `ed`, whose document holds only what `base` says it had when it was made. */
  open(id, ed, base) {
    this.close();
    const p = (this.page = new Page(this, id, ed, base));
    if (this.db) p.join();
    return p;
  }
  close() {
    this.page?.stop();
    this.page = null;
  }
  saved(id) {
    const s = local.get('ops.' + id);
    return s ? un64(s) : null;
  }
  note(id, title) {
    const old = this.pages.get(id);
    if (old?.title === title) return;
    this.pages.set(id, { ...old, title, at: Date.now() });
    local.set(
      'pages',
      JSON.stringify(Object.fromEntries([...this.pages].filter(([k, x]) => !x.shared || local.get('ops.' + k)))),
    );
    if (this.db && this.writes !== false && !(this.page?.id === id && this.page.dead))
      this.db
        .doc('docs/' + id)
        .set({ title, at: Date.now(), by: this.uid ?? null })
        .catch(() => {});
    this.list();
  }
  async remove(id) {
    if (this.page?.id === id) this.close();
    this.pages.delete(id);
    local.set('ops.' + id, null);
    local.set('pages', JSON.stringify(Object.fromEntries(this.pages)));
    this.list();
    if (!this.db || this.writes === false) return;
    const q = await this.db.collection(`docs/${id}/ops`).get();
    for (const d of q.docs) await this.db.doc(`docs/${id}/ops/${d.id}`).delete();
    await this.db.doc('docs/' + id).delete();
  }
}

class Page {
  constructor(store, id, ed, base) {
    Object.assign(this, { store, id, ed, base });
    /** What the database holds, as [author, count, ...]. */
    this.has = base;
    this.seen = new Map();
    this.off = ed.on('save', () => this.save());
  }
  stop() {
    clearTimeout(this.t);
    this.off();
    this.un?.();
    this.over = true;
    this.keep();
    if (this.ready && !this.busy) this.push();
  }
  /** Follows the database: what is there now, and what others save later. */
  join() {
    const { db } = this.store;
    const slow = setTimeout(
      () => this.store.tell('Saved in this browser. The shared copy is not answering yet.'),
      10000,
    );
    this.un = db.collection(`docs/${this.id}/ops`).onSnapshot(
      (q) => {
        for (const c of q.docChanges())
          if (c.type === 'removed') this.seen.delete(c.doc.id);
          else this.seen.set(c.doc.id, c.doc.data());
        this.take(
          q
            .docChanges()
            .filter((c) => c.type !== 'removed')
            .map((c) => c.doc.data().rec),
        );
        if (q.metadata.fromCache) return;
        clearTimeout(slow);
        if (this.ready) return;
        this.ready = true;
        this.save();
        if (new Set([...this.seen.values()].map((x) => x.rec)).size > 30) this.fold();
      },
      () => {
        clearTimeout(slow);
        this.un = null;
        this.ready = false;
        this.store.tell('Saved in this browser');
      },
    );
  }
  whole(rec) {
    const parts = [...this.seen.values()]
      .filter((x) => x.rec === rec && typeof x.b === 'string')
      .sort((a, b) => a.i - b.i);
    const last = parts[parts.length - 1];
    if (!last || parts.length < last.n || parts.some((x) => x.at !== last.at)) return null;
    return {
      b: parts
        .slice(0, last.n)
        .map((x) => x.b)
        .join(''),
      have: last.have,
    };
  }
  take(recs) {
    let left = [...new Set([...recs, ...(this.wait ?? [])])].filter((r) => r !== this.rec);
    for (let again = true; again && left.length;) {
      again = false;
      left = left.filter((r) => {
        const w = this.whole(r);
        if (!w) return true;
        let code = 1;
        try {
          code = this.ed.receive(un64(w.b));
        } catch {}
        if (code === 2) return true;
        if (code === 0 && Array.isArray(w.have))
          this.has = join(
            this.has,
            w.have.filter((x) => Number.isInteger(x) && x >= 0),
          );
        again = true;
        return false;
      });
    }
    this.wait = left;
  }
  keep() {
    const { doc } = this.ed;
    if (!above(doc.have(), this.base)) return;
    // Another tab may have stored words that never got here.
    const there = local.get('ops.' + this.id);
    if (there && there !== this.wrote) this.ed.receive(un64(there));
    const s = b64(doc.missing(this.base));
    this.fits = s.length < 2.4e6 && local.set('ops.' + this.id, s);
    if (this.fits) this.wrote = s;
  }
  save() {
    if (this.over) return;
    this.keep();
    if (!above(this.ed.doc.have(), this.base)) return void this.store.tell('');
    if (!this.store.db || !this.ready)
      return void this.store.tell(
        this.fits === false ? 'Too long to keep in this browser. Download a copy.' : 'Saved in this browser',
      );
    const have = this.ed.doc.have();
    if (!above(have, this.has)) return void this.store.tell('Saved');
    if (this.dead) return void this.store.tell('Someone deleted the shared page. Your copy is in this browser.');
    if (this.store.writes === false)
      return void this.store.tell('Saved in this browser. You can view the shared copy but not change it.');
    clearTimeout(this.t);
    // Other people save their own words. Do it for them only when they have not after a while.
    const mine = this.ed.doc.author;
    const of = (a) => {
      for (let i = 0; i < a.length; i += 2) if (a[i] === mine) return a[i + 1];
      return 0;
    };
    const own = of(have) > of(this.has) || this.ours;
    if (own) this.store.tell('Saving');
    this.t = setTimeout(() => this.push(), own ? 1200 : 9000);
  }
  async push() {
    if (this.busy) return void (this.more = true);
    const { db } = this.store;
    const { doc } = this.ed;
    const have = doc.have();
    if (!db || this.dead || this.store.writes === false) return;
    if (!above(have, this.has)) return void (this.over || this.store.tell('Saved'));
    this.busy = true;
    this.ours = false;
    this.rec ??= rnd();
    this.from ??= this.has;
    try {
      const n = await this.write(this.rec, doc.missing(this.from), have);
      this.has = join(this.has, have);
      // A new record from here on, so that no save has to send more than a page or two.
      if (n > 1 || this.big > PART * 0.6) this.rec = this.from = null;
      if (!this.over) this.store.tell('Saved');
    } catch (e) {
      if (e?.code === 'invalid_argument') this.store.writes = false;
      this.store.tell(
        e?.code === 'quota_exceeded' ? 'The shared storage is full. Saved in this browser.' : 'Saved in this browser',
      );
    }
    this.busy = false;
    if (this.more) {
      this.more = false;
      this.save();
    }
  }
  async write(rec, bytes, have) {
    const s = b64(bytes);
    const at = Date.now();
    this.big = s.length;
    const n = Math.ceil(s.length / PART);
    for (let i = 0; i < n; i++)
      await this.store.db
        .doc(`docs/${this.id}/ops/${rec}-${i}`)
        .set({ rec, i, n, at, have, b: s.slice(i * PART, i * PART + PART) });
    return n;
  }
  /** Writes one record in place of many. What someone saves meanwhile is not touched. */
  async fold() {
    if (this.store.writes === false || this.wait?.length) return;
    const old = [...this.seen.keys()];
    const have = this.ed.doc.have();
    const rec = 'all-' + rnd();
    try {
      await this.write(rec, this.ed.doc.missing(this.base), have);
      for (const k of old)
        if (!above(this.seen.get(k)?.have ?? [], have)) await this.store.db.doc(`docs/${this.id}/ops/${k}`).delete();
    } catch {}
  }
}
