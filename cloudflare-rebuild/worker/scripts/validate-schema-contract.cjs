/* eslint @typescript-eslint/no-require-imports: "off" -- This script is intentionally CommonJS (.cjs). */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "../../..");
const fixturesDir = path.join(root, "tests", "fixtures");
const fixtureNames = [
  "accounting-schema.json",
  "document-workflow-schema.json",
  "payment-decision-schema.json",
  "price-grid-schema.json",
];

const merged = new Map();
for (const name of fixtureNames) {
  const file = path.join(fixturesDir, name);
  assert.ok(fs.existsSync(file), `Missing source fixture: ${name}`);
  const schema = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.ok(schema && typeof schema === "object", `Invalid schema object: ${name}`);

  for (const [table, definition] of Object.entries(schema)) {
    assert.ok(definition && typeof definition === "object", `${name}: invalid table ${table}`);
    assert.ok(definition.properties && typeof definition.properties === "object", `${name}: ${table} has no properties`);
    assert.ok(Array.isArray(definition.required), `${name}: ${table} has no required list`);

    for (const column of definition.required) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(definition.properties, column),
        `${name}: ${table} marks missing property '${column}' as required`,
      );
    }

    if (!merged.has(table)) merged.set(table, new Map());
    const columns = merged.get(table);
    for (const [column, property] of Object.entries(definition.properties)) {
      if (!columns.has(column)) columns.set(column, { format: new Set(), type: new Set() });
      const record = columns.get(column);
      if (typeof property.format === "string") record.format.add(property.format);
      if (typeof property.type === "string") record.type.add(property.type);
    }
  }
}

const conflicts = [];
for (const [table, columns] of merged) {
  for (const [column, attributes] of columns) {
    for (const [attribute, values] of Object.entries(attributes)) {
      if (values.size > 1) conflicts.push({ table, column, attribute, values: [...values] });
    }
  }
}

console.log("Schema fixture contract check");
console.log(`Fixtures checked: ${fixtureNames.length}`);
console.log(`Tables represented: ${merged.size}`);
console.log(`Columns represented: ${[...merged.values()].reduce((sum, columns) => sum + columns.size, 0)}`);
if (conflicts.length) {
  console.error("Cross-fixture type/format differences need review:");
  for (const conflict of conflicts) console.error(JSON.stringify(conflict));
  process.exitCode = 1;
} else {
  console.log("No cross-fixture type/format conflicts found.");
}
console.log("IMPORTANT: this validates only checked-in partial fixtures; it is not a full production schema export and does not authorize migration or cutover.");
