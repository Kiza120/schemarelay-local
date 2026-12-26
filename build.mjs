import {readFileSync,writeFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const core=read('core.mjs').replace(/^export /gm,'');
const js=s=>JSON.stringify(s).replaceAll('<','\\u003c');
const examples='const EXAMPLE='+js(read('example.json'))+'; const PORTABLE='+js(read('portable.json'))+';';
const html=read('web.template.html').replace('/* CORE */',()=>core).replace('/* EXAMPLES */',()=>examples);
writeFileSync(new URL('index.html',import.meta.url),html);
