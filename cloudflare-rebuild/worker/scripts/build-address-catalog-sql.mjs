/**
 * Build a deterministic SQL import for the public Turkish address catalog.
 * The input is validated before output creation; no network or database access occurs.
 *
 * Usage:
 *   node cloudflare-rebuild/worker/scripts/build-address-catalog-sql.mjs catalog.json address-catalog.sql
 *
 * CLI mode enforces the verified source counts (81 provinces, 973 districts, 32,254 neighborhoods).
 * Output is insert-only and intended for a fresh, isolated preview database.
 */
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { validateAddressCatalog } from "./validate-address-catalog.mjs";

function sqlText(value) {
  return "'" + value.replaceAll("'", "''") + "'";
}

function sqlInteger(value) {
  return value === undefined || value === null ? "NULL" : String(value);
}

export function buildAddressCatalogSql(data, { enforceExpectedCounts = true } = {}) {
  const validation = validateAddressCatalog(data, { enforceExpectedCounts });
  if (!validation.ok) {
    const error = new Error("Address catalog validation failed");
    error.validation = validation;
    throw error;
  }

  const lines = [
    "-- Generated from a validated address catalog export.",
    "-- Insert-only: apply to an EMPTY, isolated preview database.",
    "-- No customer or policy data belongs in this file.",
    "PRAGMA foreign_keys = ON;",
    "BEGIN;",
  ];

  for (const row of data.provinces) {
    lines.push(
      "INSERT INTO provinces (id, external_id, name) VALUES (" +
      [sqlInteger(row.id), sqlInteger(row.external_id), sqlText(row.name)].join(", ") +
      ");"
    );
  }
  for (const row of data.districts) {
    lines.push(
      "INSERT INTO districts (id, external_id, province_id, name) VALUES (" +
      [sqlInteger(row.id), sqlInteger(row.external_id), sqlInteger(row.province_id), sqlText(row.name)].join(", ") +
      ");"
    );
  }
  for (const row of data.neighborhoods) {
    lines.push(
      "INSERT INTO neighborhoods (id, external_id, district_id, name) VALUES (" +
      [sqlInteger(row.id), sqlInteger(row.external_id), sqlInteger(row.district_id), sqlText(row.name)].join(", ") +
      ");"
    );
  }
  lines.push("COMMIT;", "");
  return { sql: lines.join("\n"), counts: validation.counts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) {
    console.error("Usage: node build-address-catalog-sql.mjs <catalog.json> <output.sql>");
    process.exitCode = 2;
  } else {
    try {
      const data = JSON.parse(await readFile(inputPath, "utf8"));
      const result = buildAddressCatalogSql(data);
      // Exclusive creation avoids silently overwriting an earlier export artifact.
      await writeFile(outputPath, result.sql, { encoding: "utf8", flag: "wx" });
      console.log(JSON.stringify({ ok: true, outputPath, counts: result.counts }, null, 2));
    } catch (error) {
      if (error?.validation) {
        console.error(JSON.stringify({ ok: false, errors: error.validation.errors, counts: error.validation.counts }, null, 2));
      } else {
        console.error("Unable to build address catalog SQL:", error instanceof Error ? error.message : "invalid input");
      }
      process.exitCode = 1;
    }
  }
}
