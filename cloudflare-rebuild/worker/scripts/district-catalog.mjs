import { createHash } from "node:crypto";
import { validateAddressCatalog } from "./validate-address-catalog.mjs";

export function packCatalog(data, { enforceExpectedCounts = true } = {}) {
  if (!validateAddressCatalog(data, { enforceExpectedCounts }).ok) throw Error("Invalid catalogue");
  const grouped = new Map(data.districts.map(d => [d.id, []]));
  const rows = [...data.neighborhoods].sort((a,b) => a.id - b.id);
  const digest = createHash("sha256").update(rows.map(n =>
    [n.id, n.external_id, n.district_id, n.name].join("|")).join("\n")).digest("hex");
  for (const row of rows) grouped.get(row.district_id).push([row.id, row.external_id ?? null, row.name]);
  const directories = Array.from(grouped, ([district_id, entries]) => {
    const json = JSON.stringify(entries);
    if (Buffer.byteLength(json) > 1000000) throw Error("District exceeds the import size limit");
    return { district_id, entries: json, entry_count: entries.length };
  });
  return { directories, digest };
}
