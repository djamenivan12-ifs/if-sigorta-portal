import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import worker from "../src/index.ts";

function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sqlite.exec(readFileSync(join(dir, name), "utf8"));
  sqlite.exec("INSERT INTO auth_identities VALUES ('admin','admin',1),('a','agent',1),('b','agent',1),('p','partner',1);" +
    "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) VALUES ('partner','P','Test','Test','p@example.invalid','90','5550000000','p');" +
    "INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('c','Test','Test','Test','1990-01-01','male','TR','90','5550000000','Test','1');" +
    "INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source,partner_id,assigned_agent_id) VALUES " +
    "('r1','IF-1','c','TEST1',1,30,100,'waiting_payment',0,'direct',NULL,NULL)," +
    "('r2','IF-2','c','TEST2',1,30,100,'waiting_payment',0,'direct',NULL,'b')," +
    "('r3','IF-3','c','TEST3',1,30,100,'waiting_payment',0,'partner','partner',NULL);");
  const now = Math.floor(Date.now() / 1000);
  const tokens = {};
  for (const user of ["admin","a","b","p"]) {
    const token = String(["admin","a","b","p"].indexOf(user) + 1).repeat(64);
    tokens[user] = token;
    const hash = createHash("sha256").update(token).digest("hex");
    sqlite.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,?,?,?)").run(hash,user,now-1,now+3600);
  }
  const DB = { prepare(sql) {
    let args = [];
    return { bind(...v) { args = v; return this; }, async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; } };
  } };
  const env = { APP_ENV: "preview", ALLOWED_ORIGINS: "https://preview.test", AUTH_ORIGIN: "https://preview.test",
    ENABLE_PREVIEW_AUTH: "true", ENABLE_PREVIEW_STAFF: "true", DB };
  const call = (user, path, method = "GET", body, origin = "https://preview.test") => worker.fetch(
    new Request("https://preview.test" + path, { method, headers: {
      ...(user ? { cookie: "__Host-if_session=" + tokens[user] } : {}),
      ...(origin ? { origin } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) }), env);
  return { call, sqlite };
}
test("staff and partner lists enforce ownership and hide foreign details", async t => {
  const f = fixture(t);
  assert.equal((await f.call(null, "/api/admin/requests")).status, 401);
  assert.equal((await f.call("p", "/api/admin/requests")).status, 403);
  assert.equal((await f.call("a", "/api/admin/requests/r2")).status, 404);
  assert.equal((await (await f.call("a", "/api/admin/requests")).json()).total, 2);
  assert.equal((await (await f.call("p", "/api/partner/requests")).json()).total, 1);
  assert.equal((await f.call("p", "/api/partner/requests/r1")).status, 404);
  assert.equal((await f.call("admin", "/api/partner/requests")).status, 403);
  assert.equal((await f.call("admin", "/api/admin/requests?limit=500")).status, 400);
});
test("claim and assignment require authorization and preserve concurrent ownership", async t => {
  const f = fixture(t);
  assert.equal((await f.call("a", "/api/admin/requests/r1/claim", "POST", undefined, null)).status, 403);
  assert.equal((await f.call("a", "/api/admin/requests/r1/claim", "POST")).status, 200);
  assert.equal((await f.call("b", "/api/admin/requests/r1/claim", "POST")).status, 409);
  assert.equal((await f.call("a", "/api/admin/requests/r1/assign", "PATCH", { agentId: "b" })).status, 403);
  assert.equal((await f.call("admin", "/api/admin/requests/r1/assign", "PATCH", { agentId: "p" })).status, 404);
  assert.equal((await f.call("admin", "/api/admin/requests/r1/assign", "PATCH", { agentId: "b" })).status, 200);
  assert.equal(f.sqlite.prepare("SELECT assigned_agent_id FROM insurance_requests WHERE id='r1'").get().assigned_agent_id, "b");
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM request_activity WHERE request_id='r1'").get().n, 2);
});

test("queue filters respect Istanbul boundaries, combined criteria and role visibility",async t=>{
  const f=fixture(t);
  f.sqlite.exec("UPDATE insurance_requests SET created_at=CASE id WHEN 'r1' THEN '2025-01-31T21:00:00Z' WHEN 'r2' THEN '2025-02-01T20:59:59.999Z' ELSE '2025-02-01T21:00:00Z' END");
  const list=async (user,params)=>(await f.call(user,"/api/"+(user==="p"?"partner":"admin")+"/requests?"+params)).json();
  const q="dateFrom=2025-02-01&dateTo=2025-02-01&source=direct&duration=1&nationality=TR&status=waiting_payment";
  const admin=await list("admin",q);
  assert.deepEqual(admin.rows.map(r=>r.id),["r2","r1"]);
  assert.deepEqual(admin.nationalities,["TR"]);
  assert.deepEqual((await list("a",q)).rows.map(r=>r.id),["r1"]);
  assert.equal((await list("a",q+"&agent=b")).total,0);
  assert.equal((await list("b",q+"&agent=me")).total,1);
  assert.equal((await list("admin","q=TEST3")).total,1);
  assert.equal((await list("admin","q=%2B90%205550000000")).total,3);
  const partner=await list("p","status=waiting");
  assert.deepEqual(partner.rows.map(r=>r.id),["r3"]);
  assert.equal("agents" in partner,false);assert.equal("assigned_agent_id" in partner.rows[0],false);
  assert.equal((await list("p","q=TEST3")).total,0);
  assert.equal((await f.call("p","/api/partner/requests?agent=b")).status,400);
  for(const query of ["dateFrom=2025-02-30","dateFrom=2025-03-01&dateTo=2025-01-01","duration=3","status=fake"])
    assert.equal((await f.call("admin","/api/admin/requests?"+query)).status,400);
});

test("a stale browser tab cannot overwrite an assignment",async t=>{
  const f=fixture(t);
  await f.call("a","/api/admin/requests/r1/claim","POST");
  const change=expectedAgentId=>f.call("admin","/api/admin/requests/r1/assign","PATCH",{agentId:"b",expectedAgentId});
  assert.equal((await change(null)).status,409);assert.equal((await change("a")).status,200);
  assert.equal(f.sqlite.prepare("SELECT assigned_agent_id FROM insurance_requests WHERE id='r1'").get().assigned_agent_id,"b");
});

test("an audit failure rolls back the assignment and its operation",async t=>{
  const f=fixture(t);
  f.sqlite.exec("CREATE TRIGGER reject_test_activity BEFORE INSERT ON request_activity BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  assert.equal((await f.call("a","/api/admin/requests/r1/claim","POST")).status,409);
  assert.equal(f.sqlite.prepare("SELECT assigned_agent_id FROM insurance_requests WHERE id='r1'").get().assigned_agent_id,null);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM request_assignment_operations").get().n,0);
});

test("client directory and dashboards respect assignment scope",async t=>{
  const f=fixture(t);
  await f.call("a","/api/admin/requests/r1/claim","POST");
  assert.equal((await f.call("p","/api/admin/clients")).status,403);
  assert.equal((await f.call("a","/api/admin/agents/performance")).status,403);
  const client=await (await f.call("a","/api/admin/clients/c")).json();
  assert.deepEqual(client.requests.map(r=>r.id),["r1"]);
  const dashboard=await (await f.call("a","/api/admin/insights")).json();
  assert.equal(dashboard.rows.reduce((n,r)=>n+r.total,0),1);
  assert.equal((await f.call("admin","/api/admin/insights?month=invalid")).status,400);
  const agents=await (await f.call("admin","/api/admin/agents/performance")).json();
  assert.equal(agents.rows.find(r=>r.id==="a").total,1);
});
