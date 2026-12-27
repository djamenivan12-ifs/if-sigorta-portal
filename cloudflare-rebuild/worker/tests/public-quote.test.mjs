import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import worker from "../src/index.ts";

const route = "https://preview.example.test/api/insurance/price";
const env = {APP_ENV:"preview",ENABLE_PREVIEW_PUBLIC_QUOTE:"true",ALLOWED_ORIGINS:"https://test.example"};
function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const dir = join(import.meta.dirname,"../migrations");
  for (const f of readdirSync(dir).filter(x=>x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir,f),"utf8"));
  const insert = db.prepare("INSERT INTO insurance_price_ranges(id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active) VALUES (?,?,?,?,?,?)");
  insert.run(1,0,17,10025,17500,1);
  insert.run(2,18,60,12345,23456,1);
  insert.run(3,61,70,90000,90000,0);
  const calls = [];
  const DB = {prepare(sql){calls.push(sql);return {bind(...v){return {async all(){return {results:db.prepare(sql).all(...v)}}}}}}};
  function post(body, extra={}) {return worker.fetch(new Request(route,{method:"POST",body:JSON.stringify(body)}),{...env,DB,...extra});}
  return {db,DB,insert,calls,post};
}
const year = Number(new Intl.DateTimeFormat("en",{timeZone:"Europe/Istanbul",year:"numeric"}).format(new Date()));
const dob = age => (year-age)+"-01-01";

test("public quote preserves year-based age, active range, duration and exact cent conversion", async t=>{
  const f=setup(t);
  assert.deepEqual(await (await f.post({birthDate:dob(18),duration:1})).json(),{age:18,duration:1,price:123.45,available:true});
  assert.deepEqual(await (await f.post({birthDate:dob(18),duration:2,nationality:"any"})).json(),{age:18,duration:2,price:234.56,available:true});
  assert.deepEqual(await (await f.post({birthDate:dob(17),duration:1})).json(),{age:17,duration:1,price:100.25,available:true});
  assert.deepEqual(await (await f.post({birthDate:dob(61),duration:1})).json(),{age:61,duration:1,price:null,available:false});
});

test("public quote is off by default and always off outside preview",async t=>{
  const f=setup(t);
  assert.equal((await f.post({birthDate:dob(18),duration:1},{ENABLE_PREVIEW_PUBLIC_QUOTE:undefined})).status,404);
  assert.equal((await f.post({birthDate:dob(18),duration:1},{APP_ENV:"production"})).status,404);
  assert.equal(f.calls.length,0);
});

test("invalid DOB, duration, oversized request and malformed JSON rejected before database read", async t=>{
  const f=setup(t);
  for(const input of [null,[],{birthDate:year+"-02-31",duration:1},{birthDate:(year+1)+"-01-01",duration:1},{birthDate:dob(121),duration:2},{birthDate:dob(18),duration:"1"},{birthDate:dob(18),duration:3},{birthDate:dob(18),duration:1,extra:"a".repeat(2048)}]) {
    assert.equal((await f.post(input)).status,400);
  }
  const malformed=await worker.fetch(new Request(route,{method:"POST",body:"{"}),{...env,DB:f.DB});
  assert.equal(malformed.status,400);
  assert.equal(f.calls.length,0);
});

test("CORS only permits POST preflight for the explicitly enabled quote route",async t=>{
  const f=setup(t);
  const headers={origin:"https://test.example","access-control-request-method":"POST","access-control-request-headers":"content-type"};
  const r=await worker.fetch(new Request(route,{method:"OPTIONS",headers}),{...env,DB:f.DB});
  assert.equal(r.status,204);
  assert.equal(r.headers.get("access-control-allow-methods"),"GET, POST, OPTIONS");
  assert.equal((await worker.fetch(new Request(route,{method:"OPTIONS",headers}),{...env,ENABLE_PREVIEW_PUBLIC_QUOTE:"false",DB:f.DB})).status,405);
  assert.equal((await worker.fetch(new Request("https://preview.example.test/health",{method:"OPTIONS",headers}),{...env,DB:f.DB})).status,405);
});

test("retired special grid GET returns empty data, writes stay unavailable", async t=>{
  const f=setup(t);
  const r=await worker.fetch(new Request(route),{...env,DB:f.DB});
  assert.deepEqual(await r.json(),{currency:"TRY",effectiveFrom:null,rows:[]});
  assert.equal((await worker.fetch(new Request(route,{method:"PUT"}),{...env,DB:f.DB})).status,405);
  assert.equal(f.calls.length,0);
});

test("D1 price grid rejects inclusive active overlap, invalid money, and activation conflict",t=>{
  const f=setup(t);
  assert.throws(()=>f.insert.run(4,17,18,1,1,1),/overlapping/);
  assert.throws(()=>f.insert.run(5,80,90,0,1,1),/CHECK constraint/);
  f.insert.run(6,17,19,1,1,0);
  assert.throws(()=>f.db.exec("UPDATE insurance_price_ranges SET is_active=1 WHERE id=6"),/overlapping/);
});

test("ambiguous or unavailable grid fails closed",async t=>{
  const f=setup(t);
  const row={one_year_price_minor:123,two_year_price_minor:456};
  const DB={prepare(){return {bind(){return {async all(){return {results:[row,row]}}}}}}};
  assert.equal((await f.post({birthDate:dob(18),duration:1},{DB})).status,503);
  assert.equal((await f.post({birthDate:dob(18),duration:1},{DB:undefined})).status,503);
});
