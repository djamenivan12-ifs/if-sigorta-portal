import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import worker from "../src/index.ts";
import { probeIfAutoPreview } from "../scripts/if-auto-preview-status.mjs";
import { checkOutcome } from "../scripts/record-if-auto-check.mjs";

const admin = "/api/admin/if-auto/status";
const probe = "/api/if-auto/worker/status";
const secret = randomBytes(32).toString("hex");
const auth = {authorization:"Bearer " + secret};
const origin = "https://preview.test";
const disabled = {canClaim:false, canPurchase:false, canUpload:false};
const directory = join(import.meta.dirname, "../migrations");
const migration = readFileSync(join(directory,"0031_if_auto_observation.sql"), "utf8");

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of readdirSync(directory).filter(f => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(directory, file), "utf8"));
  }
  const tokens = {};
  for (const role of ["admin","agent","partner"]) {
    tokens[role] = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO auth_identities VALUES (?,?,1)").run(role,role);
    db.prepare("INSERT INTO auth_sessions VALUES (?,?,unixepoch()-1,unixepoch()+3600,NULL)")
      .run(createHash("sha256").update(tokens[role]).digest("hex"),role);
  }
  db.exec(`
    INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id)
      VALUES ('store','TEST','Synthetic','Test','test@example.invalid','90','0000','partner');
    INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,
      whatsapp_country_code,whatsapp_number,street,building_number)
      VALUES ('c','PrivateExample','Synthetic','Test','1990-02-20','male','TEST','90','0000','Road','1');
  `);
  const env = {
    APP_ENV:"preview", ALLOWED_ORIGINS:origin, AUTH_ORIGIN:origin, ENABLE_PREVIEW_AUTH:"true",
    ENABLE_PREVIEW_STAFF:"true", IF_AUTO_PREVIEW_STATUS_SECRET:secret,
    DB:{prepare(sql) {
      let args = [];
      return {
        bind(...values) { args=values; return this; },
        async first() { return db.prepare(sql).get(...args) ?? null; },
        async all() { return {results:db.prepare(sql).all(...args)}; },
      };
    }},
  };
  const call = (path=admin,{role,headers,method="GET",config,body}={}) => worker.fetch(
    new Request(origin+path,{method,body,headers:{...(role?{cookie:"__Host-if_session="+tokens[role]}:{}),...headers}}),
    {...env,...config});
  const summary = async () => {
    const response = await call(admin,{role:"admin"});
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/no-store/);
    const text=await response.text();
    assert.doesNotMatch(text,/PrivateExample|PASSPORT|@example|REQUEST-|PAYMENT-|SECRET|test@example/i);
    return JSON.parse(text);
  };
  function settings(enabled=1,ready=1) {
    db.prepare("UPDATE if_auto_settings SET enabled=?,worker_ready=?,revision=revision+1").run(enabled,ready);
  }
  function confirm(id,{partner=false,amount=12000,assigned=false}={}) {
    db.prepare(`INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,
      calculated_age,calculated_price_minor,status,has_kimlik,source,partner_id,assigned_agent_id)
      VALUES (?,?,'c','PASSPORT-FAKE',1,36,12000,'payment_review',0,?,?,?)`)
      .run(id,"REQUEST-"+id.toUpperCase(),partner?"partner":"direct",partner?"store":null,assigned?"agent":null);
    db.prepare(`INSERT INTO payments(id,request_id,payment_method,expected_amount_minor,status,submitted_at)
      VALUES (?,?,'bank_transfer',?,'submitted','2025-01-01T12:00:00Z')`).run("PAYMENT-"+id,id,amount);
    db.prepare(`INSERT INTO payment_decision_operations(id,request_id,payment_id,actor_id,submitted_at,action,reason)
      VALUES (?,?,?,'admin','2025-01-01T12:00:00Z','confirm_payment','')`).run("decision-"+id,id,"PAYMENT-"+id);
  }
  const total = table => db.prepare("SELECT count(*) n FROM "+table).get().n;
  const enableReservations=()=>{
    settings();
    db.exec("INSERT INTO if_auto_preview_control(scope,revision) SELECT 'if-sigorta-preview',revision FROM if_auto_settings");
  };
  return {db,call,settings,confirm,summary,total,enableReservations};
}

