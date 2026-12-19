// Search editorial metadata is independent of rendering and coding history.
import { readFileSync } from "node:fs";

const fields = new Set(["poisoning_chapter19", "accidental", "intentional_self_harm",
  "undetermined_intent", "treatment_adverse_effect"]);

function resolveIdentity(records, identity) {
  const matches = records.filter(row => {
    let current = row;
    for (const [page, zh, en, code] of [...identity].reverse()) {
      if (!current || current.who?.action === "delete" || current.page !== page ||
          current.name_zh !== zh || current.name_en !== en || current.poisoning_chapter19 !== code) return false;
      current = records[current.parent];
    }
    return !current;
  });
  if (matches.length !== 1 || matches[0].who) {
    throw new Error("Search metadata identity mismatch: " + JSON.stringify(identity));
  }
  return matches[0];
}

function textList(value) {
  if (!Array.isArray(value) || !value.length || value.some(v => typeof v !== "string" || !v))
    throw new Error("Invalid search terms");
  return value;
}

export function projectSearch(records) {
  const manifest = JSON.parse(readFileSync(new URL("../data/search-rules.json", import.meta.url), "utf8"));
  for (const { identity, terms, scope } of manifest.aliases) {
    const row = resolveIdentity(records, identity);
    if (scope !== "row" && scope !== "path") throw new Error("Invalid alias scope");
    const key = scope === "row" ? "directSearchAliases" : "searchAliases";
    if (row[key]) throw new Error("Duplicate alias rule");
    row[key] = textList(terms);
  }

  // Literal source errata are documented once in the existing evidence manifest,
  // never searched or linked as assigned historical codes.
  const differences = JSON.parse(readFileSync(new URL("../data/fifth-edition-cells.json", import.meta.url), "utf8"));
  for (const d of differences.filter(x => x.printErratum)) {
    const entries = Object.entries(d.source);
    const hits = records.filter(r => r.page === Number(d.page) && r.level === Number(d.level) &&
      r.name_zh === d.name_zh && r.name_en === d.name_en);
    if (hits.length !== 1 || hits[0].who || entries.length !== 1)
      throw new Error("Printed erratum identity mismatch: " + d.name_en);
    const [field, invalid] = entries[0];
    if (!fields.has(field) || hits[0][field] !== d.effective[field] || invalid === hits[0][field])
      throw new Error("Printed erratum value mismatch: " + d.name_en);
    hits[0].sourceMisprints = { [field]: invalid };
  }

  // Only declarative literal terms are included in the SPA. Exclusive matches
  // are attached to verified row identities, not hard-coded page predicates.
  const { joinedTerms, numericTerms, exclusiveTerms } = manifest.queryRules;
  for (const { prefixes, suffixes } of joinedTerms) { textList(prefixes); textList(suffixes); }
  for (const { labels, numbers, reverse } of numericTerms) {
    textList(labels); textList(numbers);
    if (typeof reverse !== "boolean") throw new Error("Invalid numeric term direction");
  }
  const ids = new Set();
  const exclusiveQueries = exclusiveTerms.map(({ id, labels, number, queryLabelAliases, identity }) => {
    textList(labels);
    if (typeof id !== "string" || !id || ids.has(id) || typeof number !== "string" || !/^\d+$/u.test(number) ||
        Object.entries(queryLabelAliases).some(([alias, label]) => !labels.includes(alias) || !labels.includes(label)))
      throw new Error("Invalid exclusive query rule");
    ids.add(id);
    const row = resolveIdentity(records, identity);
    if (row.exclusiveSearchGroup) throw new Error("Duplicate exclusive query target");
    row.exclusiveSearchGroup = id;
    return { id, labels, number, queryLabelAliases };
  });
  return { joinedTerms, numericTerms, exclusiveQueries };
}
