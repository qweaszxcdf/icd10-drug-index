import { embedInlineData } from "./embed-inline.mjs";
import { projectReferences } from "./project-references.mjs";
import { projectSearch } from "./project-search.mjs";
import { projectGlucose } from "./project-glucose.mjs";
import { applyWho2019 } from "./who-2019.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { parse } from "csv-parse/sync";

const root = process.cwd();
const original = process.argv.includes("--original");
const overlayPath = path.join(root, "data", "who-2019-overlay.json");

const templatePath = path.join(
  root,
  "template",
  "index.template.html",
);
const csvPath = path.join(root, "data", "final_rechecked.csv");
const outputDirectory = path.join(root, "dist");
const outputPath = path.join(outputDirectory, "index.html");

// This scan has eight front-matter pages before the printed page numbering.
const PDF_TO_PRINT_OFFSET = 8;


function toNumber(value, fallback = 0) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : fallback;
}

// The Chinese second-edition print leaves these cells blank. The WHO
// English fifth edition (2016), printed p. 782, has Y41.4. This does not assert a dated amendment.
const IVERMECTIN_EDITION_ROWS = new Map([
  ["1681", "双氢除虫菌素-现译名 伊维菌素"],
  ["1701", "伊维菌素[双氢除虫菌素]"],
]);

function supplementFifthEdition(row) {
  // Chinese print p1671 supplies codes. WHO fifth edition p733 instead redirects to Ligroin (p786).
  if (row.page === "1679" && row.level === "0" && row.name_zh === "石油精" && row.name_en === "Benzin(e)") {
    if (row.who || row.poisoning_chapter19 !== "T52.0" || row.accidental !== "X46.-" ||
        row.intentional_self_harm !== "X66.-" || row.undetermined_intent !== "Y16.-" || row.treatment_adverse_effect !== "")
      throw new Error("Benzin(e) source values differ from printed p1671");
    return { ...row, name_en: "Benzin(e) – see Ligroin", poisoning_chapter19: "", accidental: "",
      intentional_self_harm: "", undetermined_intent: "", editionNote: "版次差异：中文版第 1671 页列 T52.0、X46.-、X66.-、Y16.-；WHO 英文第 5 版（2016）第 733 页转见 Ligroin。" };
  }
  if (row.page === "1679" && row.level === "0" && row.name_en === "Carbolic acid (see Phenol)" &&
      ["poisoning_chapter19","accidental","intentional_self_harm","undetermined_intent","treatment_adverse_effect"].every(k => row[k] === "") && !row.who) {
    return { ...row, poisoning_chapter19: "T54.0", accidental: "X49.-", intentional_self_harm: "X69.-", undetermined_intent: "Y19.-" };
  }
  if (!row.who && row.page === "1709" && row.level === "0" && row.name_en === "Paint, Varnish NEC" && row.poisoning_chapter19 === "T65.4") {
    return { ...row, name_en: "Paint NEC", poisoning_chapter19: "T65.6", editionSupplement: "varnish-fifth" };
  }
  if (!row.who && row.page === "1604" && row.level === "0" && row.name_en === "Dihydroxypropyl theophylline, Diprophylline, Glyphylline" &&
      row.poisoning_chapter19 === "T48.6" && row.treatment_adverse_effect === "Y55.6") {
    return { ...row, name_en: "Dihydroxypropyl theophylline, Diprophylline", poisoning_chapter19: "T50.2", treatment_adverse_effect: "Y54.5", editionSupplement: "glyphylline-fifth" };
  }
  if (!row.who && String(row.level) === "0" &&
      IVERMECTIN_EDITION_ROWS.get(row.page) === row.name_zh &&
      row.name_en === "Ivermectin" && row.poisoning_chapter19 === "T37.4" &&
      row.accidental === "X44.-" && row.intentional_self_harm === "X64.-" &&
      row.undetermined_intent === "Y14.-" && row.treatment_adverse_effect === "") {
    return { ...row, treatment_adverse_effect: "Y41.4", editionSupplement: "ivermectin-adverse-effect" };
  }
  return row;
}

// WHO fifth-edition pp. 779/806 already separates the two headwords.
 // The 2017 update 2179 changed only the two Insecticide codes, not Pesticide.
