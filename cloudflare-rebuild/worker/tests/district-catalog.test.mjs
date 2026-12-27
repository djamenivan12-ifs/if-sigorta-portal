import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { packCatalog } from "../scripts/district-catalog.mjs";

test("a packed district coexists with existing addresses without duplicating hydrated rows", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(x => x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir,name),"utf8"));
  db.exec("INSERT INTO provinces(id,name) VALUES (1,'P'); INSERT INTO districts(id,province_id,name) VALUES (2,1,'A'),(3,1,'B');" +
    "INSERT INTO neighborhoods(id,district_id,name) VALUES (5,3,'Other'),(6,2,'One')");
  const data = { provinces:[{id:1,name:"P"}],districts:[{id:2,province_id:1,name:"A"}],
    neighborhoods:[{id:7,external_id:20,district_id:2,name:"Çiğdem"},{id:6,district_id:2,name:"One"}] };
  const {directories,digest} = packCatalog(data, {enforceExpectedCounts:false});
  assert.equal(digest.length,64);
  const {district_id,entries,entry_count} = directories[0];
  db.prepare("INSERT INTO district_catalog VALUES (?,?,?)").run(district_id,entries,entry_count);
  const list = db.prepare("SELECT id,name FROM neighborhoods_catalog WHERE district_id=? AND id>? ORDER BY id LIMIT ?");
  assert.deepEqual(list.all(2,0,5).map(x => x.id),[6,7]);
  assert.equal(list.get(2,6,1).name,"Çiğdem");
  assert.equal(list.get(3,0,1).name,"Other");
  assert.throws(() => db.prepare("UPDATE district_catalog SET entry_count=0").run());
  data.neighborhoods[0].district_id=4;
  assert.throws(() => packCatalog(data,{enforceExpectedCounts:false}),/Invalid catalogue/);
});
