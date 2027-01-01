// The same document and the same jobs in five editors, each in a fresh page, each through its own
// fastest way in. `node bench/editors.mjs [blocks] [chromium|firefox|webkit]`
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
process.env.ENGINE = process.argv[3] || process.env.ENGINE || 'chromium';
const { open, srv, base, engine } = await import('../test/harness.mjs');
const here = path.dirname(fileURLToPath(import.meta.url)) + '/';
const { build } = createRequire(here)('esbuild');
const blocks = +(process.argv[2] || 1000);
const only = process.argv[4];
const common = `const md=(await (await fetch('/web/war-and-peace.txt')).text()).trim().split('\\n\\n').slice(0,${blocks});
const parse=(s)=>{const h=/^(#{1,3}) /.exec(s);return {h:h?h[1].length:0,t:(h?s.slice(h[0].length):s).replace(/\\\\([\\\\*_\`\\[\\]~])/g,'$1')}};const list=md.map(parse);
const el=document.getElementById('e');const mid=list.length>>1;window.R={};
const frame=()=>new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>r()),0));
const time=async(k,f,n=1)=>{const a=[];for(let i=0;i<n;i++){await frame();const t=performance.now();f(i);void el.scrollHeight;a.push(performance.now()-t)}a.sort((x,y)=>x-y);R[k]=a[a.length>>1];console.log(k,R[k])};
const run=async(e)=>{try{await time('open',e.open);await e.ready?.();await time('type',e.type,21);await time('bold',e.bold);await time('undo',e.undo);await time('html',()=>{R.len=e.html().length});}catch(x){R.error=String(x&&x.stack||x)}window.done=1};\n`;
const src = {
  blooddocs: `import {loadEngine,Editor} from '../web/blooddocs.js';const engine=await loadEngine('/web/blooddocs.wasm');${common}
const json={type:'doc',content:list.map(b=>b.h?{type:'heading',attrs:{level:b.h},content:[{type:'text',text:b.t}]}:{type:'paragraph',content:[{type:'text',text:b.t}]})};let ed,id;
run({open(){ed=new Editor({element:el,engine,content:json})},ready(){id=ed.doc.at(mid);ed.doc.select(id,10);ed.st=null;ed.draw();ed.reveal(true);ed.draw()},type(){ed.run(d=>d.insert('x',1),{focus:false})},bold(){ed.run(d=>{d.selectAll();d.mark('bold')},{focus:false})},undo(){ed.run(d=>d.undo(),{focus:false})},html:()=>ed.getHTML()});`,
  tiptap: `import {Editor,StarterKit,AllSelection} from '../web/tiptap.js';${common}
const json={type:'doc',content:list.map(b=>b.h?{type:'heading',attrs:{level:b.h},content:[{type:'text',text:b.t}]}:{type:'paragraph',content:[{type:'text',text:b.t}]})};let ed,at=0;
run({open(){ed=new Editor({element:el,extensions:[StarterKit],content:json})},ready(){ed.view.state.doc.forEach((n,p,i)=>{if(i===mid)at=p+11})},type(i){ed.view.dispatch(ed.view.state.tr.insertText('x',at+i))},bold(){const {state}=ed.view;ed.view.dispatch(state.tr.setSelection(new AllSelection(state.doc)).addMark(0,state.doc.content.size,state.schema.marks.bold.create()))},undo(){ed.commands.undo()},html:()=>ed.getHTML()});`,
  lexical: `import {createEditor,$getRoot,$createParagraphNode,$createTextNode,$selectAll,UNDO_COMMAND,$getNodeByKey} from 'lexical';import {registerRichText,HeadingNode,$createHeadingNode} from '@lexical/rich-text';import {registerHistory,createEmptyHistoryState} from '@lexical/history';import {$generateHtmlFromNodes} from '@lexical/html';${common}
el.contentEditable='true';let ed,key;
run({open(){ed=createEditor({nodes:[HeadingNode],onError(e){throw e}});ed.setRootElement(el);registerRichText(ed);registerHistory(ed,createEmptyHistoryState(),0);ed.update(()=>{const r=$getRoot();r.clear();r.append(...list.map((b,i)=>{const n=b.h?$createHeadingNode('h'+b.h):$createParagraphNode();const t=$createTextNode(b.t);n.append(t);if(i===mid)key=t.getKey();return n}))},{discrete:true})},type(){ed.update(()=>{$getNodeByKey(key).spliceText(10,0,'x')},{discrete:true})},bold(){ed.update(()=>{$selectAll().formatText('bold')},{discrete:true})},undo(){ed.dispatchCommand(UNDO_COMMAND,undefined);ed.update(()=>{},{discrete:true})},html(){let h;ed.getEditorState().read(()=>{h=$generateHtmlFromNodes(ed)},{editor:ed});return h}});`,
  quill: `import Quill from 'quill';${common}
const ops=[];let at=0,n=0;list.forEach((b,i)=>{if(i===mid)at=n+10;ops.push({insert:b.t},b.h?{insert:'\\n',attributes:{header:b.h}}:{insert:'\\n'});n+=b.t.length+1});let ed;
run({open(){ed=new Quill(el,{modules:{history:{delay:0}}});ed.setContents(ops,'silent')},type(){ed.insertText(at,'x','user')},bold(){ed.formatText(0,ed.getLength(),'bold',true,'user')},undo(){ed.history.undo()},html:()=>ed.getSemanticHTML()});`,
  slate: `import {createEditor,Transforms,Editor,Node,Text} from 'slate';import {Slate,Editable,withReact} from 'slate-react';import {withHistory} from 'slate-history';import {createElement as h,useCallback} from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';${common}
const value=list.map(b=>({type:b.h?'h'+b.h:'p',children:[{text:b.t}]}));const ed=withHistory(withReact(createEditor()));
const El=({attributes,children,element})=>h(element.type,attributes,children);const Leaf=({attributes,children,leaf})=>h('span',{...attributes,style:leaf.bold?{fontWeight:700}:undefined},children);const rE=p=>h(El,p),rL=p=>h(Leaf,p);
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
run({open(){flushSync(()=>createRoot(el).render(h(Slate,{editor:ed,initialValue:value},h(Editable,{renderElement:rE,renderLeaf:rL}))))},type(i){flushSync(()=>{Transforms.insertText(ed,'x',{at:{path:[mid,0],offset:10+i}});ed.onChange()})},bold(){flushSync(()=>{Editor.withoutNormalizing(ed,()=>Transforms.setNodes(ed,{bold:true},{at:[],match:Text.isText,mode:'all'}));ed.onChange()})},undo(){flushSync(()=>{ed.undo();ed.onChange()})},html:()=>ed.children.map(n=>'<'+n.type+'>'+n.children.map(t=>t.bold?'<strong>'+esc(t.text)+'</strong>':esc(t.text)).join('')+'</'+n.type+'>').join('')});`,
};
const out = {};
for (const k of Object.keys(src)) {
  if (only && !only.split(',').includes(k)) continue;
  const r = await build({
    stdin: { contents: src[k], resolveDir: here, loader: 'js' },
    bundle: true,
    format: 'esm',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': 'location.href' },
    logLevel: 'error',
    minify: true,
    external: [],
  });
  fs.writeFileSync(here + `.${k}.js`, r.outputFiles[0].text);
  fs.writeFileSync(
    here + `.${k}.html`,
    `<!DOCTYPE html><meta charset=utf-8><style>body{margin:0}#e{height:800px;width:760px;overflow:auto;position:relative;white-space:pre-wrap;font:17px/1.6 sans-serif}.rb,p,h1,h2,h3{margin:0;padding:6px 0}</style><div id=e></div><script type=module src=/bench/.${k}.js></script>`,
  );
  const { b, p } = await open(`/bench/.${k}.html`);
  await p.waitForFunction('window.done', null, { timeout: 400000 }).catch(() => {});
  out[k] = await p.evaluate('window.R').catch(() => ({ error: 'stopped answering' }));
  await b.close();
  fs.unlinkSync(here + `.${k}.js`);
  fs.unlinkSync(here + `.${k}.html`);
  console.log(k.padEnd(8), JSON.stringify(out[k], (a, v) => (typeof v === 'number' ? +v.toFixed(2) : v)).slice(0, 400));
}
srv.close();
const f = here + `results-${engine}-${blocks}.json`;
const old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {};
fs.writeFileSync(f, JSON.stringify({ ...old, ...out }, null, 1));
process.exit(0);
