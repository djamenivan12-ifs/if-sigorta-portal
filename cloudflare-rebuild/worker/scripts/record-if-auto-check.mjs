import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validatePreviewConfig } from "./assert-preview-config.mjs";

// The only input is the operator's local, completed browser check. The
// status bearer cannot publish results. Never forward raw input to D1 or logs.
export function checkOutcome(input) {
  if (typeof input!=="string" || input.length>512) return null;
  const lines=input.trim().split(/\r?\n/);
  if (lines[0]==="SKYLINE_LOGIN_READY") lines.shift();
  if (lines.length!==1) return null;
  let r;
  try { r=JSON.parse(lines[0]); } catch { return null; }
  if (!r || Object.keys(r).sort().join(",")!=="canPurchase,canUpload,closed,reason,submitted,verified" ||
      r.submitted!==true || r.closed!==true || r.canPurchase!==false || r.canUpload!==false) return null;
  if (r.verified===true && r.reason==="dashboard_verified") return "verified_closed";
  if (r.verified===false && ["login_unconfirmed","challenge","closed_before_verification","operator_timeout"].includes(r.reason))
    return "unconfirmed_closed";
  return null;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv.length!==3 || process.argv[2]!=="--remote-preview" || process.stdin.isTTY)
    throw new Error("Pipe one supervised check with --remote-preview");
  const cwd=fileURLToPath(new URL("../",import.meta.url));
  const config=readFileSync(new URL("../wrangler.toml",import.meta.url),"utf8");
  if (!validatePreviewConfig(config).ok || !/^database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"$/m.test(config))
    throw new Error("Unexpected preview target");
  let body="";
  for await (const part of process.stdin.setEncoding("utf8")) {
    body+=part;
    if(body.length>512) throw new Error("Invalid check");
  }
  const outcome=checkOutcome(body);
  if (!outcome) throw new Error("No submitted and closed check to record");
  const sql="INSERT INTO if_auto_skyline_checks(id,outcome) VALUES('"+randomUUID()+"','"+outcome+"') RETURNING outcome";
  try {
    const result=execFileSync(process.execPath,["node_modules/wrangler/bin/wrangler.js","d1","execute",
      "if-sigorta-preview","--config=wrangler.toml","--remote","--json","--command",sql],
      {cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000});
    if (JSON.parse(result)[0]?.results?.[0]?.outcome!==outcome) throw new Error();
    console.log("Preview Skyline check recorded",outcome);
  } catch { throw new Error("Unable to confirm recording. Check the dashboard before any retry."); }
}
