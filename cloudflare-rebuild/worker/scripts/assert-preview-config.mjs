import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const defaultConfigPath = fileURLToPath(new URL("../wrangler.toml", import.meta.url));

function quotedValue(config, key) {
  const escapedKey = key.replace(/[.*+?^$\u007b\u007d()|[\]\\]/g, "\\$&");
  return config.match(new RegExp("^" + escapedKey + "\\s*=\\s*\\"([^\\"]*)\\"\\s*$", "m"))?.[1] ?? null;
}

export function validatePreviewConfig(config) {
  const errors = [];
  const appEnv = quotedValue(config, "APP_ENV");
  const databaseName = quotedValue(config, "database_name");
  const databaseId = quotedValue(config, "database_id");
  const bucketName = quotedValue(config, "bucket_name");
  const origins = quotedValue(config, "ALLOWED_ORIGINS");

  if (!/^\[vars\]/m.test(config) || appEnv !== "preview") errors.push("APP_ENV must be preview");
  if (databaseName !== "if-sigorta-preview") errors.push("database_name must be if-sigorta-preview");
  if (!databaseId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(databaseId)) {
    errors.push("database_id must be a real preview D1 UUID; placeholder configuration is not deployable");
  }
  if (bucketName !== "if-sigorta-preview-documents") errors.push("bucket_name must be the preview-only R2 bucket");
  if (origins !== "https://ifsigorta.com,https://www.ifsigorta.com") errors.push("ALLOWED_ORIGINS must be the exact approved origin list");
  if (/^database_id\s*=\s*".*production.*"$/im.test(config)) errors.push("production database identifiers are forbidden in this preview config");
  if (/^bucket_name\s*=\s*".*production.*"$/im.test(config)) errors.push("production R2 bucket names are forbidden in this preview config");

  return { ok: errors.length === 0, errors };
}

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) {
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
