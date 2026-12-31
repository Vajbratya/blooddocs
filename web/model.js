import { anthropic, openai } from './ai.js';
import { local } from './store.js';

/** Which model answers. On claude.ai the page has one. `node server.js` can bring one. Anywhere else
 *  the reader gives an address, and this browser talks to it directly. */
export const SERVICES = [
  ['Ollama, on this computer', 'http://localhost:11434/v1'],
  ['LM Studio, on this computer', 'http://localhost:1234/v1'],
  ['OpenAI', 'https://api.openai.com/v1'],
  ['Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'],
  ['Anthropic Claude', 'https://api.anthropic.com/v1/messages'],
  ['OpenRouter', 'https://openrouter.ai/api/v1'],
  ['Vercel AI Gateway', 'https://ai-gateway.vercel.sh/v1'],
  ['Groq', 'https://api.groq.com/openai/v1'],
  ['Mistral', 'https://api.mistral.ai/v1'],
  ['DeepSeek', 'https://api.deepseek.com/v1'],
  ['xAI', 'https://api.x.ai/v1'],
];
const messages = (url) => /\/messages$/.test(url);
const headers = ({ url, key }) =>
  !key
    ? {}
    : messages(url)
      ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
      : { authorization: 'Bearer ' + key };

export const make = (m) => (messages(m.url) ? anthropic : openai)({ url: m.url, model: m.model, headers: headers(m) });
export const saved = () => {
  try {
    const m = JSON.parse(local.get('model'));
    return m?.url && m.model ? m : null;
  } catch {
    return null;
  }
};
/** The names of the models at an address, or an empty list when it does not say. */
export const names = async (m) => {
  try {
    const r = await fetch(m.url.replace(/\/(messages)?$/, '') + '/models', {
      headers: headers(m),
      signal: AbortSignal.timeout(6000),
    });
    return (await r.json()).data.map((x) => String(x.id)).sort();
  } catch {
    return [];
  }
};

/** Asks for a model. `use` gets it, or null when the reader takes it away. */
export function choose(h, use) {
  const was = saved();
  const field = (label, o, ...more) => {
    const i = h('input', { autocomplete: 'off', spellcheck: false, ...o });
    return [i, h('label', {}, label, i, ...more)];
  };
  const list = h('datalist', { id: 'model-names' });
  let asked = was?.url ?? '';
  const other = h('option', { value: '' }, 'Another service');
  const where = h(
    'select',
    {
      'aria-label': 'Service',
      onchange: () => {
        asked = url.value = where.value;
        key.value = '';
        model.value = '';
        look();
        (where.value ? (/localhost/.test(where.value) ? model : key) : url).focus();
      },
    },
    ...SERVICES.map(([n, u]) => h('option', { value: u }, n)),
    other,
  );
  const [url, urlL] = field('Address', {
    type: 'url',
    required: true,
    value: was?.url ?? '',
    onchange: () => {
      // A key belongs to one service.
      if (url.value !== asked) key.value = '';
      asked = url.value;
      pick();
      look();
    },
  });
  const [key, keyL] = field('Key', {
    type: 'password',
    value: was?.key ?? '',
    placeholder: 'Not needed for one on this computer',
    onchange: () => look(),
  });
  const [model, modelL] = field(
    'Model',
    { type: 'text', required: true, value: was?.model ?? '', list: 'model-names' },
    list,
  );
  const pick = () => {
    where.value = SERVICES.some((s) => s[1] === url.value) ? url.value : '';
  };
  const now = () => ({ url: url.value.trim().replace(/\/$/, ''), key: key.value.trim(), model: model.value.trim() });
  const look = async () => {
    const l = await names(now());
    list.replaceChildren(...l.slice(0, 500).map((value) => h('option', { value })));
    model.placeholder = l.length ? l[0] : '';
  };
  const say = h('p', { role: 'status' });
  const go = h('button', { className: 'go main' }, 'Use this model');
  const box = h(
    'dialog',
    { id: 'model', onclose: () => box.remove() },
    h(
      'form',
      {
        onsubmit: async (e) => {
          e.preventDefault();
          const m = now();
          go.disabled = true;
          say.textContent = 'Asking it to answer';
          try {
            const { text } = await make(m)('Answer with the word: ready', { signal: AbortSignal.timeout(60000) });
            if (!text.trim()) throw new Error('It answered with nothing');
            local.set('model', JSON.stringify(m));
            use(make(m));
            box.close();
          } catch (x) {
            say.textContent =
              x instanceof TypeError
                ? 'This page could not reach that address. The service may be off, or may not take calls from a web page. Then run Rubric with its own server, which makes the call.'
                : x.message;
          }
          go.disabled = false;
        },
      },
      h('h2', {}, 'AI model'),
      h(
        'p',
        {},
        'Any model that speaks the OpenAI or the Anthropic format works. The key stays in this browser and goes only to this address.',
      ),
      where,
      urlL,
      keyL,
      modelL,
      say,
      h(
        'div',
        { className: 'ctl' },
        go,
        was
          ? h(
              'button',
              {
                className: 'go',
                type: 'button',
                onclick: () => {
                  local.set('model', null);
                  use(null);
                  box.close();
                },
              },
              'Remove',
            )
          : null,
        h('button', { className: 'go', type: 'button', onclick: () => box.close() }, 'Cancel'),
      ),
    ),
  );
  document.body.append(box);
  pick();
  if (was) look();
  box.showModal();
  (was ? model : where).focus();
}
