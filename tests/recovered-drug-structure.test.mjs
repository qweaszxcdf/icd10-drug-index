import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
function build(...args){execFileSync(process.execPath,['scripts/build.mjs',...args],{cwd:root});return JSON.parse(readFileSync(new URL('dist/index.html',root),'utf8').match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);}
test('original printed duplicates are distinct from different named or differently coded entries, and continuations retain parents',()=>{
 const fields=['poisoning_chapter19','accidental','intentional_self_harm','undetermined_intent','treatment_adverse_effect'];
 try { for(const original of [true,false]) {
 const rows=build(...(original?['--original']:[])); const find=(p,e,z)=>rows.find(r=>r.page===p && r.name_en===e && (!z||r.name_zh===z));
 assert(!rows.some(r=>[1624,1628,1656,1657].includes(r.page)&&/continued/iu.test(r.name_en)));
 for(const [p,e,target] of [[1624,'bromide (gas)','Methyl'],[1628,'nitrate','Potassium (salts) NEC'],[1656,'aurothiomalate','Sodium'],[1657,'salt NEC','Sodium']])assert.equal(rows[find(p,e).parent].name_en,target);
 assert.deepEqual(find(1635,'Antihemophilic').children.map(i=>rows[i].name_en),['fraction','globulin concentrate','human plasma','plasma, dried','factor']);
 const pair=rows.filter(r=>r.page===1586 && r.name_en==='Pirarubicin');assert.equal(pair.length,2);
 assert.deepEqual(fields.map(k=>pair[0][k]),original?['','','','','']:['T45.1','X44.-','X64.-','Y14.-','Y43.3']);
 assert.equal(pair[1].poisoning_chapter19,'T45.1');assert.match(pair[0].editionNote,/第 809 页/u);
 assert.equal(rows.filter(r=>r.page===1627 && r.name_en==='Methallenoestril').length,original?2:1);
 assert.equal(rows.filter(r=>r.name_en==='Ritodrine').length,original?3:2);
 assert(find(1640,'Ritodrine','利托君[丽托德林](肌肉松弛药)'));
 assert(find(1693,'Nifedipine')); assert(find(1694,'Nifedipine'));
 }} finally {build();}
});
