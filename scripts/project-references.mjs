// Resolve editorial reference spans only after building the active edition's
// hierarchy. A correction's identity and span must still match exactly;
// never silently attach a stale rule to a different source or target.
function findRow(records, identity, role, id) {
  const keys = ["page", "name_zh", "name_en", "poisoning_chapter19", "parent_name_en"];
  if (!identity || Object.keys(identity).length !== keys.length ||
      !keys.every(key => Object.hasOwn(identity, key))) {
    throw new Error(`Reference rule ${id}: incomplete ${role} identity`);
  }
  const { parent_name_en, ...fields } = identity;
  const hits = records.filter(row => row.who?.action !== "delete" &&
    Object.entries(fields).every(([key, value]) => row[key] === value) &&
    (parent_name_en === null ? row.parent === null : records[row.parent]?.name_en === parent_name_en));
  if (hits.length !== 1) throw new Error(`Reference rule ${id}: expected one ${role}, got ${hits.length}`);
  return hits[0];
}

export function projectReferences(records, rules) {
  for (const { id, source, target, labels } of rules) {
    const from = findRow(records, source, "source", id);
    const to = findRow(records, target, "target", id);
    if (from === to) throw new Error(`Reference rule ${id}: self-reference`);
    if (!labels || !Object.keys(labels).length) throw new Error(`Reference rule ${id}: missing spans`);
    for (const [language, { prefix, label, suffix = "" }] of Object.entries(labels)) {
      if (!["zh", "en"].includes(language) || typeof label !== "string" || !label || typeof prefix !== "string" || typeof suffix !== "string" ||
          from[`name_${language}`] !== prefix + label + suffix || from.references?.[language]) {
        throw new Error(`Reference rule ${id}: invalid or duplicate ${language} span`);
      }
      from.references ??= {};
      from.references[language] = [{start: prefix.length, end: prefix.length + label.length,
        target: label, position: to.index}];
    }
  }
  return records;
}
