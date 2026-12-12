import {spawn,spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {once} from "node:events";

// Fixed disposable CI service, never accept a database URL or production key.
if(process.env.GITHUB_ACTIONS!=="true"||process.env.IF_AUTO_POSTGRES_FIXTURE!=="1")throw Error("isolated CI fixture required");
const env={PATH:process.env.PATH,PGHOST:"127.0.0.1",PGPORT:"54329",PGDATABASE:"if_auto_fixture",PGUSER:"postgres",PGPASSWORD:"fixture-only-not-a-secret",PGCONNECT_TIMEOUT:"5"};
const args=["-X","-q","-A","-t","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose"];
const sync=(extra)=>{
 const r=spawnSync("psql",[...args,...extra],{env,encoding:"utf8",timeout:30000});
 if(r.status!==0)throw Error("fixture SQL failed: "+r.stderr);
 return r.stdout.trim();
};
const query=sql=>sync(["-c",sql]);
const concurrent=sql=>{
 const child=spawn("psql",[...args,"-c",sql],{env,stdio:["ignore","pipe","pipe"]});
 let out="",err="";
 child.stdout.on("data",v=>out+=v);
 child.stderr.on("data",v=>err+=v);
 const result=once(child,"close").then(([code])=>({code,out,err}));
 return {child,result};
};
const rejectCode=(r,code)=>{assert.notEqual(r.code,0);assert(r.err.includes(code),r.err);};
sync(["-f","tests/fixtures/if-auto-postgres-concurrency.sql"]);
for(const name of ["20261211130000_if_auto_control.sql","20261211140000_if_auto_queue.sql","20261211150000_if_auto_accounting.sql","20261211160000_if_auto_completion.sql"])sync(["-f","supabase/migrations/"+name]);
sync(["-f","tests/fixtures/if-auto-financial-policy-candidate.sql"]);
sync(["-f","tests/fixtures/if-auto-accounting-freeze-candidate.sql"]);
const company=randomUUID(),rate=randomUUID(),admin=randomUUID(),a=randomUUID(),b=randomUUID(),manual=randomUUID();
query("INSERT INTO auth.users VALUES ('"+admin+"','{\"role\":\"admin\"}'); INSERT INTO insurance_companies VALUES ('"+company+"','skyline',true); INSERT INTO insurance_cost_rates(id,insurance_company_id,min_age,max_age,duration_years,real_cost,effective_from,is_active) VALUES ('"+rate+"','"+company+"',0,100,1,414,current_date-1,true); INSERT INTO insurance_company_deposits VALUES ('"+company+"',1000,current_date-1); INSERT INTO if_auto_financial_policy VALUES ('if_auto',1000,array['GULF ECO']); SELECT set_if_auto_enabled('"+admin+"',true,0); UPDATE if_auto_settings SET worker_ready=true;");
for(const id of [a,b,manual]){
 query("INSERT INTO insurance_requests(id,status,source,insurance_start_date,request_code) VALUES ('"+id+"','waiting_payment','direct','2027-01-01','TEST'); INSERT INTO payments VALUES ('"+id+"','confirmed',650); UPDATE insurance_requests SET status='payment_confirmed' WHERE id='"+id+"';");
}
const reserve=id=>JSON.parse(query("SET ROLE service_role; SELECT reserve_if_auto_job('"+id+"');"));
const ra=reserve(a),rb=reserve(b);
const oldManual=randomUUID(),other=randomUUID();
query("INSERT INTO insurance_companies VALUES ('"+other+"','other',true); INSERT INTO insurance_requests(id,status,source,insurance_company_id,actual_insurance_cost,insurance_company_selected_at) VALUES ('"+oldManual+"','policy_available','direct','"+company+"',50,now()); INSERT INTO insurance_company_withdrawals VALUES ('"+company+"',10,null);");
const prep=(id,token)=>"SELECT prepare_if_auto_purchase('"+id+"','"+token+"','GULF ECO',414,1000,500,clock_timestamp());";
const first=concurrent("BEGIN; SET LOCAL ROLE service_role; "+prep(a,ra.leaseToken)+" SELECT pg_advisory_xact_lock(214701,9921); SELECT pg_sleep(5); COMMIT;");
try{
 // Observe the explicit advisory lock after intent creation, not a guessed sleep.
 let ready=false;
 for(let i=0;i<50;i++){
  if(query("SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=214701 AND objid=9921 AND granted);")==="t"){ready=true;break;}
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 assert(ready,"first transaction did not reach held-lock stage");
 const update=concurrent("SET ROLE service_role; UPDATE insurance_requests SET insurance_company_id='"+company+"',actual_insurance_cost=414,insurance_company_selected_at=now(),status='policy_preparation' WHERE id='"+manual+"';");
 const withdrawal=concurrent("SET ROLE service_role; INSERT INTO insurance_company_withdrawals VALUES ('"+company+"',1,null);");
 const rateChange=concurrent("SET ROLE service_role; UPDATE insurance_cost_rates SET real_cost=415 WHERE id='"+rate+"';");
 const depositChange=concurrent("SET ROLE service_role; UPDATE insurance_company_deposits SET amount=999 WHERE insurance_company_id='"+company+"';");
 const second=concurrent("SET ROLE service_role; SET statement_timeout='15s'; "+prep(b,rb.leaseToken));
 rejectCode(await update.result,"55P03");
 rejectCode(await withdrawal.result,"55P03");
 rejectCode(await rateChange.result,"55P03");
 rejectCode(await depositChange.result,"55P03");
 const completed=await first.result;assert.equal(completed.code,0,completed.err);
 rejectCode(await second.result,"40001");
 assert.equal(query("SELECT count(*) FROM if_auto_purchase_intents;"),"1");
 rejectCode(await concurrent("SET ROLE service_role; INSERT INTO insurance_company_withdrawals VALUES ('"+company+"',1,null);").result,"40001");
 rejectCode(await concurrent("SET ROLE service_role; UPDATE insurance_requests SET insurance_company_id='"+company+"',actual_insurance_cost=414,insurance_company_selected_at=now(),status='policy_preparation' WHERE id='"+manual+"';").result,"40001");
 for(const mutation of [
  "UPDATE insurance_cost_rates SET real_cost=415 WHERE id='"+rate+"';",
  "DELETE FROM insurance_cost_rates WHERE id='"+rate+"';",
  "INSERT INTO insurance_cost_rates(id,insurance_company_id,real_cost) VALUES ('"+randomUUID()+"','"+company+"',415);",
  "UPDATE insurance_company_deposits SET amount=999 WHERE insurance_company_id='"+company+"';",
  "DELETE FROM insurance_company_deposits WHERE insurance_company_id='"+company+"';",
  "INSERT INTO insurance_company_deposits VALUES ('"+company+"',1,current_date);",
  "UPDATE insurance_company_withdrawals SET cancelled_at=now() WHERE insurance_company_id='"+company+"';",
  "DELETE FROM insurance_company_withdrawals WHERE insurance_company_id='"+company+"';",
  "UPDATE insurance_companies SET is_active=false WHERE id='"+company+"';",
  "UPDATE insurance_requests SET actual_insurance_cost=51 WHERE id='"+oldManual+"';",
  "UPDATE insurance_requests SET status='cancelled' WHERE id='"+oldManual+"';",
  "DELETE FROM insurance_requests WHERE id='"+oldManual+"';"
 ])rejectCode(await concurrent("SET ROLE service_role; "+mutation).result,"40001");
 rejectCode(await concurrent("UPDATE if_auto_financial_policy SET max_cost=999;").result,"40001");
 query("SET ROLE service_role; INSERT INTO insurance_company_deposits VALUES ('"+other+"',10,current_date);");
 assert.equal(query("SELECT count(*) FROM insurance_company_withdrawals;"),"1");
 assert.equal(query("SELECT amount FROM insurance_company_deposits WHERE insurance_company_id='"+company+"';"),"1000");
 assert.equal(query("SELECT status FROM insurance_requests WHERE id='"+manual+"';"),"payment_confirmed");

// Verify forward compatibility patch on the same already-initialized DB.
// Before patch, legacy tests above prove the unchanged accounting semantics.
sync(["-f","tests/fixtures/if-auto-business-conflict-candidate.sql"]);
sync(["-f","tests/fixtures/if-auto-business-conflict-candidate.sql"]); // idempotent
rejectCode(await concurrent("SET ROLE service_role; UPDATE insurance_cost_rates SET real_cost=415 WHERE id='"+rate+"';").result,"PT409");
rejectCode(await concurrent("SET ROLE service_role; INSERT INTO insurance_company_withdrawals VALUES ('"+company+"',1,null);").result,"PT409");
rejectCode(await concurrent("SET ROLE service_role; UPDATE insurance_requests SET actual_insurance_cost=51 WHERE id='"+oldManual+"';").result,"PT409");
rejectCode(await concurrent("SET ROLE service_role; UPDATE insurance_companies SET is_active=false WHERE id='"+company+"';").result,"PT409");
assert.equal(query("SELECT count(*) FROM if_auto_purchase_intents;"),"1");
assert.equal(query("SELECT amount FROM insurance_company_deposits WHERE insurance_company_id='"+company+"';"),"1000");
console.log(JSON.stringify({businessConflictsReturnHttp409:true,legacyIntentPreserved:true,fixtureOnly:true,productionConnected:false}));

 query("UPDATE if_auto_settings SET enabled=false,worker_ready=false;");
 console.log(JSON.stringify({status:"postgres_independent_connections_verified",oneAutomaticIntent:true,manualCommitmentDuringLockRejected:true,manualWithdrawalDuringLockRejected:true,manualWritesAfterIntentRejected:true,rateCreditAndExistingCommitmentChangesRejected:true,unrelatedCompanyAllowed:true,fixtureOnly:true,productionConnected:false},null,2));
}finally{if(first.child.exitCode===null)first.child.kill();}
