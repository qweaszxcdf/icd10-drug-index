import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const root = new URL("../",import.meta.url);
const build = (...args) => {
  execFileSync(process.execPath,["scripts/build.mjs",...args],{cwd:root});
  return JSON.parse(readFileSync(new URL("dist/index.html",root),"utf8").match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
};
test("WHO cumulative rows 38, 51, 55, 82 and 86 retain their documented field scopes",()=>{
  let o; try { o=build("--original"); } finally { execFileSync(process.execPath,["scripts/build.mjs"],{cwd:root}); }
  const m=JSON.parse(readFileSync(new URL("dist/index.html",root),"utf8").match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
  const find=(a,p,n)=>{const hits=a.filter(x=>x.page===p&&x.name_en===n);assert.equal(hits.length,1);return hits[0];};
  const E="Etersalate, Eterylate", I="Iminostilbene", T="Thallium (compounds) (dust) NEC", C="Trichloroethylene, Trichlorethylene";
  const prev=(r,source,date,expect)=>{assert.equal(r.who.source,source);assert.equal(r.who.date,date);assert.deepEqual(r.who.previous,expect);};
  const et=find(m,1702,E), imin=find(m,1698,I);
  assert.equal(et.who,undefined);assert.match(et.editionNote,/2006-01/);assert.equal(et.intentional_self_harm,"X60.-");
  assert.deepEqual(imin.who,{action:"append", date:"2000-01", source:"cumulative:3:51"});
  for(const [rs,code] of [[m,"X43.-"],[o,"X41.-"]]) {const cf=find(rs,1632,"Carfenazine"); assert.equal(cf.accidental,code); assert.match(cf.editionNote,/来源冲突/);assert.equal(cf.who,undefined);}
  assert.deepEqual([imin.accidental,imin.intentional_self_harm,imin.undetermined_intent],["X41.-","X61.-","Y11.-"]);
  assert.equal(find(o,1702,E).intentional_self_harm,"X60.-");assert.equal(find(o,1698,I).undetermined_intent,"Y14.-");
  assert.ok(!find(o,1702,E).who && !find(o,1698,I).who);
  assert.match(et.editionNote,/762/u);assert.match(imin.editionNote,/778/u);
  prev(find(m,1688,T),"cumulative:3:82","2010-01",{poisoning_chapter19:"T60.4",accidental:"X48.-",intentional_self_harm:"X68.-",undetermined_intent:"Y18.-"});
  assert.ok(!m[find(m,1688,T).children[0]].who);
  const tr=find(m,1675,C),v=m[tr.children[0]]; assert.equal(v.name_en,"vapor NEC");assert.equal(tr.who.date,"2010-01");assert.equal(v.who.source,"cumulative:3:86");
  assert.equal(tr.who.previous.treatment_adverse_effect,"Y48.0");assert.equal(tr.treatment_adverse_effect,"");assert.equal(v.treatment_adverse_effect,"");
  const ace=find(m,1707,"angio-tensin-converting enzyme"), carbonic=find(m,1707,"carbonic-anhydrase");
  assert.match(ace.editionNote,/2000-01/u);assert.equal(carbonic.who.source,"cumulative:3:55");
  assert.ok(!find(m,1707,"Inhibitor").who && !find(m,1707,"Depressant").who);
});
