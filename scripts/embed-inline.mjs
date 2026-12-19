function serializeForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

// Locate every slot in the original template before inserting any values.
export function embedInlineData(template, bindings) {
  const slots = Object.entries(bindings).map(([key, value]) => {
    const start = template.indexOf(key);
    if (start < 0 || start !== template.lastIndexOf(key))
      throw new Error("Expected exactly one template slot: " + key);
    return { start, end: start + key.length, value };
  }).sort((a, b) => a.start - b.start);
  let cursor = 0, html = "";
  for (const {start, end, value} of slots) {
    html += template.slice(cursor, start) + serializeForInlineScript(value);
    cursor = end;
  }
  return html + template.slice(cursor);
}
