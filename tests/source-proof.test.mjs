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
  assert.equal(g.poisoning_chapter19, "T52.8");
  assert(rows[g.parent].name_en.startsWith("Diethylene"));
  assert(!find(1605, "(monobutyl ether)"));
});
