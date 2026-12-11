import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readFile,writeFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {beginPilotJournal,readPilotJournal,stopPilotAtPreview} from "./pilot-journal.mjs";
async function fixture(t){const root=await mkdtemp(join(tmpdir(),"if-auto-pilot-"));t.after(()=>rm(root,{recursive:true,force:true}));return join(root,"active");}
const report={startDateVerified:true,endDateVerified:true,firstName:"NOT_FOR_JOURNAL"};
const quote={quotePerformed:true,purchasePerformed:false};
const preview={mode:"observed_credit_preview",status:"candidate_identified",purchasePerformed:false,financialInputsVerified:false,eligibilityVerified:false,candidate:{cents:41400}};
test("exclusive pilot and explicit stop before purchase; no personal or financial fields in journal",async t=>{
 const dir=await fixture(t);
 const attempts=await Promise.allSettled([beginPilotJournal(dir),beginPilotJournal(dir)]);
 assert.equal(attempts.filter(a=>a.status==="fulfilled").length,1);
 const j=attempts.find(a=>a.status==="fulfilled").value;
 await j.advance("form_verified");await j.advance("quote_verified");
 const end=await stopPilotAtPreview(j,report,quote,preview);
 assert.equal(end.status,"preview_stopped");assert.equal(end.purchaseAuthorized,false);
 assert.deepEqual(await readPilotJournal(dir),end);
 for(let i=0;i<5;i++){const content=await readFile(join(dir,"0"+i+".json"),"utf8");assert(!content.includes("NOT_FOR_JOURNAL"));assert(!content.includes("41400"));assert.equal(JSON.parse(content).purchaseAuthorized,false);}
 await assert.rejects(()=>beginPilotJournal(dir));
 await assert.rejects(()=>j.advance("purchase_authorized"));
});
test("crash and partial write retain the pilot lock, no automatic retry",async t=>{
 const dir=await fixture(t),j=await beginPilotJournal(dir);await j.advance("form_verified");
 assert.equal((await readPilotJournal(dir)).status,"manual_review_required");await assert.rejects(()=>beginPilotJournal(dir));
 await writeFile(join(dir,"02.json"),'{"version":');assert.equal((await readPilotJournal(dir)).status,"manual_review_required");
});
test("invalid transition, unsafe preview and empty crash directory fail closed",async t=>{
 const dir=await fixture(t),j=await beginPilotJournal(dir);
 await assert.rejects(()=>j.advance("quote_verified"));
 await j.advance("form_verified");await j.advance("quote_verified");
 assert.equal((await stopPilotAtPreview(j,report,quote,{...preview,financialInputsVerified:true})).status,"blocked");
 assert.equal((await readPilotJournal(dir)).status,"blocked");
 const other=dir+"-empty";await mkdir(other);assert.equal((await readPilotJournal(other)).status,"manual_review_required");await assert.rejects(()=>beginPilotJournal(other));
});
