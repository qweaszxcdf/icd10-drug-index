import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = name => readFile(new URL("../" + name, import.meta.url), "utf8");
test("the SPA template consumes metadata instead of identifying individual drug rows", async () => {
  const template = await read("template/index.template.html");
  // These names and examples used to drive runtime branches. Also reject the
  // patterns that would smuggle in an entirely new page/name/assignment rule.
  assert.doesNotMatch(template, /SOURCE_REFERENCE_CORRECTIONS|editionSupplement|Etersalate|Eprazinone|Amobarbital|Carbolic acid|Quar?ternary ammonium|phophorated|immunoglobulin|adrenoreceptor|hypochlorite|Glyphylline|Paint、Varnish|ivermectin|多粘菌素|维生素|vitamin|iodine|xenon/iu);
  assert.doesNotMatch(template, /\.(?:page|name_en|name_zh|poisoning_chapter19)\s*[!=]==?\s*(?:"[^"]+"|'[^']+'|\d+)|\b[TXY]\d\d\.[\d-]/u);
});

test("every inline slot is required exactly once and source text cannot introduce slots", async () => {
  const { embedInlineData } = await import("../scripts/embed-inline.mjs");
  const bindings = { __ICD10_DATA__: ["__PRINTED_PAGE_OFFSET__", "$&", "</script>"], "/*__SEARCH_RULES__*/": {}, __PRINTED_PAGE_OFFSET__: 8 };
  const template = await read("template/index.template.html");
  for (const key of Object.keys(bindings)) {
    for (const malformed of [template.replace(key, "__TYPO__"), template + key])
      assert.throws(() => embedInlineData(malformed, bindings), /exactly one template slot/u);
  }
  assert.ok(embedInlineData(template, bindings).includes('["__PRINTED_PAGE_OFFSET__","$&","\\u003c/script>"]'));
});
