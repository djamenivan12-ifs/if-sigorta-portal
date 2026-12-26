/**
 * Validate a proposed Turkish address-catalog JSON export before any D1 import.
 * Read-only: this script never connects to Cloudflare or writes to a database.
 *
 * Usage:
 *   node cloudflare-rebuild/worker/scripts/validate-address-catalog.mjs catalog.json
 *
 * Expected shape:
 * { "provinces":[{"id":1,"name":"..."}],
 *   "districts":[{"id":1,"province_id":1,"name":"..."}],
 *   "neighborhoods":[{"id":1,"district_id":1,"name":"..."}] }
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const EXPECTED_COUNTS = Object.freeze({
  provinces: 81,
  districts: 973,
  neighborhoods: 32068,
});

function isPositiveInteger(value) {
  // JSON exports must preserve PostgreSQL integer values as JSON numbers.
  // Do not silently coerce strings, booleans, or other values during import validation.
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function checkRows(rows, table, idField, parentTable, parentField, errors, { uniqueNames = false } = {}) {
  if (!Array.isArray(rows)) {
    errors.push(`Missing or invalid array: ${table}`);
    return;
  }
  const seenIds = new Set();
  const seenExternalIds = new Set();
  const seenNames = new Set();
  const parentIds = parentTable
    ? new Set(parentTable.filter((row) => row && typeof row === "object" && isPositiveInteger(row.id)).map((row) => row.id))
    : null;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const label = `${table}[${index}]`;
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isPositiveInteger(row[idField])) errors.push(`${label} has an invalid ${idField}`);
    const id = Number(row[idField]);
    if (isPositiveInteger(id) && seenIds.has(id)) errors.push(`${table} has duplicate id ${id}`);
    if (isPositiveInteger(id)) seenIds.add(id);
    if (row.external_id !== undefined && row.external_id !== null) {
      if (!isPositiveInteger(row.external_id)) errors.push(`${label} has an invalid external_id`);
      const externalId = Number(row.external_id);
      if (isPositiveInteger(externalId) && seenExternalIds.has(externalId)) errors.push(`${table} has duplicate external_id ${externalId}`);
      if (isPositiveInteger(externalId)) seenExternalIds.add(externalId);
    }
    if (typeof row.name !== "string" || !row.name.trim()) errors.push(`${label} has an empty name`);
    else if (uniqueNames && seenNames.has(row.name)) errors.push(`${table} has duplicate name ${JSON.stringify(row.name)}`);
    if (typeof row.name === "string" && row.name.trim() && uniqueNames) seenNames.add(row.name);
    if (parentTable) {
      const parentId = Number(row[parentField]);
      if (!isPositiveInteger(row[parentField]) || !parentIds.has(parentId)) {
        errors.push(`${label} references missing ${parentField}=${row[parentField]}`);
      }
    }
  }
}

export function validateAddressCatalog(data, { enforceExpectedCounts = true } = {}) {
  const errors = [];
  for (const table of Object.keys(EXPECTED_COUNTS)) {
    if (!Array.isArray(data?.[table])) {
      errors.push(`Missing or invalid array: ${table}`);
      continue;
    }
    if (enforceExpectedCounts && data[table].length !== EXPECTED_COUNTS[table]) {
      errors.push(`${table} count is ${data[table].length}; expected ${EXPECTED_COUNTS[table]}`);
    }
  }
  if (errors.some((error) => error.startsWith("Missing or invalid array:"))) {
    return { ok: false, errors, counts: {} };
  }
  checkRows(data.provinces, "provinces", "id", null, null, errors, { uniqueNames: true });
  checkRows(data.districts, "districts", "id", data.provinces, "province_id", errors);
  checkRows(data.neighborhoods, "neighborhoods", "id", data.districts, "district_id", errors);
  return {
    ok: errors.length === 0,
    errors,
    counts: Object.fromEntries(Object.keys(EXPECTED_COUNTS).map((table) => [table, data[table].length])),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const filename = process.argv[2];
  if (!filename) {
    console.error("Usage: node validate-address-catalog.mjs <catalog.json>");
    process.exitCode = 2;
  } else {
    try {
      const data = JSON.parse(await readFile(filename, "utf8"));
      const result = validateAddressCatalog(data);
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    } catch (error) {
      console.error(`Unable to validate catalog: ${error instanceof Error ? error.message : "invalid input"}`);
      process.exitCode = 2;
    }
  }
}
