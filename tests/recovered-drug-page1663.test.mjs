import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
function read(...a){execFileSync(process.execPath,['scripts/build.mjs',...a],{cwd:root});return JSON.parse(readFileSync(new URL('dist/index.html',root),'utf8').match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);}
test('Meglumine and combined glucose are distinguished between actual Chinese print and WHO fifth with exact children',()=>{
 try { const original=read('--original'), effective=read();
 const head=(list,term)=>list.find(r=>r.page===1663 && r.name_en===term);
 const children=(list,r)=>r.children.map(i=>list[i].name_en);
 assert.deepEqual(children(original,head(original,'Meglumine')),['iodipamide','diatrizoate','antimoniate']);
 assert.deepEqual(children(effective,head(effective,'Meglumine')),['iodipamide','diatrizoate','antimoniate','iotroxate']);
 for(const list of [original,effective]) {
  assert.match(list.find(r=>r.page===1583 && r.name_en.startsWith('homologues')).name_zh,/^同系物/);
  assert.equal(list.find(r=>r.page===1675 && r.name_en==='Triazole (herbicide)').name_zh,'三唑(除草剂)');
 }
 const x=effective[head(effective,'Meglumine').children.at(-1)];assert.deepEqual([x.page,x.who,x.poisoning_chapter19,x.treatment_adverse_effect],[null,undefined,'T50.8','Y57.5']);
 assert.deepEqual(children(original,head(original,'Dextrose, Glucose')),['with sodium chloride','concentrated solution, intravenous']);
 assert.deepEqual(children(original,head(original,'Glycopyrronium')),['bromide']);assert.equal(head(original,'Glycopyrronium').name_zh,'格隆铵');
 assert.deepEqual(children(effective,head(effective,'Glucose')),['with sodium chloride']);
 assert.deepEqual(children(effective,effective.find(r=>r.page===null && r.name_en==='Dextrose')),['concentrated solution, intravenous']);
 assert.deepEqual(children(effective,head(effective,'Glycopyrronium')),['bromide']);
 assert.equal(head(original,'Dextrose, Glucose').poisoning_chapter19,'T50.3');
 for(const [en,zh] of [['Flurandrenolone','氟羟可舒松(肾上腺皮质激素类)'],['Triamcinolone','氟羟强的松龙 - 现译名 曲安西龙']])assert.equal(original.find(r=>r.page===1611 && r.name_en===en).name_zh,zh);
 }finally{read()}
});
