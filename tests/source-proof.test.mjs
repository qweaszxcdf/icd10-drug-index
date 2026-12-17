import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const rows = JSON.parse(html.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
const find = (page, title) => rows.find(r => r.page === page && r.name_en === title);

test("printed continuation fragments are restored without changing poisoning fields", () => {
  const a = find(1574, "Amiphenazole");
  assert.equal(a.name_zh, "阿米苯唑[氨苯唑](中枢兴奋药，解痉药)");
  assert.deepEqual([a.poisoning_chapter19, a.accidental, a.treatment_adverse_effect], ["T50.7", "X44.-", "Y50.0"]);
  const g = find(1605, "glycol (monoacetate) (monobutyl ether) (monoethyl ether)");
  assert.equal(g.poisoning_chapter19, "T52.3");
  assert.equal(find(1605, "dioxide").poisoning_chapter19, "T52.8");
  assert(rows[g.parent].name_en.startsWith("Diethylene"));
  assert(!find(1605, "(monobutyl ether)"));
});

test("cross-reference row does not inherit the adjacent entry's codes; later-edition code is labeled", () => {
  const fields = ["poisoning_chapter19", "accidental", "intentional_self_harm", "undetermined_intent", "treatment_adverse_effect"];
  const ref = find(1648, "Chloroethane, Chlorethyl - see Ethyl, chloride");
  const next = find(1648, "Chloroethylene");
  const carbolic = find(1679, "Carbolic acid (see Phenol)");
  assert.deepEqual(fields.map(f => ref[f]), ["", "", "", "", ""]);
  assert.deepEqual(fields.map(f => next[f]), ["T53.6", "X46.-", "X66.-", "Y16.-", ""]);
  assert.deepEqual(fields.map(f => carbolic[f]), ["T54.0", "X49.-", "X69.-", "Y19.-", ""]);
  assert.equal(carbolic.who, undefined);
});

test("Hydroxyquinoline continuation belongs to one coded entry and Oxitriptan preserves source wording", () => {
  const q = find(1667, "Hydroxyquinoline (derivatives) NEC, Oxyquinoline (derivatives)");
  assert.equal(q.name_zh, "羟喹啉(衍生物)NEC(抗寄生虫药)");
  assert.deepEqual([q.poisoning_chapter19, q.accidental, q.intentional_self_harm, q.undetermined_intent, q.treatment_adverse_effect],
    ["T37.8", "X44.-", "X64.-", "Y14.-", "Y41.8"]);
  assert(!rows.some(r => r.name_zh === "羟丙酮(抗寄生虫药)"));
  assert.equal(find(1667, "Oxitriptan").name_zh, "羟色氨酸(抗抑郁药，镇癫痫药)");
});
