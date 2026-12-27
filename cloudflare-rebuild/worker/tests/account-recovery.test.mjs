import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import worker from "../src/index.ts";
import { derivePassword } from "../src/auth.ts";

test("recovery is admin-issued, single-use, revokes sessions and records no plaintext",async t=>{
  const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
  const dir=join(import.meta.dirname,"../migrations");
  for(const name of readdirSync(dir).filter(n=>n.endsWith(".sql")).sort())sql.exec(readFileSync(join(dir,name),"utf8"));
  sql.exec("INSERT INTO auth_identities VALUES ('admin','admin',1),('agent','agent',1);");
  sql.prepare("INSERT INTO auth_credentials VALUES ('agent','agent@example.test','scrypt-v1',?,?)").run("0".repeat(32),"0".repeat(64));
  const now=Math.floor(Date.now()/1000),token="a".repeat(64);
  sql.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,'agent',?,?)")
    .run(createHash("sha256").update(token).digest("hex"),now-1,now+3600);
  const adminToken="b".repeat(64);
  sql.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,'admin',?,?)")
    .run(createHash("sha256").update(adminToken).digest("hex"),now-1,now+3600);
  const DB={prepare(query){let args=[];return {query,get args(){return args;},bind(...v){args=v;return this;},
    async first(){return sql.prepare(query).get(...args)??null;},async all(){return {results:sql.prepare(query).all(...args)};}};},
    async batch(stmts){sql.exec("BEGIN");try{const r=stmts.map(s=>({results:sql.prepare(s.query).all(...s.args)}));sql.exec("COMMIT");return r;}
      catch(e){sql.exec("ROLLBACK");throw e;}}};
  const env={APP_ENV:"preview",ALLOWED_ORIGINS:"https://preview.test",AUTH_ORIGIN:"https://preview.test",
    AUTH_RATE_LIMIT_KEY:"c".repeat(64),ENABLE_PREVIEW_AUTH:"true",ENABLE_PREVIEW_ACCOUNTING:"true",DB};
  const call=(path,session,body,origin="https://preview.test")=>worker.fetch(new Request("https://preview.test"+path,{
    method:"POST",headers:{origin,...(session?{cookie:"__Host-if_session="+session}:{}),...(body?{"content-type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{})}),env);
  const issue="/api/admin/staff/agent/recovery";
  assert.equal((await call(issue,token)).status,403);
  assert.equal((await call(issue,adminToken,null,"https://evil.test")).status,403);
  const issued=await call(issue,adminToken);assert.equal(issued.status,200);
  const {code}=await issued.json();assert.match(code,/^[0-9a-f]{64}$/);
  assert.equal(sql.prepare("SELECT token_sha256 FROM account_recovery_codes").get().token_sha256,createHash("sha256").update(code).digest("hex"));
  const body={code,password:"Synthetic-new-password-123"};
  const attempts=await Promise.all([call("/api/auth/recover",null,body),call("/api/auth/recover",null,body)]);
  assert.deepEqual(attempts.map(x=>x.status).sort(),[200,400]);
  const credential=sql.prepare("SELECT salt_hex,hash_hex FROM auth_credentials WHERE user_id='agent'").get();
  assert.equal(await derivePassword(body.password,credential.salt_hex),credential.hash_hex);
  assert.ok(sql.prepare("SELECT revoked_at FROM auth_sessions WHERE user_id='agent'").get().revoked_at);
  assert.deepEqual(sql.prepare("SELECT kind FROM account_recovery_events ORDER BY created_at,kind").all().map(x=>x.kind).sort(),["issued","redeemed"]);
  assert.equal((await call("/api/auth/recover",null,body)).status,400);
});
