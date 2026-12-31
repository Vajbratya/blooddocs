/** A list to choose from, in the page's own style. It has `value`, `disabled` and `onchange` like a
 *  native select, and the same keys: arrows, Home, End, Enter, Escape and the first letters. */
export function choice(props, options) {
  const el = document.createElement('button');
  const text = document.createElement('span');
  let list = null;
  let value = options.find((o) => o[2])?.[0] ?? options[0][0];
  let typed = '';
  let clear;
  const { onchange, ...more } = props;
  el.type = 'button';
  for (const k in more) el.setAttribute(k, more[k]);
  el.classList.add('choice');
  el.setAttribute('aria-haspopup', 'listbox');
  el.setAttribute('aria-expanded', 'false');
  // The button is as wide as the longest name, so nothing beside it moves.
  const all = document.createElement('span');
  all.className = 'choice-all';
  all.ariaHidden = 'true';
  all.append(...options.map(([, name]) => Object.assign(document.createElement('span'), { textContent: name })));
  el.append(text, all);
  const say = () => (text.textContent = options.find((o) => String(o[0]) === String(value))?.[1] ?? '');
  Object.defineProperty(el, 'value', {
    get: () => value,
    set: (v) => {
      if (String(v) === String(value)) return;
      value = v;
      say();
    },
  });
  const close = (back) => {
    if (!list) return;
    list.remove();
    list = null;
    el.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', off, true);
    if (back) el.focus({ focusVisible: false });
  };
  const off = (e) => {
    if (!list.contains(e.target) && !el.contains(e.target)) close();
  };
  const take = (v) => {
    const same = String(v) === String(value);
    close(true);
    el.value = v;
    if (!same) onchange?.();
  };
  const open = () => {
    list = document.createElement('div');
    list.className = 'menu choices';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', el.getAttribute('aria-label') ?? '');
    for (const [v, name] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(v) === String(value));
      b.textContent = name;
      b.onclick = () => take(v);
      b.onpointermove = () => b.focus({ preventScroll: true, focusVisible: false });
      list.append(b);
    }
    (el.closest('dialog') ?? document.body).append(list);
    el.setAttribute('aria-expanded', 'true');
    const r = el.getBoundingClientRect();
    const down = r.bottom + 6 + list.offsetHeight <= innerHeight - 8;
    list.style.minWidth = r.width + 'px';
    list.style.left = Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8)) + 'px';
    list.style.top = (down ? r.bottom + 6 : Math.max(8, r.top - list.offsetHeight - 6)) + 'px';
    (list.querySelector('[aria-selected=true]') ?? list.firstChild).focus({ focusVisible: false });
    document.addEventListener('pointerdown', off, true);
    list.addEventListener('focusout', (e) => {
      if (list && e.relatedTarget && !list.contains(e.relatedTarget)) close();
    });
    list.addEventListener('keydown', (e) => {
      const l = [...list.children];
      const i = l.indexOf(document.activeElement);
      const to = { ArrowDown: Math.min(i + 1, l.length - 1), ArrowUp: Math.max(i - 1, 0), Home: 0, End: l.length - 1 };
      if (e.key in to) l[to[e.key]].focus();
      else if (e.key === 'Escape' || e.key === 'Tab') close(true);
      else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) {
        clearTimeout(clear);
        clear = setTimeout(() => (typed = ''), 700);
        typed += e.key.toLowerCase();
        l.find((b) => b.textContent.toLowerCase().startsWith(typed))?.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });
  };
  el.addEventListener('click', () => (list ? close(true) : open()));
  el.addEventListener('keydown', (e) => {
    if (list || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    open();
  });
  say();
  return el;
}
