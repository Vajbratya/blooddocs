// Fills the code of the recipes and the measured numbers into the docs. `node docs/build.mjs`
import fs from 'fs';
const at=(p)=>new URL(p,import.meta.url);const code=fs.readFileSync(at('../web/recipes.js'),'utf8');
const part=(k)=>{const m=new RegExp(`// \\[${k}\\]\\n([\\s\\S]*?)// \\[/${k}\\]`).exec(code);if(!m)throw new Error('no recipe '+k);return '```js\n'+m[1].replace(/^\/\*\*[\s\S]*?\*\/\n/,'').trim()+'\n```'};
const names={blooddocs:'Blood Docs',tiptap:'Tiptap 3.35.4',lexical:'Lexical 0.54',quill:'Quill 2.0.3',slate:'Slate 0.148'};
const f=(x)=>typeof x!=='number'?'stopped':x>=1000?(x/1000).toFixed(1)+' s':x<10?x.toFixed(1):String(Math.round(x));
const table=(size,title)=>{const r=JSON.parse(fs.readFileSync(at(`../bench/results-chromium-${size}.json`)));return `**${title}**\n\n| | Open | Type a letter | All bold | Undo | HTML |\n| --- | --- | --- | --- | --- | --- |\n`+Object.keys(names).filter(k=>r[k]).map(k=>`| ${names[k]} | ${['open','type','bold','undo','html'].map(j=>k==='slate'&&j==='html'?'none built in':f(r[k][j])).join(' | ')} |`).join('\n')};
const bench=table(1000,'1,000 blocks, 41,787 words')+'\n\n'+table(99999,'All of War and Peace: 11,723 blocks, 562,490 words');
const out=fs.readFileSync(at('source.md'),'utf8').replace(/^\{\{(\w+)\}\}$/gm,(_,k)=>k==='bench'?bench:part(k));
// In the page a tab puts the comments of a block of code in one column. GitHub has spaces for that.
const tabs=out.replace(/^```[\s\S]*?^```/gm,(c)=>c.replace(/(\S) {2,}(?=\/\/ )/g,'$1\t'));
fs.writeFileSync(at('../web/docs.md'),tabs);fs.writeFileSync(at('README.md'),out.replace(/<!--embed .*?-->\n\n?/g,''));console.log('docs',out.split(/\s+/).length,'words');
// The README holds the same tables between two marks.
const readme = at('../README.md');
fs.writeFileSync(
  readme,
  fs.readFileSync(readme, 'utf8').replace(/<!-- bench -->[\s\S]*?<!-- \/bench -->/, () => `<!-- bench -->\n${bench}\n<!-- /bench -->`),
);
