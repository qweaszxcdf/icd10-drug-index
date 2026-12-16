import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const entry = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
const script = entry.match(/<script>\s*([\s\S]+?)<\/script>/u)[1];

function open(query = "", inline = script, url = "https://index.invalid/?" + new URLSearchParams({ q: query })) {
  const elements = new Map();
  const el = (id) => elements.get(id) ?? elements.set(id, {
    value: "", style: {}, focus() {}, addEventListener(name, listener) { this[name] = listener; },
  }).get(id);
  const context = {
    document: { getElementById: el }, URL, URLSearchParams, console,
    location: new URL(url), scrollTo() {},
  };
  const history = { pushState(_state, _title, href) {
    context.location = new URL(href);
    context.window.location = context.location;
  } };
  context.history = history;
  context.window = { location: context.location, history, scrollTo() {}, addEventListener() {} };
  runInNewContext(inline, context);
  return {
    html: () => el("results").innerHTML,
    count: () => el("meta").textContent,
    url: () => new URL(context.location.href),
    click(position, attr) {
      const key = attr === "data-pos" ? "pos" : "focusPosition";
      el("results").click({ target: {
        closest(selector) { return selector === "[" + attr + "]" ? { dataset: { [key]: String(position) } } : null; },
      } });
    },
  };
}

test("drug search width-folds, treats B12 as text and ranks assigned category codes over prefixes", () => {
  assert.equal(open("Ｘ４６").html(), open("X46").html());
  assert.match(open("X46").html().split("</article>", 1)[0], /refrigerant/u);
  assert.equal(open("钴胺素［钴维生素］").count(), open("钴胺素[钴维生素]").count());
  assert.match(open("B12").html(), /氰钴胺/u);
  assert.doesNotMatch(open("Formalin X47.- X67.8").html(), /<article/u);
  assert.match(open("Formalin X47.- X67.-").html(), /Formalin/u);
  assert.match(open("Formalin X47.8 X67.8").html(), /Formalin/u);
  assert.match(open("Formalin X47.-").html(), /historical-code-link" href="[^"]*code=X47"/u);
});

test("new drug focus survives moved duplicate-name rows; ambiguous old positions do not guess", () => {
  const records = [
    { index: 0, name_zh: "第一父项", name_en: "First branch", page: 1, level: 0, parent: null, children: [1] },
    { index: 1, name_zh: "同名", name_en: "Same", page: 1, level: 1, parent: 0, children: [], poisoning_chapter19: "T36.0" },
    { index: 2, name_zh: "第二父项", name_en: "Second branch", page: 2, level: 0, parent: null, children: [3] },
    { index: 3, name_zh: "同名", name_en: "Same", page: 2, level: 1, parent: 2, children: [], poisoning_chapter19: "T37.0" },
  ];
  const fixture = script.replace(/const DATA = \[.*\];/u, "const DATA = " + JSON.stringify(records) + ";");
  const exact = open("第一父项", fixture);
  exact.click(1, "data-focus-position");
  assert.match(exact.count(), /精准定位/u);
  assert.ok(exact.url().searchParams.get("entry"));
  const stale = exact.url();
  stale.searchParams.set("focus", "3");
  const restored = open("", fixture, stale);
  assert.match(restored.count(), /精准定位/u);
  assert.match(restored.html(), /code=T36\.0/u);
  assert.doesNotMatch(restored.html(), /code=T37\.0/u);
  stale.searchParams.delete("entry");
  assert.match(open("", fixture, stale).count(), /找到 2 条/u);
});
