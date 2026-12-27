import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const defaultConfigPath = fileURLToPath(new URL("../wrangler.toml", import.meta.url));

function sectionValues(config, section, key) {
  const lines = config.split("\n");
  let currentSection = "";
  const matches = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const sectionMatch = line.match(/^\[\[?([^\]]+)\]\]?$/);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }
    if (currentSection !== section || !line || line.startsWith("#")) continue;
    const assignment = line.match(new RegExp("^" + key + "\\s*=\\s*(.*)$"));
    if (!assignment) continue;
    const value = assignment[1].trim();
    if (!(value.startsWith('"') && value.endsWith('"'))) return null;
    matches.push(value.slice(1, -1));
  }
  return matches;
}

function quotedValue(config, section, key) {
  const matches = sectionValues(config, section, key);
  // Reject duplicate keys rather than silently trusting whichever appears first.
  return matches?.length === 1 ? matches[0] : null;
}

export function validatePreviewConfig(config) {
  const errors = [];
  const appEnv = quotedValue(config, "vars", "APP_ENV");
  const databaseBinding = quotedValue(config, "d1_databases", "binding");
  const databaseName = quotedValue(config, "d1_databases", "database_name");
  const databaseId = quotedValue(config, "d1_databases", "database_id");
  const bucketBinding = quotedValue(config, "r2_buckets", "binding");
  const bucketName = quotedValue(config, "r2_buckets", "bucket_name");
  const origins = quotedValue(config, "vars", "ALLOWED_ORIGINS");
  const workerName = quotedValue(config, "", "name");
  const accountId = quotedValue(config, "", "account_id");
  const authEnabled = quotedValue(config, "vars", "ENABLE_PREVIEW_AUTH");
  const authOrigin = quotedValue(config, "vars", "AUTH_ORIGIN");

  if (workerName !== "if-sigorta-api-preview") errors.push("Worker name must be if-sigorta-api-preview");
  if (accountId !== "0df3e42981e9643906980d94796acba3") errors.push("Cloudflare account must match the provisioned preview account");
  if (authEnabled !== "true" && authEnabled !== "false") errors.push("ENABLE_PREVIEW_AUTH must be explicit");
  for (const setting of ["ENABLE_PREVIEW_DELIVERY","ENABLE_PREVIEW_REMINDERS"]) {
    if (quotedValue(config,"vars",setting) !== "false") errors.push(setting + " must be disabled for the automated preview");
  }
  if (authEnabled === "true" && authOrigin !== "https://if-sigorta-api-preview.djamenivan12.workers.dev") {
    errors.push("AUTH_ORIGIN must be the isolated preview Worker origin");
  }
  if (/^\s*AUTH_RATE_LIMIT_KEY\s*=/m.test(config)) errors.push("AUTH_RATE_LIMIT_KEY must be a Worker secret");
  if (!/^\[vars\]/m.test(config) || appEnv !== "preview") errors.push("APP_ENV must be preview");
  if (!/^\s*workers_dev\s*=\s*true\s*$/im.test(config)) {
    errors.push("workers_dev must be true for isolated preview deployment");
  }
  if (/^\s*(?:route|routes|custom_domain)\s*=/im.test(config) ||
      /^\s*\[+\s*(?:routes|env\.production(?:\.routes)?)\s*\]+\s*$/im.test(config)) {
    errors.push("preview config must not define production routes or environments");
  }
  if (databaseBinding !== "DB") errors.push("D1 binding must be DB");
  if (databaseName !== "if-sigorta-preview") errors.push("database_name must be if-sigorta-preview");
  if (!databaseId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(databaseId)) {
    errors.push("database_id must be a real preview D1 UUID; placeholder configuration is not deployable");
  }
  else if (databaseId !== "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b") errors.push("D1 must match the provisioned preview database");
  if (bucketBinding !== "DOCUMENTS") errors.push("R2 binding must be DOCUMENTS");
  if (bucketName !== "if-sigorta-preview-documents") errors.push("bucket_name must be the preview-only R2 bucket");
  if (origins !== "https://if-sigorta-api-preview.djamenivan12.workers.dev") errors.push("ALLOWED_ORIGINS must be the exact approved origin list");
  if ((sectionValues(config, "d1_databases", "database_id") ?? []).some((value) => /production/i.test(value))) {
    errors.push("production database identifiers are forbidden in this preview config");
  }
  if ((sectionValues(config, "r2_buckets", "bucket_name") ?? []).some((value) => /production/i.test(value))) {
    errors.push("production R2 bucket names are forbidden in this preview config");
  }

  return { ok: errors.length === 0, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const configPath = process.argv[2] ?? defaultConfigPath;
  try {
    const result = validatePreviewConfig(readFileSync(configPath, "utf8"));
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error("Unable to read preview config:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 2;
  }
}
