import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readdir,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createAlertJournal} from "./preview-alert-journal.mjs";
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),"if-auto-alert-"));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
test("one incident per state across restarts, recovery and repeat incident",async t=>{
 const dir=await fixture(t);
 let j=await createAlertJournal(dir);
 assert.equal((await j.observe("preview_idle")).recorded,false);
 assert.equal((await j.observe("bridge_unavailable")).event.kind,"incident");
 assert.equal((await j.observe("bridge_unavailable")).recorded,false);
 j=await createAlertJournal(dir);
 assert.equal((await j.observe("bridge_unavailable")).recorded,false);
 assert.equal((await j.observe("manual_review_required")).event.state,"manual_review_required");
 assert.equal((await j.observe("preview_stopped")).event.kind,"recovery");
 assert.equal((await j.observe("preview_idle")).recorded,false);
 assert.equal((await j.observe("bridge_unavailable")).recorded,true);
 const files=await readdir(dir);assert.equal(files.length,4);
 for(const name of files){const r=JSON.parse(await readFile(join(dir,name),"utf8"));assert.deepEqual(Object.keys(r),["version","sequence","kind","state","purchaseAuthorized"]);assert.equal(r.purchaseAuthorized,false);}
});
test("corruption or arbitrary input blocks alert writer",async t=>{
 const dir=await fixture(t),j=await createAlertJournal(dir);
 await assert.rejects(()=>j.observe("PRIVATE_CUSTOMER"));
 await j.observe("unexpected_gate_open");await writeFile(join(dir,"0001.json"),"{");
 await assert.rejects(()=>createAlertJournal(dir));await assert.rejects(()=>j.observe("preview_idle"));
});
