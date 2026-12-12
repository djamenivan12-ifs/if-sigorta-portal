import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
if(process.env.GITHUB_ACTIONS!=="true"||process.env.IF_AUTO_POSTGRES_FIXTURE!=="1")throw Error("disposable CI fixture required");
const env={PATH:process.env.PATH,PGHOST:"127.0.0.1",PGPORT:"54329",PGDATABASE:"if_auto_fixture",PGUSER:"postgres",PGPASSWORD:"fixture-only-not-a-secret",PGCONNECT_TIMEOUT:"5"};
const run=(...args)=>spawnSync("psql",["-X","-q","-A","-t","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose",...args],{env,encoding:"utf8",timeout:20000});
const ok=(...args)=>{const r=run(...args);assert.equal(r.status,0,r.stderr);return r.stdout.trim()};
const query=sql=>ok("-c",sql);
const reject=(code,...args)=>{const r=run(...args);assert.notEqual(r.status,0);assert(r.stderr.includes(code),r.stderr);};
const candidate="tests/fixtures/if-auto-column-parity-candidate.sql";
ok("-f","tests/fixtures/if-auto-column-parity-baseline.sql");
// Fail rather than silently fixing fractional money or enabling a gate.
query("INSERT INTO insurance_company_deposits VALUES(1.234,CURRENT_DATE)");
reject("existing rows require explicit reviewed remediation","-f",candidate);
assert.equal(query("SELECT amount FROM insurance_company_deposits WHERE amount<2"),"1.234");
query("DELETE FROM insurance_company_deposits WHERE amount<2; UPDATE if_auto_settings SET enabled=true");
reject("unsafe fixture state","-f",candidate);
query("UPDATE if_auto_settings SET enabled=false; INSERT INTO insurance_company_withdrawals VALUES(1,NULL)");
reject("existing rows require explicit reviewed remediation","-f",candidate);
query("DELETE FROM insurance_company_withdrawals");
ok("-f",candidate);
const rows=query("SELECT table_name||'.'||column_name||':'||is_nullable FROM information_schema.columns WHERE table_schema='public' AND ((table_name='insurance_requests' AND column_name IN ('passport_number','submission_fingerprint')) OR (table_name='insurance_company_deposits' AND column_name IN ('amount','deposit_date','created_by')) OR (table_name='insurance_company_withdrawals' AND column_name IN ('amount','created_by','withdrawal_date')) OR (table_name='insurance_cost_rates' AND column_name IN ('real_cost','effective_from')) OR (table_name='notification_outbox' AND column_name IN ('delivery_status','delivery_error','provider_message_id','delivery_updated_at'))) ORDER BY 1").split("\n");
const expected=["insurance_company_deposits.amount:NO","insurance_company_deposits.created_by:YES","insurance_company_deposits.deposit_date:NO","insurance_company_withdrawals.amount:NO","insurance_company_withdrawals.created_by:NO","insurance_company_withdrawals.withdrawal_date:NO","insurance_cost_rates.effective_from:NO","insurance_cost_rates.real_cost:NO","insurance_requests.passport_number:NO","insurance_requests.submission_fingerprint:YES","notification_outbox.delivery_error:YES","notification_outbox.delivery_status:YES","notification_outbox.delivery_updated_at:YES","notification_outbox.provider_message_id:YES"];
assert.deepEqual(rows,expected);
assert.equal(query("SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND ((table_name='insurance_company_deposits' AND column_name='amount') OR (table_name='insurance_cost_rates' AND column_name='real_cost')) AND numeric_precision=12 AND numeric_scale=2"),"2");
assert.equal(query("SELECT amount FROM insurance_company_deposits"),"1000.00");
assert.equal(query("SELECT real_cost FROM insurance_cost_rates"),"345.00");
for(const [code,sql] of [
 ["23502","INSERT INTO insurance_requests DEFAULT VALUES"],
 ["23514","INSERT INTO insurance_company_deposits(amount) VALUES(-1)"],
 ["23502","INSERT INTO insurance_company_withdrawals(amount,withdrawal_date) VALUES(1,CURRENT_DATE)"],
 ["23514","INSERT INTO insurance_company_withdrawals(amount,withdrawal_date,created_by) VALUES(1.234,CURRENT_DATE,'00000000-0000-0000-0000-000000000001')"],
 ["23514","INSERT INTO insurance_cost_rates(min_age,max_age,duration_years,real_cost) VALUES(18,65,3,345)"],
 ["23514","INSERT INTO notification_outbox(delivery_status) VALUES('invented')"]
])reject(code,"-c",sql);
query("INSERT INTO insurance_company_deposits(amount) VALUES(10); INSERT INTO insurance_company_withdrawals(amount,withdrawal_date,created_by) VALUES(1.23,CURRENT_DATE,'00000000-0000-0000-0000-000000000001'); INSERT INTO insurance_cost_rates(min_age,max_age,duration_years,real_cost) VALUES(18,65,2,690); INSERT INTO notification_outbox(provider_message_id,delivery_status) VALUES('FIXTURE-1','accepted'),(NULL,NULL),(NULL,NULL); UPDATE notification_outbox SET delivery_status='delivered' WHERE provider_message_id='FIXTURE-1'");
reject("23505","-c","INSERT INTO notification_outbox(provider_message_id,delivery_status) VALUES('FIXTURE-1','sent')");
assert.equal(query("SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND indexname IN ('direct_request_recent_fingerprint','notification_provider_message')"),"2");
assert.equal(query("SELECT count(*) FROM if_auto_settings WHERE enabled OR worker_ready"),"0");
console.log(JSON.stringify({fixtureOnly:true,productionConnected:false,verifiedColumns:rows.length,precisionChecks:2,indexChecks:2,rejectsInvalidRows:true,preservedExistingAmounts:true,duplicateNotificationProviderIdBlocked:true,operationalGatesClosed:true}));
