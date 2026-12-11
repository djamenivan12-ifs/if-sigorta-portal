import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {startPreviewMonitor,validateMonitorConfiguration} from "./preview-monitor.mjs";
import {beginPilotJournal} from "./pilot-journal.mjs";
import {workerStatusResponse} from "./worker-status-contract.mjs";
const secret="b".repeat(64);
async function fixture(t,onObservation=async()=>{}){
 const root=await mkdtemp(join(tmpdir(),"if-auto-monitor-")),journalDir=join(root,"pilot");
 let enabled=false,requests=0,clock=Date.now();
 const bridge=createServer(async(req,res)=>{
  requests++;
  const response=await workerStatusResponse(new Request("http://127.0.0.1"+req.url,{method:req.method,headers:req.headers}),{secret,readStatus:async()=>({enabled,workerReady:false,revision:1})});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
 });
 await new Promise(resolve=>bridge.listen(0,"127.0.0.1",resolve));
 const baseUrl="http://127.0.0.1:"+bridge.address().port;
 const monitor=await startPreviewMonitor({baseUrl,secret,journalDir,intervalMs:1000,staleMs:3000,now:()=>clock,onObservation});
 let bridgeClosed=false;
 const closeBridge=async()=>{if(!bridgeClosed){bridgeClosed=true;await new Promise(resolve=>bridge.close(resolve));}};
 t.after(async()=>{await monitor.close();await closeBridge();await rm(root,{recursive:true,force:true});});
 const health=async(path="/healthz",method="GET")=>{const r=await fetch("http://127.0.0.1:"+monitor.port+path,{method});return {http:r.status,body:await r.json()};};
 return {monitor,journalDir,health,closeBridge,setEnabled:v=>enabled=v,advanceTime:v=>clock+=v,requests:()=>requests};
}
test("healthy local preview is never operational readiness; invalid paths and methods refused",async t=>{
 const f=await fixture(t);await f.monitor.poll();
 const r=await f.health();assert.equal(r.http,200);assert.equal(r.body.state,"preview_idle");assert.equal(r.body.operationalWorkerReady,false);assert.equal(r.body.canPurchase,false);assert(!JSON.stringify(r).includes(secret));
 assert.equal((await f.health("/healthz?x=1")).http,404);assert.equal((await f.health("/healthz","POST")).http,405);
 f.setEnabled(true);await f.monitor.poll();assert.equal((await f.health()).body.state,"unexpected_gate_open");assert.equal((await f.health()).http,503);
 f.setEnabled(false);await f.monitor.poll();f.advanceTime(3001);assert.equal((await f.health()).body.state,"heartbeat_stale");
});
test("interrupted pilot takes precedence; no replay or mutation",async t=>{
 const f=await fixture(t);await f.monitor.poll();const n=f.requests();
 const j=await beginPilotJournal(f.journalDir);await j.advance("form_verified");await f.monitor.poll();
 assert.equal((await f.health()).body.state,"manual_review_required");assert.equal(f.requests(),n);
 await writeFile(join(f.journalDir,"02.json"),'{"broken":');await f.monitor.poll();assert.equal((await f.health()).body.automaticRetryAllowed,false);
});
test("unreachable bridge reports failure and remote configuration is rejected",async t=>{
 const f=await fixture(t);await f.monitor.poll();await f.closeBridge();await f.monitor.poll();
 assert.equal((await f.health()).body.state,"bridge_unavailable");assert.equal((await f.health()).http,503);
 for(const baseUrl of ["https://ifsigorta.com","http://localhost:1234","http://127.0.0.1:1234/other","http://127.0.0.1:1234/?x=1"])assert.throws(()=>validateMonitorConfiguration({baseUrl,secret}));
});

test("alert recording failure is unhealthy rather than silent success",async t=>{
 const f=await fixture(t,async()=>{throw Error("private fixture failure");});await f.monitor.poll();
 const health=await f.health();assert.equal(health.http,503);assert.equal(health.body.state,"alert_journal_unavailable");assert(!JSON.stringify(health).includes("private fixture failure"));
});
