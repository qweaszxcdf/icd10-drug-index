import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
const code = html.match(/<script>\s*([\s\S]+?)<\/script>/)?.[1];
assert.ok(code, "built entry point includes the inline index");
const plan = JSON.parse(await readFile(new URL("../data/who-2019-overlay.json", import.meta.url), "utf8"));
const records = JSON.parse(code.match(/const DATA = (\[.*\]);\n/)?.[1]);

function search(query) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, { addEventListener() {}, style: {}, value: "" });
      return elements.get(id);
    },
  };
  const window = { location: { search: "?q=" + encodeURIComponent(query) }, addEventListener() {} };
  runInNewContext(code, { document, window, URLSearchParams, console: { error(error) { throw error; } } });
  return { html: elements.get("results").innerHTML, summary: elements.get("meta").textContent };
}

test("original entry contains the reviewed overlay without treating deleted rows as active", () => {
  assert.equal(records.length, plan.counts.active + plan.counts.retired);
  const deleted = records.filter((row) => row.who?.action === "delete");
  assert.deepEqual(deleted.map((row) => row.name_en), ["vapour", "Smoke NEC"]);
  assert.match(search("").summary, new RegExp(`共 ${plan.counts.active} 条记录`));
  assert.doesNotMatch(search("Smoke NEC").html || "", /who-deleted/);
  const context = search("Cochineal");
  assert.match(context.summary, /找到 1 条/);
  assert.match(context.html, /Cochineal[\s\S]+who-deleted[\s\S]+Smoke NEC/);
  assert.match(context.html, /historical-code-link" href="[^"]*code=X47"/);
  assert.match(context.html, /aria-label="已删除条目编码 X47\.-/);
});

test("an old matrix code is a search alias and historical link, with actual field dates", () => {
  const result = search("Formalin X67.-");
  assert.match(result.summary, /找到 1 条/);
  assert.match(result.html, /datetime="2006-01"/);
  assert.match(result.html, /datetime="2019-01"/);
  assert.match(result.html, /href="[^"]*code=X67\.8/);
  assert.match(result.html, /historical-code-link" href="[^"]*code=X67"/);
  assert.match(result.html, /aria-label="原编码 X67\.-/);
  assert.match(result.html, /child who-deleted[\s\S]+vapour/);
});

test("new rows link only current codes and do not invent a source page", () => {
  const row = records.find((r) => r.name_en === "Gammahydroxybutyric acid" && r.who?.action === "append");
  assert.ok(row);
  assert.ok(!row.page);
  const result = search(row.name_en);
  assert.match(result.html, /datetime="2019-01"/);
  assert.doesNotMatch(result.html, /第 0 页/);
});
