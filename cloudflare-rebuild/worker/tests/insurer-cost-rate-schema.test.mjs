import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const migrationsDir = join(import.meta.dirname, "../migrations");

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationsDir).filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name)).sort()) {
    db.exec(readFileSync(join(migrationsDir, file), "utf8"));
  }
  return db;
}

function setActor(db, actor = "test:admin") {
  db.prepare("UPDATE accounting_rate_actor_context SET actor = ? WHERE singleton_id = 1").run(actor);
}

function insertRate(db, {
  id, company = "insurer-1", minAge, maxAge, duration = 1,
  effective = "2027-01-01", active = 1, costMinor = 12500
}) {
  db.prepare(`INSERT INTO insurance_cost_rates
    (id, insurance_company_id, min_age, max_age, duration_years, real_cost_minor, effective_from, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, company, minAge, maxAge, duration, costMinor, effective, active);
}

test("D1 insurer rate schema rejects invalid values and overlapping inclusive active ranges", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-a", minAge: 0, maxAge: 17 });
    insertRate(db, { id: "rate-b", minAge: 18, maxAge: 30 });

    assert.throws(() => insertRate(db, { id: "rate-overlap", minAge: 17, maxAge: 20 }), /overlapping active insurance cost rate/i);
    assert.throws(() => insertRate(db, { id: "rate-bad-duration", minAge: 31, maxAge: 40, duration: 3 }), /CHECK constraint failed/i);
    assert.throws(() => insertRate(db, { id: "rate-bad-money", minAge: 31, maxAge: 40, costMinor: -1 }), /CHECK constraint failed/i);

    // Separate durations and effective dates are separate rate scopes.
    insertRate(db, { id: "rate-two-year", minAge: 0, maxAge: 17, duration: 2 });
    insertRate(db, { id: "rate-next-effective", minAge: 0, maxAge: 17, effective: "2028-01-01" });

    // An inactive row may overlap, but activating it must fail.
    insertRate(db, { id: "rate-inactive", minAge: 10, maxAge: 12, active: 0 });
    setActor(db);
    assert.throws(() => db.prepare("UPDATE insurance_cost_rates SET is_active = 1 WHERE id = ?").run("rate-inactive"), /overlapping active insurance cost rate/i);
  } finally {
    db.close();
  }
});

test("D1 insurer company names are case-insensitively unique and assigned business codes are immutable", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name, business_code) VALUES (?, ?, ?)").run("insurer-1", "Skyline", "SKY");
    assert.throws(() => db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-2", " skyline "), /UNIQUE constraint failed/i);
    assert.throws(() => db.prepare("UPDATE insurance_companies SET business_code = ? WHERE id = ?").run("OTHER", "insurer-1"), /business code is immutable/i);
    assert.doesNotThrow(() => db.prepare("UPDATE insurance_companies SET name = ? WHERE id = ?").run("Skyline Sigorta", "insurer-1"));
  } finally {
    db.close();
  }
});

test("D1 insurer rate migration is recorded and FK references are valid", () => {
  const db = freshDb();
  try {
    assert.equal(db.prepare("SELECT count(*) AS n FROM schema_migrations WHERE id = ?").get("0003_insurer_cost_rate_foundation").n, 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    const required = ["insurance_companies", "insurance_cost_rates", "insurance_cost_rate_history", "accounting_operations"];
    const actual = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
    for (const name of required) assert.ok(actual.includes(name), `missing table ${name}`);
  } finally {
    db.close();
  }
});

test("D1 material rate edits automatically preserve the previous values in history", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-history", minAge: 0, maxAge: 17, costMinor: 12500 });
    setActor(db);

    db.prepare("UPDATE insurance_cost_rates SET real_cost_minor = ? WHERE id = ?").run(13999, "rate-history");
    const snapshot = db.prepare("SELECT insurance_cost_rate_id, min_age, max_age, duration_years, real_cost_minor, effective_from, is_active, changed_by FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-history");
    assert.deepEqual({ ...snapshot }, {
      insurance_cost_rate_id: "rate-history",
      min_age: 0,
      max_age: 17,
      duration_years: 1,
      real_cost_minor: 12500,
      effective_from: "2027-01-01",
      is_active: 1,
      changed_by: "test:admin"
    });

    // Insurer and duration changes are also material and must preserve their previous values.
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-2", "Other insurer");
    db.prepare("UPDATE insurance_cost_rates SET insurance_company_id = ? WHERE id = ?").run("insurer-2", "rate-history");
    db.prepare("UPDATE insurance_cost_rates SET duration_years = ? WHERE id = ?").run(2, "rate-history");
    const historyRows = db.prepare("SELECT insurance_company_id, duration_years, real_cost_minor FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").all("rate-history");
    assert.equal(historyRows.length, 3);
    assert.ok(historyRows.some((row) => row.insurance_company_id === "insurer-1" && row.duration_years === 1 && row.real_cost_minor === 12500));
    assert.ok(historyRows.some((row) => row.insurance_company_id === "insurer-1" && row.duration_years === 1 && row.real_cost_minor === 13999));
    assert.ok(historyRows.some((row) => row.insurance_company_id === "insurer-2" && row.duration_years === 1 && row.real_cost_minor === 13999));

    // Non-material timestamp changes do not create an extra rate snapshot.
    db.prepare("UPDATE insurance_cost_rates SET updated_at = ? WHERE id = ?").run("2027-02-01T00:00:00Z", "rate-history");
    assert.equal(db.prepare("SELECT count(*) AS n FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-history").n, 3);
    assert.equal(db.prepare("SELECT count(*) AS n FROM schema_migrations WHERE id = ?").get("0004_rate_change_history_trigger").n, 1);
  } finally {
    db.close();
  }
});


test("D1 material rate changes fail closed when authenticated actor context is absent", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-no-actor", minAge: 0, maxAge: 17, costMinor: 12500 });

    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rates SET real_cost_minor = ? WHERE id = ?").run(13999, "rate-no-actor"),
      /rate change requires authenticated actor context/i
    );
    assert.equal(db.prepare("SELECT real_cost_minor FROM insurance_cost_rates WHERE id = ?").get("rate-no-actor").real_cost_minor, 12500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-no-actor").n, 0);
  } finally {
    db.close();
  }
});

test("D1 rate history captures the trusted actor from the transaction context", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-actor", minAge: 0, maxAge: 17, costMinor: 12500 });

    // Simulate the statements executed by one trusted D1 batch.
    db.exec("BEGIN");
    try {
      db.prepare("UPDATE accounting_rate_actor_context SET actor = ? WHERE singleton_id = 1").run("admin:user-42");
      db.prepare("UPDATE insurance_cost_rates SET real_cost_minor = ? WHERE id = ?").run(13999, "rate-actor");
      db.prepare("INSERT INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)")
        .run("op-actor-1", "admin:user-42", "insurance_cost_rate.update", JSON.stringify({ rateId: "rate-actor" }), JSON.stringify({ updated: true }));
      db.prepare("UPDATE accounting_rate_actor_context SET actor = NULL WHERE singleton_id = 1").run();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    const snapshot = db.prepare("SELECT changed_by FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-actor");
    assert.equal(snapshot.changed_by, "admin:user-42");
    assert.equal(db.prepare("SELECT actor FROM accounting_rate_actor_context WHERE singleton_id = 1").get().actor, null);
    assert.equal(db.prepare("SELECT actor FROM accounting_operations WHERE id = ?").get("op-actor-1").actor, "admin:user-42");
  } finally {
    db.close();
  }
});

test("D1 rate update rolls back actor context, history, and rate when accounting audit fails", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-rollback", minAge: 0, maxAge: 17, costMinor: 12500 });

    db.exec("BEGIN");
    try {
      db.prepare("UPDATE accounting_rate_actor_context SET actor = ? WHERE singleton_id = 1").run("admin:user-42");
      db.prepare("UPDATE insurance_cost_rates SET real_cost_minor = ? WHERE id = ?").run(13999, "rate-rollback");
      // Invalid JSON forces the audit insert to fail after the trigger has written history.
      db.prepare("INSERT INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)")
        .run("op-invalid", "admin:user-42", "insurance_cost_rate.update", "{invalid", JSON.stringify({ updated: true }));
      db.prepare("UPDATE accounting_rate_actor_context SET actor = NULL WHERE singleton_id = 1").run();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      assert.match(String(error), /CHECK constraint failed/i);
    }

    assert.equal(db.prepare("SELECT real_cost_minor FROM insurance_cost_rates WHERE id = ?").get("rate-rollback").real_cost_minor, 12500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-rollback").n, 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM accounting_operations WHERE id = ?").get("op-invalid").n, 0);
    assert.equal(db.prepare("SELECT actor FROM accounting_rate_actor_context WHERE singleton_id = 1").get().actor, null);
  } finally {
    db.close();
  }
});

test("accounting operation idempotency registry enforces unique keys and operation references", () => {
  const db = freshDb();
  try {
    const insertOperation = db.prepare("INSERT INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)");
    const payload = JSON.stringify({ requestId: "req-1" });
    const result = JSON.stringify({ ok: true });
    insertOperation.run("op-1", "admin:user-42", "payment.verify", payload, result);
    insertOperation.run("op-2", "admin:user-42", "payment.verify", payload, result);

    const link = db.prepare("INSERT INTO accounting_operation_idempotency (operation_key, accounting_operation_id) VALUES (?, ?)");
    link.run("payment.verify:req-1:attempt-1", "op-1");
    assert.throws(() => link.run("payment.verify:req-1:attempt-1", "op-2"), /accounting operation idempotency keys are immutable|UNIQUE constraint failed/i);
    assert.throws(() => link.run("payment.verify:req-2:attempt-1", "op-1"), /accounting operation idempotency keys are immutable|UNIQUE constraint failed/i);
    assert.equal(db.prepare("SELECT count(*) AS n FROM accounting_operation_idempotency").get().n, 1);
    assert.equal(db.prepare("SELECT count(*) AS n FROM schema_migrations WHERE id = ?").get("0006_accounting_operation_idempotency").n, 1);

    // Existing historical accounting operations do not need registry entries.
    assert.equal(db.prepare("SELECT count(*) AS n FROM accounting_operations").get().n, 2);
  } finally {
    db.close();
  }
});

test("accounting operation idempotency registry rejects blank and overlong keys", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)")
      .run("op-valid", "admin:user-42", "action", JSON.stringify({}), JSON.stringify({}));
    const link = db.prepare("INSERT INTO accounting_operation_idempotency (operation_key, accounting_operation_id) VALUES (?, ?)");
    assert.throws(() => link.run("   ", "op-valid"), /CHECK constraint failed/i);
    assert.throws(() => link.run("x".repeat(201), "op-valid"), /CHECK constraint failed/i);
    assert.doesNotThrow(() => link.run("refund.void:req-1:refund-1", "op-valid"));
  } finally {
    db.close();
  }
});


test("D1 active-rate overlap guards cover updates to age range, insurer, duration and effective date", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-2", "Other insurer");
    insertRate(db, { id: "rate-left", minAge: 0, maxAge: 17 });
    insertRate(db, { id: "rate-right", minAge: 18, maxAge: 30 });
    setActor(db);
    insertRate(db, { id: "rate-other-company", company: "insurer-2", minAge: 0, maxAge: 30 });
    insertRate(db, { id: "rate-two-year", minAge: 0, maxAge: 30, duration: 2 });
    insertRate(db, { id: "rate-next-date", minAge: 0, maxAge: 30, effective: "2028-01-01" });

    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rates SET min_age = 17 WHERE id = ?").run("rate-right"),
      /overlapping active insurance cost rate/i
    );
    assert.equal(db.prepare("SELECT min_age FROM insurance_cost_rates WHERE id = ?").get("rate-right").min_age, 18);

    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rates SET insurance_company_id = ? WHERE id = ?").run("insurer-2", "rate-left"),
      /overlapping active insurance cost rate/i
    );
    assert.equal(db.prepare("SELECT insurance_company_id FROM insurance_cost_rates WHERE id = ?").get("rate-left").insurance_company_id, "insurer-1");

    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rates SET duration_years = 2 WHERE id = ?").run("rate-left"),
      /overlapping active insurance cost rate/i
    );
    assert.equal(db.prepare("SELECT duration_years FROM insurance_cost_rates WHERE id = ?").get("rate-left").duration_years, 1);

    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rates SET effective_from = '2028-01-01' WHERE id = ?").run("rate-left"),
      /overlapping active insurance cost rate/i
    );
    assert.equal(db.prepare("SELECT effective_from FROM insurance_cost_rates WHERE id = ?").get("rate-left").effective_from, "2027-01-01");
  } finally {
    db.close();
  }
});

test("D1 inactive rate may be edited into an overlapping range but cannot be activated until conflict is removed", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-active", minAge: 18, maxAge: 30 });
    insertRate(db, { id: "rate-inactive-edit", minAge: 40, maxAge: 50, active: 0 });
    setActor(db);

    db.prepare("UPDATE insurance_cost_rates SET min_age = 20, max_age = 25 WHERE id = ?").run("rate-inactive-edit");
    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rates SET is_active = 1 WHERE id = ?").run("rate-inactive-edit"),
      /overlapping active insurance cost rate/i
    );
    assert.equal(db.prepare("SELECT is_active FROM insurance_cost_rates WHERE id = ?").get("rate-inactive-edit").is_active, 0);

    db.prepare("UPDATE insurance_cost_rates SET min_age = 31, max_age = 35 WHERE id = ?").run("rate-inactive-edit");
    db.prepare("UPDATE insurance_cost_rates SET is_active = 1 WHERE id = ?").run("rate-inactive-edit");
    assert.equal(db.prepare("SELECT is_active FROM insurance_cost_rates WHERE id = ?").get("rate-inactive-edit").is_active, 1);
  } finally {
    db.close();
  }
});


test("D1 insurer cost-rate history is append-only", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-1", "Skyline");
    insertRate(db, { id: "rate-immutable-history", minAge: 0, maxAge: 17, costMinor: 12500 });
    setActor(db);
    db.prepare("UPDATE insurance_cost_rates SET real_cost_minor = ? WHERE id = ?").run(13999, "rate-immutable-history");

    const snapshot = db.prepare("SELECT id, real_cost_minor FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-immutable-history");
    assert.ok(snapshot?.id);
    assert.equal(snapshot.real_cost_minor, 12500);
    assert.throws(
      () => db.prepare("UPDATE insurance_cost_rate_history SET real_cost_minor = 1 WHERE id = ?").run(snapshot.id),
      /insurance cost rate history is immutable/i
    );
    assert.throws(
      () => db.prepare("DELETE FROM insurance_cost_rate_history WHERE id = ?").run(snapshot.id),
      /insurance cost rate history is immutable/i
    );
    // REPLACE is a distinct SQLite conflict action and must not bypass append-only audit guards.
    assert.throws(
      () => db.prepare("INSERT OR REPLACE INTO insurance_cost_rate_history (id, insurance_cost_rate_id, insurance_company_id, min_age, max_age, duration_years, real_cost_minor, effective_from, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(snapshot.id, "rate-immutable-history", "insurer-1", 0, 17, 1, 1, "2027-01-01", 1),
      /insurance cost rate history is immutable/i
    );
    assert.equal(db.prepare("SELECT real_cost_minor FROM insurance_cost_rate_history WHERE id = ?").get(snapshot.id).real_cost_minor, 12500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM schema_migrations WHERE id = ?").get("0007_immutable_rate_history").n, 1);
  } finally {
    db.close();
  }
});


test("D1 foundation migrations are safely re-applicable without rewriting immutable history", () => {
  const db = freshDb();
  try {
    db.prepare("INSERT INTO insurance_companies (id, name) VALUES (?, ?)").run("insurer-rerun", "Rerun insurer");
    insertRate(db, { id: "rate-rerun", company: "insurer-rerun", minAge: 0, maxAge: 17, costMinor: 12345 });
    setActor(db);
    db.prepare("UPDATE insurance_cost_rates SET real_cost_minor = ? WHERE id = ?").run(12346, "rate-rerun");
    const historyBefore = db.prepare("SELECT id, real_cost_minor FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-rerun");

    for (const file of readdirSync(migrationsDir).filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name)).sort()) {
      db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    }

    const historyAfter = db.prepare("SELECT id, real_cost_minor FROM insurance_cost_rate_history WHERE insurance_cost_rate_id = ?").get("rate-rerun");
    assert.deepEqual({ ...historyAfter }, { ...historyBefore });
    assert.equal(db.prepare("SELECT real_cost_minor FROM insurance_cost_rates WHERE id = ?").get("rate-rerun").real_cost_minor, 12346);
    assert.equal(db.prepare("SELECT count(*) AS n FROM schema_migrations").get().n, readdirSync(migrationsDir).filter(name => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name)).length);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});


test("D1 accounting operations are append-only, including REPLACE conflict writes", () => {
  const db = freshDb();
  try {
    const payload = JSON.stringify({ requestId: "req-audit" });
    const result = JSON.stringify({ ok: true });
    db.prepare("INSERT INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)")
      .run("op-immutable", "admin:42", "payment.verify", payload, result);

    assert.throws(
      () => db.prepare("UPDATE accounting_operations SET action = ? WHERE id = ?").run("payment.refund", "op-immutable"),
      /accounting operations are immutable/i
    );
    assert.throws(
      () => db.prepare("DELETE FROM accounting_operations WHERE id = ?").run("op-immutable"),
      /accounting operations are immutable/i
    );
    assert.throws(
      () => db.prepare("INSERT OR REPLACE INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)")
        .run("op-immutable", "admin:99", "payment.refund", JSON.stringify({}), JSON.stringify({ changed: true })),
      /accounting operations are immutable/i
    );

    const row = db.prepare("SELECT actor, action, payload_json, result_json FROM accounting_operations WHERE id = ?").get("op-immutable");
    assert.deepEqual({ ...row }, { actor: "admin:42", action: "payment.verify", payload_json: payload, result_json: result });
  } finally {
    db.close();
  }
});

test("D1 accounting idempotency bindings cannot be updated, deleted, or replaced", () => {
  const db = freshDb();
  try {
    const payload = JSON.stringify({});
    const result = JSON.stringify({ ok: true });
    const op = db.prepare("INSERT INTO accounting_operations (id, actor, action, payload_json, result_json) VALUES (?, ?, ?, ?, ?)");
    op.run("op-idem-a", "admin:42", "payment.verify", payload, result);
    op.run("op-idem-b", "admin:42", "payment.verify", payload, result);
    db.prepare("INSERT INTO accounting_operation_idempotency (operation_key, accounting_operation_id) VALUES (?, ?)")
      .run("payment.verify:req-a:attempt-1", "op-idem-a");

    assert.throws(
      () => db.prepare("UPDATE accounting_operation_idempotency SET accounting_operation_id = ? WHERE operation_key = ?")
        .run("op-idem-b", "payment.verify:req-a:attempt-1"),
      /accounting operation idempotency keys are immutable/i
    );
    assert.throws(
      () => db.prepare("DELETE FROM accounting_operation_idempotency WHERE operation_key = ?").run("payment.verify:req-a:attempt-1"),
      /accounting operation idempotency keys are immutable/i
    );
    assert.throws(
      () => db.prepare("INSERT OR REPLACE INTO accounting_operation_idempotency (operation_key, accounting_operation_id) VALUES (?, ?)")
        .run("payment.verify:req-a:attempt-1", "op-idem-b"),
      /accounting operation idempotency keys are immutable/i
    );
    assert.throws(
      () => db.prepare("INSERT OR REPLACE INTO accounting_operation_idempotency (operation_key, accounting_operation_id) VALUES (?, ?)")
        .run("payment.verify:req-b:attempt-1", "op-idem-a"),
      /accounting operation idempotency keys are immutable/i
    );

    assert.equal(
      db.prepare("SELECT accounting_operation_id FROM accounting_operation_idempotency WHERE operation_key = ?")
        .get("payment.verify:req-a:attempt-1").accounting_operation_id,
      "op-idem-a"
    );
    assert.equal(db.prepare("SELECT count(*) AS n FROM accounting_operation_idempotency").get().n, 1);
  } finally {
    db.close();
  }
});