test("automatic reservation is atomic, exclusive and cannot take over earlier payments",async t=>{
  const {db,call,confirm,summary,total,enableReservations}=fixture(t);
  confirm("before");
  enableReservations();
  confirm("direct"); confirm("agency",{partner:true}); confirm("manual",{assigned:true}); confirm("wrong",{amount:101});
  db.exec("UPDATE partners SET is_active=0 WHERE id='store'");
  confirm("inactive",{partner:true});
  const s=await summary();
  assert.equal(s.automatic,true);
  assert.equal(s.reserved,2);
  assert.equal(s.queuedJobCount,0);
  assert.equal(s.direct,1);
  assert.equal(s.partner,1);
  assert.equal(s.manual.outsideWindow,1);
  assert.equal(s.manual.assigned,1);
  assert.equal(s.manual.payment,1);
  assert.equal(s.manual.inactivePartner,1);
  assert.equal(total("if_auto_reservations"),2);
  assert.equal((await (await call(probe,{headers:auth})).json()).queuedJobCount,0);
  for(const query of [
    "UPDATE insurance_requests SET assigned_agent_id='agent' WHERE id='direct'",
    "UPDATE insurance_requests SET status='policy_preparation' WHERE id='direct'",
    "DELETE FROM insurance_requests WHERE id='direct'",
    "UPDATE payments SET status='rejected' WHERE request_id='direct'",
    "DELETE FROM payments WHERE request_id='direct'",
    "INSERT INTO request_assignment_operations(id,request_id,actor_id,target_id,kind) VALUES ('race','direct','agent','agent','claim')",
    "INSERT INTO insurance_policies(id,request_id,policy_year,storage_path) VALUES('one','direct',1,'')",
    "INSERT INTO client_refunds(id,payment_id,request_id,amount_minor,refund_date,method,reason,reference,actor_id) VALUES ('x','PAYMENT-direct','direct',10,date('now','+3 hours'),'cash','Test','FAKE','admin')"
  ]) assert.throws(()=>db.exec(query),/if_auto_reserved/);
  assert.equal(total("request_assignment_operations"),0);
  assert.equal(total("client_refunds"),0);
  assert.equal(total("insurance_policies"),0);
  assert.equal(total("notification_outbox"),0);
  assert.equal(total("accounting_operations"),0);
  assert.throws(()=>db.exec("INSERT OR REPLACE INTO if_auto_reservations SELECT * FROM if_auto_reservations"),/reservation/);
  assert.throws(()=>db.exec("DELETE FROM if_auto_reservations"),/reservation/);
  assert.equal((await summary()).reserved,2);
});

