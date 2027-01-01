/** Blood Docs for Vue 3. `<BloodDocs :content="md" @change="save" />` */
import { defineComponent, h, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { loadEngine, Editor } from './blooddocs.js';

export const BloodDocs = defineComponent({
  name: 'BloodDocs',
  props: {
    content: null,
    placeholder: String,
    extensions: Array,
    editable: { type: Boolean, default: true },
    wasm: null,
  },
  emits: ['ready', 'change', 'ops'],
  setup(props, { emit, expose, slots }) {
    const el = ref(null);
    const editor = shallowRef(null);
    let gone = false;
    onMounted(async () => {
      const m = await loadEngine(props.wasm);
      if (gone) return;
      const ed = new Editor({
        element: el.value,
        engine: m,
        content: props.content,
        placeholder: props.placeholder,
        extensions: props.extensions ?? [],
        editable: props.editable,
      });
      ed.on('change', () => emit('change', ed));
      ed.on('ops', (b) => emit('ops', b));
      editor.value = ed;
      emit('ready', ed);
    });
    onBeforeUnmount(() => {
      gone = true;
      editor.value?.destroy();
    });
    expose({ editor });
    return () =>
      h('div', { style: 'display:flex;flex-direction:column' }, [
        editor.value && slots.default?.({ editor: editor.value }),
        h('div', { ref: el, style: 'flex:1;min-height:0;overflow:auto;position:relative' }),
      ]);
  },
});
