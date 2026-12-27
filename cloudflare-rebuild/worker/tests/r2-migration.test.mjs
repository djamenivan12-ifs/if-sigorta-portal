import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyVerifiedObject, objectKey } from "../src/r2-migration.ts";

const source = new TextEncoder().encode("synthetic test document").buffer;
const sha256 = createHash("sha256").update(new Uint8Array(source)).digest("hex");
const entry = { sourceBucket: "insurance-documents", sourcePath: "fixture/sample.pdf", bytes: source.byteLength, sha256 };
function bucket() {
  const objects = new Map();
  let writes = 0;
  return {
    objects,
    get writes() { return writes; },
    async get(key) {
      const data = objects.get(key);
      return data ? { size: data.byteLength, arrayBuffer: async () => data.slice(0) } : null;
    },
    async put(key, data, options) {
      assert.equal(options.onlyIf.get("if-none-match"), "*");
      assert.equal(options.sha256, createHash("sha256").update(new Uint8Array(data)).digest("hex"));
      assert.deepEqual(options.httpMetadata, {contentType:"application/octet-stream", contentDisposition:"attachment", cacheControl:"private, no-store"});
      if (objects.has(key)) return null;
      writes++;
      objects.set(key, data.slice(0));
      return {};
    },
  };
}

test("R2 copy is byte-verified, private-by-metadata, and safely replayable", async () => {
  const b = bucket();
  const one = await copyVerifiedObject(b, entry, source);
  assert.equal(one.outcome, "copied");
  assert.match(one.key, /^migration\/v1\/insurance-documents\/[a-f0-9]{64}$/);
  assert.doesNotMatch(one.key, /sample/);
  assert.deepEqual(await copyVerifiedObject(b, entry, source), {...one, outcome:"already_verified"});
  assert.equal(b.writes, 1);
});

test("R2 key scope distinguishes source buckets and paths", async () => {
  const base = await objectKey(entry);
  assert.notEqual(base, await objectKey({...entry, sourceBucket:"refund-proofs"}));
  assert.notEqual(base, await objectKey({...entry, sourcePath:"other/sample.pdf"}));
});

test("invalid manifests and damaged source never write to R2", async () => {
  const b = bucket();
  for (const invalid of [
    {...entry, sourceBucket:"unknown"}, {...entry, sourcePath:"../path"},
    {...entry, sourcePath:"/absolute"}, {...entry, sourcePath:"some\\path"},
    {...entry, sourcePath:"a//b"}, {...entry, bytes:0},
    {...entry, bytes:10*1024*1024+1}, {...entry, sourceBucket:"refund-proofs",bytes:5*1024*1024},
    {...entry, sha256:"bad"},
  ]) await assert.rejects(copyVerifiedObject(b, invalid, source));
  await assert.rejects(copyVerifiedObject(b, {...entry, bytes:entry.bytes+1}, source), /source_size_mismatch/);
  await assert.rejects(copyVerifiedObject(b, {...entry, sha256:"0".repeat(64)}, source), /source_checksum_mismatch/);
  assert.equal(b.writes, 0);
});

test("conflicting destination is never overwritten or reported as migrated", async () => {
  const b = bucket();
  const key = await objectKey(entry);
  b.objects.set(key, new ArrayBuffer(entry.bytes));
  await assert.rejects(copyVerifiedObject(b, entry, source), /destination_checksum_mismatch/);
  assert.equal(b.writes, 0);
  b.objects.set(key, new ArrayBuffer(1));
  await assert.rejects(copyVerifiedObject(b, entry, source), /destination_size_mismatch/);
  assert.equal(b.writes, 0);
});

test("concurrent identical copies converge without overwrite", async () => {
  const b = bucket();
  const results = await Promise.all([copyVerifiedObject(b, entry, source), copyVerifiedObject(b, entry, source)]);
  assert.equal(b.writes, 1);
  assert.deepEqual(results.map(x=>x.outcome).sort(), ["already_verified","copied"]);
});

test("missing or corrupt post-write object fails closed", async () => {
  const b = bucket();
  await assert.rejects(copyVerifiedObject({...b, put:async()=>({})}, entry, source), /destination_missing_after_put/);
  await assert.rejects(copyVerifiedObject({...b, put:async(key)=>{b.objects.set(key,new ArrayBuffer(entry.bytes));return {};}}, entry, source), /destination_checksum_mismatch/);
});

test("failed provider write is not treated as success", async () => {
  const b = bucket();
  await assert.rejects(copyVerifiedObject({...b, put:async()=>{throw Error("provider failure");}}, entry, source), /provider failure/);
});

test("R2 copies snapshot caller-owned input before awaiting", async () => {
  const b = bucket();
  const data = source.slice(0);
  const mutable = {...entry};
  const pending = copyVerifiedObject(b, mutable, data);
  mutable.sourcePath = "different/path";
  mutable.sha256 = "f".repeat(64);
  new Uint8Array(data).fill(0);
  const result = await pending;
  assert.equal(result.key, await objectKey(entry));
  assert.equal(result.sha256, entry.sha256);
});
