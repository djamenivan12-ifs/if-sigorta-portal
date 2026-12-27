import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import worker from "../src/index.ts";
import { createArchive, scheduledArchives } from "../src/archives.ts";

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sql.exec(readFileSync(join(dir, name), "utf8"));
  sql.exec("INSERT INTO auth_identities VALUES ('admin','admin',1),('agent','agent',1);" +
    "INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('c','Test','Test','Test','1990-01-01','male','TR','90','5550000000','Test','1');" +
    "INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source) VALUES ('r','IF-TEST','c','TEST',1,30,12345,'cancelled',0,'direct');");
  const now = Math.floor(Date.now()/1000);
  for (const [user, token] of [["admin","a".repeat(64)],["agent","b".repeat(64)]])
    sql.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,?,?,?)")
      .run(createHash("sha256").update(token).digest("hex"),user,now-1,now+3600);
  const DB = { prepare(query) { let args=[]; return {query,get args(){return args;},bind(...v){args=v;return this;},
    async first(){return sql.prepare(query).get(...args)??null;},async all(){return {results:sql.prepare(query).all(...args)};} }; },
    async batch(stmts){sql.exec("BEGIN");try{const results=stmts.map(s=>({results:sql.prepare(s.query).all(...s.args)}));sql.exec("COMMIT");return results;}
      catch(e){sql.exec("ROLLBACK");throw e;}} };
  const objects=new Map();
  const bucket={async put(key,bytes){if(!objects.has(key))objects.set(key,bytes.slice(0));},async get(key){
    const bytes=objects.get(key);return bytes?{size:bytes.byteLength,arrayBuffer:async()=>bytes.slice(0),body:new Response(bytes).body}:null;}};
  const env={APP_ENV:"preview",ALLOWED_ORIGINS:"https://preview.test",AUTH_ORIGIN:"https://preview.test",
    ENABLE_PREVIEW_AUTH:"true",ENABLE_PREVIEW_STAFF:"true",DB,DOCUMENTS:bucket};
  const call=(path,role="admin",method="GET",origin="https://preview.test")=>worker.fetch(new Request("https://preview.test/api/admin/archives"+path,{
    method,headers:{origin,cookie:"__Host-if_session="+(role==="admin"?"a":"b").repeat(64)}}),env);
  return {sql,DB,bucket,objects,env,call};
}

test("archives require an admin and same-origin writes, and preserve live records", async t=>{
  const {sql,call}=fixture(t);
  assert.equal((await call("","agent")).status,403);
  assert.equal((await call("/r","admin","POST","https://evil.test")).status,403);
  const result=await call("/r","admin","POST");assert.equal(result.status,200);
  const {id}=await result.json();
  assert.equal((await (await call("/r","admin","POST")).json()).id,id);
  const manifest=await (await call("/"+id)).json();
  assert.equal(manifest.request.id,"r");assert.equal(manifest.client.id,"c");
  assert.equal(sql.prepare("SELECT count(*) AS n FROM insurance_requests").get().n,1);
  assert.throws(()=>sql.exec("DELETE FROM archive_snapshots"));
  assert.throws(()=>sql.exec("UPDATE archive_snapshots SET file_count=0"));
});

test("archive verifies files on creation and download and rejects tampering", async t=>{
  const {sql,objects,bucket,DB,call}=fixture(t);
  const key="documents/v1/"+randomUUID(),bytes=new TextEncoder().encode("%PDF-test").buffer;
  await bucket.put(key,bytes);
  sql.prepare("INSERT INTO document_integrity(storage_key,sha256) VALUES (?,?)").run(key,createHash("sha256").update(new Uint8Array(bytes)).digest("hex"));
  sql.prepare("INSERT INTO pending_documents VALUES (?,?,?,?,?,?,?,?)").run("a".repeat(64),key,"passport","test.pdf","application/pdf",bytes.byteLength,100,1);
  sql.prepare("INSERT INTO uploaded_documents(id,request_id,document_type,storage_key,original_file_name,mime_type,file_size) VALUES (?,?,?,?,?,?,?)")
    .run("d","r","passport",key,"test.pdf","application/pdf",bytes.byteLength);
  const row=await createArchive(DB,bucket,"r","admin");assert.equal(row.file_count,1);
  assert.equal((await call("/"+row.id+"/files/0")).status,200);
  objects.set(key,new TextEncoder().encode("%PDF-bad").buffer);
  assert.equal((await call("/"+row.id+"/files/0")).status,503);
  await assert.rejects(()=>createArchive(DB,bucket,"r","admin"));
  objects.set(row.storage_key,new TextEncoder().encode("corrupt").buffer);
  assert.equal((await call("/"+row.id)).status,503);
});

test("scheduled snapshots run only on Monday at 03:00 Istanbul and defer failures", async t=>{
  const {sql,env}=fixture(t);
  await scheduledArchives(env,Date.parse("2026-12-27T00:00:00Z"));
  assert.equal(sql.prepare("SELECT count(*) AS n FROM archive_snapshots").get().n,0);
  await scheduledArchives(env,Date.parse("2026-12-28T00:00:00Z"));
  assert.equal(sql.prepare("SELECT count(*) AS n FROM archive_snapshots").get().n,1);
  assert.equal(await createArchive(env.DB,env.DOCUMENTS,"missing",null),null);
});