function applyPesticideEdition(rows) {
  const index = rows.findIndex(r => r.who?.source === "cumulative:3:56" && r.name_en === "Insecticide, Pesticide (dust) (fumes)(vapor) NEC");
  const destination = rows.find(r => r.editionSupplement === "pesticide-fifth");
  const child = rows[index + 3];
  if (index < 0 || !destination || child.level !== "1" || child.name_en !== "chlorinated" ||
      child.page !== "1677" || child.poisoning_chapter19 !== "T60.1" || child.who) {
    throw new Error("Cannot identify original Insecticide/Pesticide rows");
  }
  rows[index] = { ...rows[index], name_zh: "杀虫药 NEC", name_en: "Insecticide NEC", editionSupplement: "insecticide-fifth" };
  rows.splice(index + 3, 1);
  rows.splice(rows.indexOf(destination) + 1, 0, { ...child, editionSupplement: "pesticide-fifth" });
  return rows;
}

// Distinguish the Chinese source cells from the corresponding WHO fifth-edition cells.
function applyEditionCells(rows, differences, original) {
  const labels = { poisoning_chapter19: "中毒", accidental: "意外", intentional_self_harm: "自害",
    undetermined_intent: "意图不明", treatment_adverse_effect: "不良反应" };
  for (const d of differences) {
    const hits = rows.filter(r => r.page === d.page && r.name_en === d.name_en && r.name_zh === d.name_zh && r.level === d.level);
    if (d.printErratum) {
      const keys = Object.keys(d.effective), row = hits[0];
      if (hits.length !== 1 || row.who || keys.length !== 1 || !Number.isInteger(d.whoPrintedPage) ||
          !Object.hasOwn(labels,keys[0]) || Object.keys(d.source).length !== 1 || !Object.hasOwn(d.source,keys[0]) ||
          !d.source[keys[0]] || d.source[keys[0]] === d.effective[keys[0]] || row[keys[0]] !== d.effective[keys[0]])
        throw new Error("Unmatched bottom-table erratum: "+d.name_en);
      const key = keys[0];
      row.editionNote = "勘误：中文版第 "+(Number(d.page)-PDF_TO_PRINT_OFFSET)+" 页"+labels[key]+"栏误印 "+d.source[key]+
        "；WHO 英文第 5 版（2016）第 "+d.whoPrintedPage+" 页为 "+d.effective[key].replace(/\.-$/u,"")+"。"+(d.formal?.note ?? "");
      continue;
    }
    const isFormalAddition = d.formal?.action === "append";
    const projectedFormal = !original && !!d.formal && !isFormalAddition;
    const who = hits[0]?.who;
    const validProvenance = projectedFormal
      ? who?.action === "revise" && who.date === d.formal.date && who.source === d.formal.source &&
        Object.keys(who.previous).length === Object.keys(d.source).length &&
        Object.entries(d.source).every(([key,value]) => who.previous[key] === value)
      : !who;
    if (hits.length !== 1 || !validProvenance || !Number.isInteger(d.whoPrintedPage) ||
        Object.keys(d.effective).length !== Object.keys(d.source).length ||
        Object.keys(d.source).some(k => !Object.hasOwn(labels,k) || hits[0][k] !== (projectedFormal ? d.effective[k] : d.source[k]) ||
        typeof d.effective[k] !== "string" || d.effective[k] === d.source[k])) {
      throw new Error("Unmatched source-edition correction: "+d.name_en);
    }
    const describe = (cells, who=false) => Object.entries(cells).map(([k,v]) => labels[k]+"栏"+(v ? " "+(who ? v.replace(/\.-$/u, "") : v) : "空白")).join("、");
    Object.assign(hits[0], original || projectedFormal ? {} : d.effective, {
      ...(!original && isFormalAddition ? {who: {action:"append", date:d.formal.date, source:d.formal.source}} : {}),
      editionNote: "版次差异：中文版第 "+(Number(d.page)-PDF_TO_PRINT_OFFSET)+" 页"+describe(d.source)+
        "；WHO 英文第 5 版（2016）第 "+d.whoPrintedPage+" 页"+describe(d.effective,true)+"。"+(d.formal?.note ?? "")+(d.conflictNote ?? "")
    });
  }
  return rows;
}

