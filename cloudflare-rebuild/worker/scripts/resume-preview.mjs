import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validatePreviewConfig } from "./assert-preview-config.mjs";

if (!process.argv.includes("--remote-preview")) throw Error("Pass --remote-preview to run");
const config=readFileSync("wrangler.toml","utf8");
const check=validatePreviewConfig(config);
if(!check.ok || !/^account_id = "0df3e42981e9643906980d94796acba3"$/m.test(config) ||
   !/^database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"$/m.test(config)) {
  throw Error("Preview resource validation failed");
}
const run=(args)=>execFileSync(process.execPath,args,{stdio:"inherit",env:{...process.env,CI:"true"}});
const wrangler=resolve("node_modules/wrangler/bin/wrangler.js");
const cf=(args)=>run([wrangler,...args,"--config=wrangler.toml"]);
// A failed migration stops the script before the Worker is deployed.
cf(["d1","migrations","list","if-sigorta-preview","--remote"]);
cf(["d1","migrations","apply","if-sigorta-preview","--remote"]);
cf(["deploy"]);
const origin="https://if-sigorta-api-preview.djamenivan12.workers.dev";
for(const path of ["/health","/ready"]){
  const r=await fetch(origin+path);if(!r.ok)throw Error(path+" returned "+r.status);
  const body=await r.json();if(!body.ok)throw Error(path+" is not ready");
}
for(const script of ["smoke-preview-requests.mjs","smoke-preview-auth.mjs","smoke-preview-partner.mjs"]){
  run(["--experimental-strip-types",resolve("scripts",script),"--remote-preview"]);
}
