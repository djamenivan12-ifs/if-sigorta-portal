import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readdir,readFile,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runSyntheticIssuance,recoverSyntheticIssuance} from "./synthetic-issuance.mjs";
async function setup(t){const root=await mkdtemp(join(tmpdir(),"if-auto-issuance-"));t.after(()=>rm(root,{recursive:true,force:true}));return root;}
const id="TEST-ABC12345";
test("one synthetic debit despite competing runs, stable recovery and two-year total",async t=>{
 const root=await setup(t),input={root,id,years:2};
 const results=await Promise.all([runSyntheticIssuance(input),runSyntheticIssuance(input)]);
 assert.equal(results.filter(x=>x.status==="synthetic_debit_matched").length,1);
 assert.equal(results.filter(x=>x.reason==="existing_or_unavailable_intent").length,1);
 const result=await recoverSyntheticIssuance(input);
 assert.equal(result.costCents,82800);assert.equal(result.purchasePerformed,false);assert.equal(result.authorizationGranted,false);
 assert.deepEqual(await recoverSyntheticIssuance(input),result);
 assert.equal((await readdir(join(root,id))).length,4);
});
test("crash after consumption but before debit stays locked, no new debit on recovery",async t=>{
 const root=await setup(t),input={root,id,years:1};
 assert.equal((await runSyntheticIssuance({...input,fault:"before_debit"})).status,"manual_review_required");
 assert.equal((await recoverSyntheticIssuance(input)).status,"manual_review_required");
 assert.equal((await runSyntheticIssuance(input)).status,"blocked");
 assert.deepEqual((await readdir(join(root,id))).sort(),["01-intent.json","02-consumed.json"]);
});
test("crash after debit recovers the same debit, never creates another",async t=>{
 const root=await setup(t),input={root,id,years:1};
 assert.equal((await runSyntheticIssuance({...input,fault:"after_debit"})).status,"manual_review_required");
 const path=join(root,id,"03-provider-debit.json"),before=await readFile(path,"utf8");
 assert.equal((await recoverSyntheticIssuance(input)).costCents,41400);
 assert.equal(await readFile(path,"utf8"),before);
 assert.equal((await runSyntheticIssuance(input)).status,"blocked");
});
test("tampered debit blocks recovery, wrong confirmation never creates intent",async t=>{
 const root=await setup(t),input={root,id,years:1};
 assert.equal((await runSyntheticIssuance({...input,fault:"bad_confirmation"})).reason,"confirmation_mismatch");
 assert.equal((await readdir(root)).length,0);
 await runSyntheticIssuance({...input,fault:"after_debit"});
 const path=join(root,id,"03-provider-debit.json"),record=JSON.parse(await readFile(path,"utf8"));
 await writeFile(path,JSON.stringify({...record,debitCents:record.debitCents+1}));
 assert.equal((await recoverSyntheticIssuance(input)).status,"manual_review_required");
 assert.equal((await runSyntheticIssuance(input)).status,"blocked");
 assert.equal((await runSyntheticIssuance({...input,id:"../real-client"})).status,"blocked");
});