// The Chinese edition repeats these particular printed lines. Never deduplicate by drug name alone.
function presentPrintedDrugRows(rows, original) {
  const fields = ["poisoning_chapter19","accidental","intentional_self_harm","undetermined_intent","treatment_adverse_effect"];
  const proven = [
    {pages:["1627","1627"], zh:"甲氧萘二甲戊酸(合成雌激素)", en:"Methallenoestril", values:["T38.5","X44.-","X64.-","Y14.-","Y42.5"]},
    {pages:["1639","1640"], zh:"丽托德林-现译名利托君", en:"Ritodrine", values:["T44.5","X43.-","X63.-","Y13.-","Y51.5"]},
  ];
  const drop = new Set();
  for (const {pages,zh,en,values} of proven) {
    const hits = rows.filter(r => pages.includes(r.page) && r.level === "0" && r.name_zh===zh && r.name_en===en && !r.who &&
      fields.every((k,i) => r[k]===values[i]));
    if (hits.length!==2 || hits.some((r,i)=>r.page!==pages[i])) throw new Error("Printed duplicate identity mismatch: "+en);
    drop.add(hits[1]);
  }
  const pi=rows.findIndex(r=>r.page==="1586" && r.level==="0" && r.name_en==="Pirarubicin" && r.name_zh==="吡柔比星[吡柔阿霉素](抗生素)");
  const row=rows[pi], next=rows[pi+1], values=["T45.1","X44.-","X64.-","Y14.-","Y43.3"];
  if (!row || !next || fields.some((k,i)=>row[k]!=="" || next[k]!==values[i]) || row.who || next.who ||
      next.page!=="1586" || next.level!=="0" || next.name_en!=="Pirarubicin" || next.name_zh!=="吡柔阿霉素-现译名吡柔比星")
    throw new Error("Pirarubicin original pair mismatch");
  const annotated={...row, editionNote:"中文版第 1578 页本条五栏空白，下一条同药异名列出编码；WHO 英文第 5 版（2016）第 809 页 Pirarubicin 列 T45.1、X44、X64、Y14、Y43.3。"};
  if (!original) fields.forEach((k,i)=>{annotated[k]=values[i]});
  return rows.filter(r=>original || !drop.has(r)).map(r=>r===row ? annotated : r);
}

function showTopicalEdition(rows, original) {
  // The Chinese print (p. 1623) goes straight to Hesperidin; WHO fifth p. 830 has four children.
  const root=rows.findIndex(r=>r.page==="1631" && r.level==="0" && r.name_zh==="局部用药NEC" &&
    r.name_en==="Topical action drug NEC" && !r.who && r.poisoning_chapter19==="T49.9" && r.treatment_adverse_effect==="Y56.9");
  if(root<0 || rows[root-1]?.name_en!=="Local action drug NEC" || rows[root+1]?.name_en!=="Hesperidin")
    throw Error("Topical action drug printed-page adjacency mismatch");
  if(original) return rows;
  const parent=rows[root], editionNote="WHO 英文第 5 版（2016）第 830 页分列的子项；中文版第 1623 页未列。";
  const added=[["耳、鼻或咽喉","ear, nose or throat","T49.6","Y56.6"],["眼","eye","T49.5","Y56.5"],
    ["皮肤","skin","T49.4","Y56.4"],["特指的 NEC","specified NEC","T49.8","Y56.8"]].map(([name_zh,name_en,poisoning_chapter19,treatment_adverse_effect])=>({
      page:null,level:"1",name_en,name_zh,poisoning_chapter19,treatment_adverse_effect,
      accidental:"X44.-",intentional_self_harm:"X64.-",undetermined_intent:"Y14.-",editionNote}));
  return [...rows.slice(0,root+1),...added,...rows.slice(root+1)];
}

// Edition labels are undated editorial evidence, not cumulative WHO amendments.
function applyEditionNotes(rows, notes, original) {
  const carbolic = rows.filter(r => r.page === "1679" && r.level === "0" &&
    r.name_zh === "石炭酸（见苯酚）" && r.name_en === "Carbolic acid (see Phenol)" && !r.who);
  const fields = ["poisoning_chapter19", "accidental", "intentional_self_harm", "undetermined_intent", "treatment_adverse_effect"];
  const expected = original ? ["","","","",""] : ["T54.0","X49.-","X69.-","Y19.-",""];
  if (carbolic.length !== 1 || !fields.every((f,i) => carbolic[0][f] === expected[i]))
    throw new Error("Carbolic acid edition note source mismatch");
  carbolic[0].editionSupplement = "carbolic-fifth";
  for (const row of rows) {
    if (!row.editionSupplement) continue;
    const key = row.editionSupplement === "insecticide-fifth" ? "pesticide-fifth" : row.editionSupplement;
    if (!Object.hasOwn(notes, key) || typeof notes[key] !== "string" || !notes[key])
      throw new Error("Unknown edition note: " + key);
    row.editionNote ??= notes[key];
  }
  return rows;
}

