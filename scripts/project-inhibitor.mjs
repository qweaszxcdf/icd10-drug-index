// Chinese print p1699 and WHO Fifth Volume III pp753,779. Called only for the merged drug view.
import {createHash} from 'node:crypto';
export function projectInhibitor(rows) {
 const starts=rows.flatMap((r,i)=>String(r.page)==='1707'&&r.name_en==='Inhibitor, Depressant'?[i]:[]);
 if(starts.length!==1)throw Error('Inhibitor source anchor count');
 const a=starts[0], b=rows.slice(a,a+10);
 const fields=["page", "level", "name_zh", "name_en", "poisoning_chapter19", "accidental", "intentional_self_harm", "undetermined_intent", "treatment_adverse_effect"];
 const hash=createHash('sha256').update(JSON.stringify(b.map(r=>fields.map(k=>String(r[k]??'').trim())))).digest('hex');
 if(hash!=='ece1a7665d1d733d2a04f64e2530de8123743cff2735ee40a3881a5c7f4ce497'||rows[a-1]?.name_en!=='Methaniazide'||rows[a+10]?.name_en!=='Aprotinin')throw Error('Inhibitor source block changed');
 const [head,mao,hyd,mus,pro,app,car,post,fib,ace]=b;
 const repl=[{...head,name_en:'Depressant',name_zh:'抑制药'},app,mus,{...head,name_en:'Inhibitor'},{...ace,editionNote:'WHO 正式修订于 2000-01 将该条新增于 Inhibitor 下；中文版合并表头下已列相同编码。'},
  {...car,poisoning_chapter19:'T50.2',treatment_adverse_effect:'Y54.2',who:{action:'revise',date:'2000-01',source:'cumulative:3:55',previous:{poisoning_chapter19:'T50.5',treatment_adverse_effect:'Y57.0'}}},
  fib,mao,hyd,post,pro,{...{"page": "1707", "level": "1", "name_zh": "选择性5-羟色胺再摄取抑制剂", "name_en": "selective serotonin reuptake inhibitor", "poisoning_chapter19": "T43.2", "accidental": "X41.-", "intentional_self_harm": "X61.-", "undetermined_intent": "Y11.-", "treatment_adverse_effect": "Y49.2"},page:null,accidental:'X41',intentional_self_harm:'X61',undetermined_intent:'Y11',who:{action:'append',source:'cumulative:3:12',date:'2016-01'}}];
 rows.splice(a,10,...repl);
}
