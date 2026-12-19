import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyWho2019 } from "../scripts/who-2019.mjs";

const root = new URL("../", import.meta.url);
const plan = JSON.parse(readFileSync(new URL("data/who-2019-overlay.json", root), "utf8"));
const csv = new URL(plan.base.file, root);
const csvBefore = readFileSync(csv);
function build(args = []) {
  execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const html = readFileSync(new URL("dist/index.html", root), "utf8");
  // The one-line JSON literal ends just before the app's IIFE in both index templates.
  const record = html.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u);
  assert.ok(record, "root page should inline its index data");
  return JSON.parse(record[1]);
}
test("the real root build applies the audited changes, preserves the source and supports --original", () => {
  const merged = build();
  try {
    const original = build(["--original"]);
    assert.equal(original.length, plan.counts.original);
    assert.ok(original.every(row => !row.who));
    assert.equal(merged.length, plan.counts.active + plan.counts.retired);
    assert.equal(merged.filter(row => row.who?.action === "delete").length, plan.counts.retired);
    assert.ok(merged.some(row => row.who?.action === "append" && row.page === null && row.who.date));
    for (const op of plan.operations.filter(op => op.op !== "append")) {
      const expectedAction = op.op === "remove" ? "delete" : "revise";
      const before = original[op.row_index];
      assert.ok(merged.some(row => row.who?.action === expectedAction && row.who.source === op.source &&
        row.page === before.page && row.level === before.level && row.who.date === op.date));
    }
    assert.deepEqual(readFileSync(csv), csvBefore);
  } finally { build(); }
});
test("the overlay rejects unaudited source bytes", () => {
  assert.throws(() => applyWho2019([], "different bytes", plan, plan.section), /audited input/);
});

test("a truncated amendment list cannot pass on unchanged active/retired totals", () => {
  const { operations, ...rest } = plan;
  const replace = operations.findIndex(op => op.op === "replace");
  const truncated = { ...rest, operations: operations.filter((_, i) => i !== replace) };
  const rows = Array.from({ length: plan.counts.original }, () => ({}));
  assert.throws(() => applyWho2019(rows, csvBefore.toString("utf8"), truncated, plan.section), /operation count mismatch/);
});

test("original drug codes and their dated WHO amendments are distinct", () => {
  const fields = ["poisoning_chapter19","accidental","intentional_self_harm","undetermined_intent","treatment_adverse_effect"];
  const pairs = [
    ["Cyclobenzaprine",1618,"T43.0 X41.- X61.- Y11.- Y49.0","T48.1 X44 X64 Y14 Y55.1","2010-01"],
    ["Chlorobutanol, Chlorbutol",1645,"T49.0 X44.- X64.- Y14.- Y56.0","T42.6 X41.- X61.- Y11.- Y47.2","1999-01"],
    ["Antianxiety drug NEC",1634,"T43.5 X41.- X61.- Y11.- Y49.5","T43.5 X41.- X61.- Y11.- Y47.9","2010-01"],
  ];
  const original = build(["--original"]), merged = build();
  for (const [name,page,prior,effective,date] of pairs) {
    const locate = rows => rows.find(r => r.name_en === name && r.page === page);
    const a=locate(original), b=locate(merged);
    assert.equal(fields.map(k => a[k]).join(" "),prior);
    assert.equal(fields.map(k => b[k]).join(" "),effective);
    assert.equal(b.who.date,date);
  }
});

test("Chinese name errata appear in both views without altering WHO code history", () => {
  const original = build(["--original"]), merged = build();
  const names = [
    [1573, "DDAVP", "去氨加压素[1-脱氨基-8-D-精氨酸血管加压素]", "T38.8"],
    [1573, "Mecoprop", "2甲4氯丙酸", "T60.3"],
    [1573, "2-Ethoxyethanol", "2-乙氧基乙醇", "T52.3"],
    [1618, "Cyclobenzaprine", "环苯扎林(骨骼肌松弛药)", "T43.0"],
  ];
  for (const [page, en, zh, code] of names) {
    const locate = rows => {
      const matches = rows.filter(row => row.page === page && row.name_en === en);
      assert.equal(matches.length, 1);
      assert.equal(matches[0].name_zh, zh);
      return matches[0];
    };
    const a = locate(original), b = locate(merged);
    assert.equal(a.poisoning_chapter19, code);
    assert.equal(a.who, undefined);
    if (en === "Cyclobenzaprine") {
      assert.equal(b.poisoning_chapter19, "T48.1");
      assert.equal(b.who.source, "cumulative:3:34");
      assert.equal(b.who.date, "2010-01");
      assert.equal(b.who.previous.poisoning_chapter19, "T43.0");
      assert.equal(b.who.previous.name_zh, undefined);
    } else {
      assert.equal(b.poisoning_chapter19, code);
      assert.equal(b.who, undefined);
    }
  }
});

test("the fifth-edition pesticide branch predates the 2017 insecticide code update", () => {
  const original = build(["--original"]), merged = build();
  const head = original.find(r => r.page === 1677 && r.name_en.startsWith("Insecticide, Pesticide"));
  assert.deepEqual(head.children.map(i => original[i].name_en),["carbamate","mixed","chlorinated","organophosphorus","organochlorine"]);
  const insect = merged.find(r => r.name_en === "Insecticide NEC" && r.page === 1677);
  const pesticide = merged.find(r => r.name_en === "Pesticide (dust) (fumes) (vapor) NEC");
  assert.deepEqual([insect.poisoning_chapter19,insect.who.date,insect.who.previous.poisoning_chapter19],["T60.2","2017-01","T60.9"]);
  assert.deepEqual(insect.children.map(i => merged[i].name_en).sort(),["carbamate","mixed","organochlorine","organophosphorus"]);
  assert.equal(merged[insect.children.find(i => merged[i].name_en === "mixed")].who.date,"2017-01");
  assert.deepEqual(pesticide.children.map(i => [merged[i].name_en,merged[i].poisoning_chapter19]),[["chlorinated","T60.1"]]);
  assert.equal(pesticide.who, undefined);
  assert.equal(pesticide.poisoning_chapter19,"T60.9");
});