test("stopping does not unlock a dossier and only a confirmed admin handover can release it once",async t=>{
  const {db,call,settings,confirm,summary,enableReservations}=fixture(t);
  enableReservations();
  confirm("held");
  settings(0,0);
  assert.equal((await summary()).reserved,1);
  settings();
  confirm("new");
  const stopped=await summary();
  assert.equal(stopped.automatic,false);
  assert.equal(stopped.queuedJobCount,1);
  assert.equal(stopped.reserved,1);
  const list="/api/admin/if-auto/reservations";
  const result=await (await call(list,{role:"admin"})).json();
  assert.equal(result.reservations.length,1);
  const hold=result.reservations[0];
  assert.deepEqual(Object.keys(hold).sort(),["code","id","since","source"]);
  assert.equal(hold.code,"REQUEST-HELD");
  const url=list+"/"+hold.id+"/release";
  const opts={role:"admin",method:"POST",headers:{origin,"x-request-id":hold.id}};
  for (const role of ["partner","agent"]) {
    assert.equal((await call(list,{role})).status,403);
    assert.equal((await call(url,{...opts,role})).status,403);
  }
  assert.equal((await call(list)).status,401);
  assert.equal((await call(url,{...opts,role:null})).status,401);
  assert.equal((await call(url,{...opts,method:"GET"})).status,405);
  assert.equal((await call(url,{...opts,headers:{origin}})).status,403);
  assert.equal((await call(url,{...opts,headers:{"x-request-id":hold.id}})).status,403);
  assert.equal((await call(url,{...opts,config:{APP_ENV:"production"}})).status,404);
  assert.equal((await call(url,{...opts,headers:{origin,"x-request-id":hold.id,authorization:auth.authorization},role:null})).status,401);
  assert.equal((await summary()).reserved,1);
  const emptyPost={...opts,headers:{...opts.headers,"content-length":"0"},body:""};
  assert.equal((await call(url,{...emptyPost,body:"unauthorized data"})).status,403);
  assert.equal((await call(url,{...opts,body:"{}"})).status,403);
  assert.equal((await summary()).reserved,1);
  const pair=await Promise.all([call(url,emptyPost),call(url,opts)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);
  assert.equal(db.prepare("SELECT count(*) n FROM request_activity WHERE action='if_auto_manual_handover'").get().n,1);
  assert.equal((await summary()).reserved,0);
  assert.equal((await summary()).handovers,1);
  assert.equal((await summary()).queuedJobCount,1);
  assert.throws(()=>db.exec("UPDATE if_auto_reservations SET released_at=NULL,released_by=NULL"),/handover/);
  db.exec("INSERT INTO request_assignment_operations(id,request_id,actor_id,target_id,kind) VALUES ('handover','held','agent','agent','claim')");
  assert.equal(db.prepare("SELECT assigned_agent_id FROM insurance_requests WHERE id='held'").get().assigned_agent_id,"agent");
});

test("only administrators see the latest closed Skyline check, never a reusable session",async t=>{
  const {db,call,summary}=fixture(t);
  assert.equal((await summary()).skyline,null);
  const report={verified:true,reason:"dashboard_verified",submitted:true,closed:true,canPurchase:false,canUpload:false};
  assert.equal(checkOutcome(JSON.stringify({...report,closed:false})),null);
  const insert=db.prepare("INSERT INTO if_auto_skyline_checks(id,outcome,checked_at) VALUES (?,?,?)");
  insert.run(crypto.randomUUID(),checkOutcome(JSON.stringify(report)),"2026-12-30T15:30:00.000Z");
  assert.equal((await summary()).skyline.outcome,"verified_closed");
  const latest="2026-12-30T15:40:00.000Z";
  insert.run(crypto.randomUUID(),checkOutcome(JSON.stringify({...report,reason:"login_unconfirmed",verified:false})),latest);
  assert.deepEqual((await summary()).skyline,{outcome:"unconfirmed_closed",checkedAt:latest});
  assert.equal("skyline" in await (await call(probe,{headers:auth})).json(),false);
  assert.equal((await call(admin,{role:"partner"})).status,403);
});

test("a rolled-back confirmation leaves no reservation or payment trail",async t=>{
  const {db,enableReservations,confirm,total}=fixture(t);
  enableReservations();
  db.exec("BEGIN"); confirm("abort");
  assert.equal(total("if_auto_reservations"),1);
  db.exec("ROLLBACK");
  for (const table of ["if_auto_observations","if_auto_reservations","payment_decision_operations","request_activity","payments"]) assert.equal(total(table),0);
  confirm("abort");
  assert.equal(total("if_auto_reservations"),1);
});

test("IF AUTO starts off and never pulls in old, partially gated or previously observed payments",async t=>{
  const {db,confirm,settings,summary,total}=fixture(t);
  confirm("old");
  assert.equal((await summary()).revision,0);
  settings(1,0); confirm("half1");
  settings(0,1); confirm("half2");
  settings();
  assert.equal(total("if_auto_observations"),0);
  confirm("direct"); confirm("agency",{partner:true});
  const info=await summary();
  assert.equal(info.confirmed,5);
  assert.equal(info.queuedJobCount,2);
  assert.equal(info.direct,1);
  assert.equal(info.partner,1);
  assert.equal(info.manual.outsideWindow,3);
  assert.equal(info.revision,3);
  assert.equal(info.enabled,true);
  assert.equal(info.workerReady,true);
  for(const capability of Object.keys(disabled)) assert.equal(info[capability],false);
  db.exec(migration);
  assert.equal((await summary()).queuedJobCount,2);
  assert.throws(()=>db.exec("UPDATE if_auto_settings SET enabled=0"),/revision/);
  assert.throws(()=>db.exec("DELETE FROM if_auto_settings"),/revision/);
  settings(0,0); settings();
  assert.equal((await summary()).queuedJobCount,0);
  assert.equal(total("if_auto_observations"),2);
  assert.equal(total("insurance_requests"),5);
  assert.equal(total("insurance_policies"),0);
  assert.equal(total("notification_outbox"),0);
  assert.equal(total("accounting_operations"),0);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
});

test("IF AUTO excludes manual work, refunds, an inactive partner, wrong amounts and existing policies",async t=>{
  const {db,confirm,settings,summary,total}=fixture(t);
  settings();
  confirm("owned",{assigned:true});
  confirm("incorrect",{amount:500});
  confirm("assign"); confirm("partial"); confirm("agent-store",{partner:true}); confirm("issued");
  assert.equal(total("if_auto_observations"),4);
  assert.equal((await summary()).queuedJobCount,4);
  db.exec(`
    INSERT INTO request_assignment_operations(id,request_id,actor_id,target_id,kind)
      VALUES ('assign1','assign','admin','agent','assign');
    INSERT INTO request_assignment_operations(id,request_id,actor_id,previous_id,kind)
      VALUES ('assign2','assign','admin','agent','assign');
    INSERT INTO client_refunds(id,payment_id,request_id,amount_minor,refund_date,method,reason,reference,actor_id)
      VALUES ('refund','PAYMENT-partial','partial',10,date('now','+3 hours'),'cash','Test','FAKE','admin');
    UPDATE partners SET is_active=0 WHERE id='store';
    INSERT INTO insurance_policies(id,request_id,policy_year,storage_path) VALUES ('file','issued',1,'');
  `);
  let s=await summary();
  assert.equal(s.queuedJobCount,0);
  assert.deepEqual(s.manual,{assigned:2,policy:1,payment:1,refund:1,inactivePartner:1,outsideWindow:0});
  db.exec("INSERT INTO client_refund_voids(refund_id,actor_id,reason) VALUES ('refund','admin','Test')");
  db.exec("UPDATE payments SET expected_amount_minor=12000 WHERE request_id='incorrect'");
  s=await summary();
  assert.equal(s.queuedJobCount,0);
  assert.equal(s.manual.refund,1);
  assert.equal(s.manual.outsideWindow,1);
});

test("IF AUTO ignores repeated decisions, status-only imports, later price changes and cancelled requests",async t=>{
  const {db,confirm,settings,total,summary}=fixture(t);
  settings(); confirm("first");
  assert.throws(()=>db.exec(`INSERT INTO payment_decision_operations
    SELECT 'new-decision',request_id,payment_id,actor_id,submitted_at,action,reason,created_at
    FROM payment_decision_operations`),/payment state changed/);
  db.exec(`
    UPDATE insurance_requests SET status='payment_confirmed' WHERE id='first';
    UPDATE insurance_requests SET calculated_price_minor=10000 WHERE id='first';
    UPDATE payments SET expected_amount_minor=10000 WHERE request_id='first';
    INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,
      calculated_age,calculated_price_minor,status,has_kimlik,source)
      VALUES ('import','REQUEST-IMPORT','c','PASSPORT',1,36,12000,'payment_confirmed',0,'direct');
  `);
  assert.equal(total("if_auto_observations"),1);
  assert.equal((await summary()).queuedJobCount,0);
  db.exec("UPDATE insurance_requests SET status='cancelled' WHERE id='first'");
  assert.equal((await summary()).confirmed,1);
});

test("IF AUTO admin and worker checks cannot exchange privileges or leak dossiers",async t=>{
  const {db,call,settings,confirm}=fixture(t);
  settings(); confirm("private");
  const before=db.prepare("SELECT total_changes() n").get().n;
  assert.equal((await call()).status,401);
  for(const role of ["agent","partner"]) assert.equal((await call(admin,{role})).status,403);
  assert.equal((await call(admin,{headers:auth})).status,401);
  assert.equal((await call(admin+"?q=1",{role:"admin"})).status,404);
  assert.equal((await call(admin,{role:"admin",method:"POST"})).status,405);
  assert.equal((await call(probe,{role:"admin"})).status,404);
  assert.equal((await call(probe,{headers:{...auth,origin}})).status,404);
  assert.equal((await call(probe+"?debug=1",{headers:auth})).status,404);
  assert.equal((await call(probe,{headers:auth,method:"POST"})).status,405);
  assert.equal((await call(probe,{headers:auth,config:{APP_ENV:"production"}})).status,404);
  assert.equal((await call(probe,{headers:auth,config:{AUTH_RATE_LIMIT_KEY:secret}})).status,404);
  assert.equal((await call(probe,{headers:auth,config:{IF_AUTO_PREVIEW_STATUS_SECRET:undefined}})).status,404);
  assert.equal((await call(probe)).status,401);
  assert.equal((await call(probe,{headers:{authorization:"Bearer "+"0".repeat(64)}})).status,401);
  const response=await call(probe,{headers:auth});
  assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control"),/no-store/);
  assert.deepEqual(await response.json(),{protocol:"if-auto-preview-v1",mode:"staging_status_only",
    stagingDatabaseConnected:true,enabled:true,workerReady:true,revision:1,queuedJobCount:1,...disabled});
  assert.equal(db.prepare("SELECT total_changes() n").get().n,before);
});

test("IF AUTO missing D1, missing migration and read errors never look like an empty queue",async t=>{
  const {db,call}=fixture(t);
  db.exec("DELETE FROM schema_migrations WHERE id='0031_if_auto_observation'");
  for (const config of [{},{DB:null},{DB:{prepare(){throw Error("private D1 details");}}}]) {
    const response=await call(probe,{headers:auth,config});
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(),{error:"unavailable"});
  }
  assert.equal((await call(admin,{role:"admin"})).status,503);
});

