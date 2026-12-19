// Source: Chinese second edition p.1655, WHO English fifth edition vol. III pp.754,772,789.
export function projectGlucose(rows, original) {
 const head=(en,level="0")=>rows.findIndex(r=>r.page==="1663" && r.level===level && r.name_en===en);
 const g=head("Dextrose, Glucose"),mg=head("Meglumine");
 if(mg<0||g<0 || rows.slice(mg+1,mg+5).map(r=>r.name_en).join("|")!=="iodipamide|diatrizoate|antimoniate|Dextran (40)(70)(150)" ||
   rows.slice(g,g+6).map(r=>r.name_en).join("|")!=="Dextrose, Glucose|with sodium chloride|concentrated solution, intravenous|Glycopyrronium bromide|Glycopyrronium|Stibogluconate" ||
   rows.slice(g,g+5).map(r=>r.level).join("/")!=="0/1/1/1/0" || rows.slice(g,g+5).some(r=>r.who) ||
   rows[g].poisoning_chapter19!=="T50.3" || rows[g+2].poisoning_chapter19!=="T46.8" || rows[g+3].poisoning_chapter19!=="T44.3")
   throw Error("Meglumine/Dextrose/Glycopyrronium original page identities changed");
 if(original)return rows;
 const note="中文版第 1655 页合列 Dextrose, Glucose；WHO 英文第 5 版（2016）第 754、772 页将两个主词及其子项分别列出。";
 const glynote="中文版第 1655 页将 Glycopyrronium bromide 印在 Dextrose, Glucose 下；WHO 英文第 5 版（2016）第 772 页归入 Glycopyrronium。";
 const [gl,salt,concentrated,bromide,gly]=rows.slice(g,g+5);
 const block=[{...gl,name_en:"Glucose",editionNote:note},salt,{...gl,name_en:"Dextrose",page:null,editionNote:note},
   concentrated,{...gly,name_zh:"格隆铵",editionNote:glynote},{...bromide,name_en:"bromide",editionNote:glynote}];
 const out=rows.slice();out.splice(g,5,...block);
 out.splice(mg+4,0,{page:null,level:"1",name_zh:"碘曲葡胺",name_en:"iotroxate",poisoning_chapter19:"T50.8",
    accidental:"X44.-",intentional_self_harm:"X64.-",undetermined_intent:"Y14.-",treatment_adverse_effect:"Y57.5",
    editionNote:"WHO 英文第 5 版（2016）第 789 页新增于合并显示；中文版第 1655 页未列此子项。"});
 return out;
}
