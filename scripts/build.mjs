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

const DATA_PLACEHOLDER = "__ICD10_DATA__";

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
    if (hits.length !== 1 || hits[0].who || !Number.isInteger(d.whoPrintedPage) ||
        Object.keys(d.effective).length !== Object.keys(d.source).length ||
        Object.keys(d.source).some(k => !Object.hasOwn(labels,k) || hits[0][k] !== d.source[k] ||
        typeof d.effective[k] !== "string" || d.effective[k] === d.source[k])) {
      throw new Error("Unmatched source-edition correction: "+d.name_en);
    }
    const describe = (cells, who=false) => Object.entries(cells).map(([k,v]) => labels[k]+"栏"+(v ? " "+(who ? v.replace(/\.-$/u, "") : v) : "空白")).join("、");
    Object.assign(hits[0], original ? {} : d.effective, {
      editionNote: "版次差异：中文版第 "+(Number(d.page)-8)+" 页"+describe(d.source)+
        "；WHO 英文第 5 版（2016）第 "+d.whoPrintedPage+" 页"+describe(d.effective,true)+"。"
    });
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
    ...(row.editionSupplement ? { editionSupplement: row.editionSupplement } : {}),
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

function serializeForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

async function build() {
  const [template, csvText] = await Promise.all([
    fs.readFile(templatePath, "utf8"),
    fs.readFile(csvPath, "utf8"),
  ]);

  if (!template.includes(DATA_PLACEHOLDER)) {
    throw new Error(
      `模板中未找到占位符：${DATA_PLACEHOLDER}`,
    );
  }

  const parsedRows = parse(csvText, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
  });

  const rows = original ? parsedRows : applyWho2019(parsedRows, csvText, JSON.parse(await fs.readFile(overlayPath, "utf8")), "drug");
  const differences = JSON.parse(await fs.readFile(path.join(root, "data/fifth-edition-cells.json"), "utf8"));
  const editionRows = applyEditionCells(rows, differences, original);
  const records = buildHierarchy(normalizeRows(original ? editionRows : applyPesticideEdition(editionRows.map(supplementFifthEdition))));
  const serializedData = serializeForInlineScript(records);
  const output = template.replace(
    DATA_PLACEHOLDER,
    serializedData,
  );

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