test("Skyline preflight uses one bounded Cloudflare read and refuses extra data or capabilities",async t=>{
  const {call,settings,confirm}=fixture(t);
  settings(); confirm("synthetic",{partner:true});
  let calls=0;
  const good=await probeIfAutoPreview(secret,async (url,init)=>{
    calls++;
    assert.equal(url,"https://if-sigorta-api-preview.djamenivan12.workers.dev"+probe);
    assert.equal(init.method,"GET");
    assert.equal(init.redirect,"error");
    assert.equal(init.credentials,"omit");
    assert.deepEqual(Object.keys(init.headers).sort(),["accept","authorization"]);
    return call(probe,{headers:init.headers});
  });
  assert.equal(calls,1);
  assert.equal(good.queueState,"one_queued_job");
  const template=await (await call(probe,{headers:auth})).json();
  for(const invalid of [{canPurchase:true},{canClaim:true},{canUpload:true},{extra:"PrivateExample"},
    {mode:"production_status_only"},{workerReady:false},{revision:-1},{queuedJobCount:0.5}]) {
    const reply=await probeIfAutoPreview(secret,async()=>Response.json({...template,...invalid}));
    assert.equal(reply.status,"blocked");
    assert.equal(reply.canPurchase,false);
    assert.ok(!JSON.stringify(reply).includes("PrivateExample"));
  }
  const huge=await probeIfAutoPreview(secret,async()=>Response.json({large:"a".repeat(4097)}));
  assert.equal(huge.reason,"invalid_status");
  assert.equal((await probeIfAutoPreview(undefined,()=>++calls)).status,"blocked");
  assert.equal((await probeIfAutoPreview(secret,()=>{calls++;throw Error("lost reply");})).status,"blocked");
  assert.equal(calls,2);
});
