import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
const read=path=>JSON.parse(readFileSync(path,"utf8"));
const original=read("package-lock.json");
const run=(args,allowed=[0])=>{
 const r=spawnSync("npm",args,{stdio:"inherit",timeout:180000});
 if(!allowed.includes(r.status))throw Error("candidate resolution failed");
};
// Audit identifies Next 16.5.1 as the fixed release. Keep the matching lint
// config, prohibit force/downgrades, and do not publish from this runner.
run(["install","--package-lock-only","--ignore-scripts","--save-exact","next@16.5.1","--no-audit","--no-fund"]);
run(["install","--package-lock-only","--ignore-scripts","--save-dev","--save-exact","eslint-config-next@16.5.1","--no-audit","--no-fund"]);
run(["audit","fix","--package-lock-only","--ignore-scripts","--no-fund"],[0,1]);
const pkg=read("package.json"),updated=read("package-lock.json");
if(pkg.dependencies.next!=="16.5.1"||pkg.devDependencies["eslint-config-next"]!=="16.5.1"||pkg.dependencies.exceljs!=="^4.4.0")throw Error("unexpected direct dependency change");
const diff={packageJson:pkg,metadata:Object.fromEntries(Object.entries(updated).filter(([k])=>k!=="packages")),packages:{}};
for(const k of new Set([...Object.keys(original.packages),...Object.keys(updated.packages)])){
 if(JSON.stringify(original.packages[k])!==JSON.stringify(updated.packages[k]))diff.packages[k]=updated.packages[k]??null;
}
const json=JSON.stringify(diff);
const encoded=Buffer.from(json).toString("base64");
const digest=createHash("sha256").update(json).digest("hex");
console.log("IF_AUTO_CANDIDATE_DIGEST "+digest);
for(let i=0;i<encoded.length;i+=3000)console.log("IF_AUTO_CANDIDATE_CHUNK "+String(i/3000).padStart(5,"0")+" "+encoded.slice(i,i+3000));
console.log("IF_AUTO_CANDIDATE_END "+Math.ceil(encoded.length/3000));