function normalizeRows(rows) {
  return rows.map((row, position) => ({
    index: position,
    page: row.page === null ? null : toNumber(row.page, 0),
    level: Math.max(0, toNumber(row.level, 0)),
    name_zh: row.name_zh || "",
    name_en: row.name_en || "",
    poisoning_chapter19: row.poisoning_chapter19 || "",
    accidental: row.accidental || "",
    intentional_self_harm: row.intentional_self_harm || "",
    undetermined_intent: row.undetermined_intent || "",
    treatment_adverse_effect:
      row.treatment_adverse_effect || "",
    codes: row.codes || "",
    parent: null,
    children: [],
    ...(row.who ? { who: row.who } : {}),
    ...(row.editionNote ? { editionNote: row.editionNote } : {}),
  }));
}

function buildHierarchy(records) {
  const lastPositionAtLevel = new Map();

  for (let position = 0; position < records.length; position += 1) {
    const row = records[position];
    let parent = null;

    for (
      let candidateLevel = row.level - 1;
      candidateLevel >= 0;
      candidateLevel -= 1
    ) {
      if (!lastPositionAtLevel.has(candidateLevel)) continue;

      parent = lastPositionAtLevel.get(candidateLevel);
      break;
    }

    row.parent = parent;

    if (parent !== null) {
      records[parent].children.push(position);
    }

    lastPositionAtLevel.set(row.level, position);

    for (const storedLevel of [...lastPositionAtLevel.keys()]) {
      if (storedLevel > row.level) {
        lastPositionAtLevel.delete(storedLevel);
      }
    }
  }

  return records;
}

function showLevomepromazineEdition(rows, original) {
  const title="Levomepromazine, Levopromazine, Methotrimeprazine";
  const hits=rows.filter(r=>r.page==="1713" && r.level==="0" && r.name_zh==="左美丙嗪(抗精神病药)" && r.name_en===title && !r.who);
  if (hits.length!==1 || [hits[0].poisoning_chapter19,hits[0].accidental,hits[0].intentional_self_harm,
      hits[0].undetermined_intent,hits[0].treatment_adverse_effect].join("/")!=="T43.3/X41.-/X61.-/Y11.-/Y49.3")
    throw new Error("Levomepromazine printed source identity mismatch");
  const note="中文版第 1705 页列作一条；WHO 英文第 5 版（2016）第 786、792 页将三个英文名称分别列出，编码相同。";
  return rows.flatMap(r=>r!==hits[0] ? [r] : original ? [{...r,editionNote:note}] :
    title.split(", ").map((name_en,i)=>({...r,name_en, page:i===0?r.page:null,
      name_zh:i===0?r.name_zh:"",editionNote:note})));
}

async function build() {
  const [template, csvText] = await Promise.all([
    fs.readFile(templatePath, "utf8"),
    fs.readFile(csvPath, "utf8"),
  ]);

  const parsedRows = parse(csvText, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
  });

  const manifest = JSON.parse(await fs.readFile(overlayPath, "utf8"));
  const rows = original ? parsedRows : applyWho2019(parsedRows, csvText, manifest, "drug");
  const differences = JSON.parse(await fs.readFile(path.join(root, "data/fifth-edition-cells.json"), "utf8"));
  const editionRows = showLevomepromazineEdition(presentPrintedDrugRows(applyEditionCells(rows, differences, original), original), original);
  const projected = original ? editionRows : applyPesticideEdition(editionRows.map(supplementFifthEdition));
  const noteText = JSON.parse(await fs.readFile(path.join(root, "data/edition-notes.json"), "utf8"));
  const records = buildHierarchy(normalizeRows(applyEditionNotes(showTopicalEdition(projectGlucose(projected, original), original), noteText, original)));
  const referenceRules = JSON.parse(await fs.readFile(path.join(root, "data/reference-rules.json"), "utf8"));
  projectReferences(records, referenceRules);
  const searchRules = projectSearch(records);
  if (!original && records.length !== manifest.counts.active + manifest.counts.retired) throw new Error("Merged display count mismatch");
  const output = embedInlineData(template, {
    __ICD10_DATA__: records,
    "/*__SEARCH_RULES__*/": searchRules,
    __PRINTED_PAGE_OFFSET__: PDF_TO_PRINT_OFFSET,
  });

  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.writeFile(outputPath, output, "utf8");

  const stats = await fs.stat(outputPath);

  console.log(
    `Built ${records.length} records -> ${outputPath}`,
  );
  console.log(
    `Output size: ${(stats.size / 1024 / 1024).toFixed(2)} MiB`,
  );
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
