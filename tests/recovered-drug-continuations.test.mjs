import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
function build(...a){execFileSync(process.execPath,['scripts/build.mjs',...a],{cwd:root});return JSON.parse(readFileSync(new URL('dist/index.html',root),'utf8').match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);}
test("three English aliases on one original line; the fifth edition lists all three separately",()=>{
 const names=['Levomepromazine','Levopromazine','Methotrimeprazine'];try{
 const o=build('--original');const combined=o.find(r=>r.page===1713 && r.name_en===names.join(', '));
 assert.equal(combined.name_zh,'左美丙嗪(抗精神病药)');assert.equal(combined.poisoning_chapter19,'T43.3');
 assert.equal(o.filter(r=>r.page===1713 && names.includes(r.name_en)).length,0);
 const m=build();const rows=m.filter(r=>names.includes(r.name_en)&&r.editionNote?.includes('786'));
 assert.deepEqual(rows.map(r=>r.name_en),names);assert.deepEqual(rows.map(r=>r.page),[1713,null,null]);
 for(const r of rows)assert.deepEqual([r.poisoning_chapter19,r.treatment_adverse_effect,r.who],['T43.3','Y49.3',undefined]);
 for(const [en,zh] of [['Benzamphetamine','苯异丙胺衍生物'],['Cromonar','冠状血管扩张剂'],['Tenoglicin','祛痰剂']])
  assert(o.find(r=>r.page===1715 && r.name_en===en).name_zh.includes(zh));
 assert.equal(o.find(r=>r.page===1690 && r.name_en==='B NEC').name_zh,'B NEC');
 const parent=list=>list.find(r=>r.page===1631&&r.name_en==='Topical action drug NEC');
 for(const list of [o,m]){
   assert.equal(parent(list).name_zh,'局部用药NEC');
   assert.equal(parent(list).poisoning_chapter19,'T49.9');
   const adjacent=list[parent(list).index-1];
   assert.deepEqual([adjacent.name_zh,adjacent.name_en,adjacent.poisoning_chapter19],['局部作用药NEC','Local action drug NEC','T49.8']);
 }
 assert.equal(parent(o).children.length,0);
 assert.deepEqual(parent(m).children.map(i=>[m[i].name_en,m[i].poisoning_chapter19,m[i].treatment_adverse_effect,m[i].page,m[i].who]),
 [['ear, nose or throat','T49.6','Y56.6',null,undefined],['eye','T49.5','Y56.5',null,undefined],['skin','T49.4','Y56.4',null,undefined],['specified NEC','T49.8','Y56.8',null,undefined]]);
 assert(parent(m).children.every(i=>m[i].editionNote.includes('830')&&['X44.-','X64.-','Y14.-'].join('/')===[m[i].accidental,m[i].intentional_self_harm,m[i].undetermined_intent].join('/')));
 }finally{build()}
});
