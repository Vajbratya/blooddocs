/** Connects an editor to `server.js`, or to any server that passes messages on. It comes back by
 *  itself after a lost connection, and what was written meanwhile goes out then. */
const HAVE = 1;
const OPS = 2;
const HERE = 3;
const frame = (kind, bytes) => {
  const b = new Uint8Array(bytes.length + 1);
  b[0] = kind;
  b.set(bytes, 1);
  return b;
};
const nums = (a) => new Uint8Array(Uint32Array.from(a).buffer);
const enc = new TextEncoder();
const dec = new TextDecoder();

export function sync(editor, url, { name = '', color = '' } = {}) {
  let ws = null;
  let wait = 300;
  let shut = false;
  let queued = false;
  const me = Math.random().toString(36).slice(2);
  const send = (kind, bytes) => {
    if (ws?.readyState === 1) ws.send(frame(kind, bytes));
  };
  const here = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      if (!editor.gone) send(HERE, enc.encode(JSON.stringify({ id: me, name, color, pin: editor.doc.pin() })));
    }, 60);
  };
  const open = () => {
    if (shut) return;
    ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      wait = 300;
      send(HAVE, nums(editor.doc.have()));
      here();
      editor.emit('online', true);
    };
    ws.onmessage = ({ data }) => {
      const b = new Uint8Array(data);
      const body = b.slice(1);
      if (b[0] === OPS) {
        if (editor.receive(body) === 2) send(HAVE, nums(editor.doc.have()));
      } else if (b[0] === HAVE) {
        const m = editor.doc.missing([...new Uint32Array(body.buffer)]);
        if (m.length) send(OPS, m);
      } else if (b[0] === HERE) {
        let p = null;
        try {
          p = JSON.parse(dec.decode(body));
        } catch {}
        if (p && p.id !== me && typeof p.id === 'string') editor.peer(p.id, Array.isArray(p.pin) ? p : null);
      }
    };
    ws.onclose = () => {
      for (const k of [...editor.peers.keys()]) editor.peer(k, null);
      editor.emit('online', false);
      if (!shut) setTimeout(open, (wait = Math.min(wait * 2, 15000)));
    };
  };
  const a = editor.on('ops', (b) => send(OPS, b));
  const b = editor.on('select', here);
  const c = editor.on('destroy', () => stop());
  const stop = () => {
    shut = true;
    for (const off of [a, b, c]) off();
    send(HERE, enc.encode(JSON.stringify({ id: me })));
    ws?.close();
  };
  open();
  return stop;
}
