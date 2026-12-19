import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'csv-parse/sync';
import {applyWho2019} from '../scripts/who-2019.mjs';
const csv=readFileSync(new URL('../data/final_rechecked.csv',import.meta.url),'utf8');
const original=parse(csv,{columns:true,bom:true});
const manifest=JSON.parse(readFileSync(new URL('../data/who-2019-overlay.json',import.meta.url),'utf8'));
test('Chinese print 1699 combined heading and WHO fifth headings remain independent',()=>{
 const i=original.findIndex(r=>r.name_en==='Inhibitor, Depressant'&&r.page==='1707');assert.ok(i>=0);
 assert.deepEqual(original.slice(i+1,i+10).map(r=>r.name_en),['monoamine oxidase NEC','hydrazine','muscle tone, central, NEC','prothrombin synthesis','appetite','carbonic-anhydrase','postsynaptic','fibrinolysis','angio-tensin-converting enzyme']);
 assert.deepEqual([original[i+6].poisoning_chapter19,original[i+6].treatment_adverse_effect],['T50.5','Y57.0']);
 const merged=applyWho2019(original,csv,manifest,'drug'); const j=merged.findIndex(r=>r.name_en==='Depressant'&&r.page==='1707'); assert.ok(j>=0);
 const block=merged.slice(j,j+12);assert.deepEqual(block.map(x=>x.name_en),['Depressant','appetite','muscle tone, central, NEC','Inhibitor','angio-tensin-converting enzyme','carbonic-anhydrase','fibrinolysis','monoamine oxidase NEC','hydrazine','postsynaptic','prothrombin synthesis','selective serotonin reuptake inhibitor']);
 assert.deepEqual([block[5].poisoning_chapter19,block[5].treatment_adverse_effect,block[5].who.date],['T50.2','Y54.2','2000-01']);
 assert.deepEqual([block[11].who.action,block[11].who.date,block[11].page],['append','2016-01',null]);
 assert.ok(!block[0].who&&!block[3].who); assert.equal(Number(block[8].level),2);
});