test("source-only edition discrepancies preserve original cells without inventing a date", () => {
  const original = build(["--original"]), merged = build();
  const expected = [[1573,"Thiofos","treatment_adverse_effect","","Y56.0"],
    [1583,"Phenylbutazone","undetermined_intent","Y10.0","Y10.-"],
    [1605,"medicinal","poisoning_chapter19","T49.3","T49.8"],
    [1605,"medicinal","treatment_adverse_effect","Y56.3","Y56.8"],
    [1616,"medicinal (trace)(chloride)","treatment_adverse_effect","","Y44.1"],
    [1649,"synthetic NEC","poisoning_chapter19","T40.6","T40.4"],
    [1658,"Parasympathomimetic drug NEC","poisoning_chapter19","T44.3","T44.1"],
    [1658,"Parasympathomimetic drug NEC","treatment_adverse_effect","Y51.3","Y51.1"],
    [1690,"B NEC","treatment_adverse_effect","Y52.7","Y57.7"],
    [1708,"protozoal","undetermined_intent","Y14.-","Y14.-"]];
  for (const [p,n,k,a,b] of expected) {
    const find = rows => rows.find(r=>r.name_en===n && r.page===p);
    assert.equal(find(original)[k],a);
    assert.equal(find(merged)[k],b);
    assert.match(find(merged).editionNote,/WHO 英文第 5 版/);
    assert.equal(find(merged).who,undefined);
  }
});

test("combined printed entries are separated in the fifth-edition view; both chlorobutanol headings receive the formal update", () => {
 const o=build(["--original"]), m=build(), lookup=(list,name,page)=>list.find(x=>x.name_en===name && (page===undefined || x.page===page));
 assert.equal(lookup(o,"Paint, Varnish NEC",1709).poisoning_chapter19,"T65.4");
 const paint=lookup(m,"Paint NEC",1709), varnish=lookup(m,"Varnish",null);
 assert.deepEqual([paint.poisoning_chapter19,paint.children.length,varnish.poisoning_chapter19,varnish.children.length],["T65.6",5,"T65.4",0]);
 const joined=lookup(o,"Dihydroxypropyl theophylline, Diprophylline, Glyphylline",1604);
 assert.deepEqual([joined.poisoning_chapter19,joined.treatment_adverse_effect],["T48.6","Y55.6"]);
 const d=lookup(m,"Dihydroxypropyl theophylline, Diprophylline",1604),g=lookup(m,"Glyphylline",null);
 assert.deepEqual([d.poisoning_chapter19,d.treatment_adverse_effect,g.poisoning_chapter19,g.treatment_adverse_effect],["T50.2","Y54.5","T48.6","Y55.6"]);
 for (const row of [paint,varnish,d,g]) assert.equal(row.who,undefined);
 for (const [page,name] of [[1645,"Chlorobutanol, Chlorbutol"],[1675,"Chlorobutanol"]]) {
  assert.equal(lookup(o,name,page).poisoning_chapter19,"T49.0");
  assert.equal(lookup(m,name,page).who.date,"1999-01");
  assert.equal(lookup(m,name,page).poisoning_chapter19,"T42.6");
 }
 assert.equal(lookup(o,"Chlorbutol",1675).poisoning_chapter19,"T42.6");
});

test("original carbolic acid is a cross-reference only; an attested misspelling is not silently modernised", () => {
 const o=build(["--original"]),m=build();
 for (const [rows,expect] of [[o,["","","","",""]],[m,["T54.0","X49.-","X69.-","Y19.-",""]]]) {
   const r=rows.find(r=>r.page===1679 && r.name_en==="Carbolic acid (see Phenol)");
   assert.deepEqual(["poisoning_chapter19","accidental","intentional_self_harm","undetermined_intent","treatment_adverse_effect"].map(k=>r[k]),expect);
   assert.equal(r.who,undefined);
   assert.equal(rows.find(r=>r.page===1638 && r.name_zh==="含磷的").name_en,"phosphorated");
 }
});

test("Chinese scan pages 1574 to 1624 preserve code discrepancies rather than overwriting them", () => {
 const o=build(["--original"]),m=build(),lookup=(rows,page,name)=>rows.find(r=>r.page===page&&r.name_en===name);
 for(const [p,n,k,a,b] of [[1582,"(Di)phenylbutazone, Fenylbutazone","undetermined_intent","Y10.0","Y10.-"],
 [1583,"Eprazinone","treatment_adverse_effect","Y55.4","Y55.4"],[1587,"Benzphetamine","poisoning_chapter19","T43.6","T50.5"],
 [1628,"bisulfate","accidental","X49.-","X44.-"],[1629,"Alpha-adrenoreceptor NEC","accidental","X44.-","X43.-"],
 [1629,"Beta-adrenoreceptor NEC","undetermined_intent","Y14.-","Y13.-"],[1632,"Carfenazine","intentional_self_harm","X61.-","X63.-"]]) {
  assert.equal(lookup(o,p,n)[k],a);assert.equal(lookup(m,p,n)[k],b);
 }
 const formalin=lookup(m,1611,"Formalin (vapour)");assert.equal(formalin.who.fieldDates.poisoning_chapter19,"2006-01");
 assert.equal(formalin.who.previous.poisoning_chapter19,"T49.0");assert.equal(formalin.poisoning_chapter19,"T59.2");
});
