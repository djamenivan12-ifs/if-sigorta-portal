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
