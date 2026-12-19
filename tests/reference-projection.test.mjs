import test from "node:test";
import assert from "node:assert/strict";
import { projectReferences } from "../scripts/project-references.mjs";

const rows = () => [
  {index: 0, page: 100, parent: null, name_en: "parent", name_zh: "父级", poisoning_chapter19: ""},
  {index: 1, page: 100, parent: 0, name_en: "other-see Target, or remainder", name_zh: "现译名 目标", poisoning_chapter19: ""},
  {index: 2, page: 101, parent: null, name_en: "Target", name_zh: "目标", poisoning_chapter19: "T00"},
  {index: 3, page: 102, parent: null, name_en: "Target", name_zh: "目标", poisoning_chapter19: "T00"},
];
const rule = () => ({id: "test",
  source: {page:100, name_en:"other-see Target, or remainder", name_zh:"现译名 目标", poisoning_chapter19:"", parent_name_en:"parent"},
  target: {page:101, name_en:"Target", name_zh:"目标", poisoning_chapter19:"T00", parent_name_en:null},
  labels: {en:{prefix:"other-see ", label:"Target", suffix:", or remainder"}, zh:{prefix:"现译名 ", label:"目标"}},
});

test("project exact editorial reference ranges after hierarchy and preserve outside text", () => {
  const records = projectReferences(rows(), [rule()]);
  assert.deepEqual(records[1].references, {
    en: [{start:10, end:16, target:"Target", position:2}],
    zh: [{start:4, end:6, target:"目标", position:2}],
  });
  assert.equal(records[1].name_en, "other-see Target, or remainder");
  assert.equal(records[3].references, undefined);
});

test("reference projection rejects stale, ambiguous, malformed and retired identities", () => {
  const stale = rows(); stale[1].parent = null;
  assert.throws(() => projectReferences(stale, [rule()]), /expected one source, got 0/u);
  const ambiguous = rows(); ambiguous[3].page = 101;
  assert.throws(() => projectReferences(ambiguous, [rule()]), /expected one target, got 2/u);
  const retired = rows(); retired[2].who = {action: "delete"};
  assert.throws(() => projectReferences(retired, [rule()]), /expected one target, got 0/u);
  const malformed = rule(); delete malformed.source.parent_name_en;
  assert.throws(() => projectReferences(rows(), [malformed]), /incomplete source identity/u);
  const wrongSpan = rule(); wrongSpan.labels.en.suffix = "";
  assert.throws(() => projectReferences(rows(), [wrongSpan]), /invalid or duplicate en span/u);
});
