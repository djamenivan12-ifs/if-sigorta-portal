// Run with Node 24+: node --experimental-sqlite --test tests/d1-synthetic-prototype.test.cjs
// Synthetic SQLite semantics test only; it is not a Cloudflare D1 integration test.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const schema = readFileSync(join(__dirname, '../prototypes/d1-synthetic/0001_schema.sql'), 'utf8');

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(schema);
  db.prepare("INSERT INTO synthetic_requests(request_id, status, updated_at) VALUES (?, 'awaiting_payment', ?)").run('req-synthetic-001', '2026-12-27T00:00:00.000Z');
  return db;
}

function confirmPayment(db, input) {
  const { operationId, requestId, actorRole, payloadHash, now } = input;
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous = db.prepare('SELECT request_id, operation_type, actor_role, payload_hash, outcome FROM synthetic_operation_ledger WHERE operation_id = ?').get(operationId);
    if (previous) {
      if (previous.request_id !== requestId || previous.operation_type !== 'confirm_payment' || previous.actor_role !== actorRole || previous.payload_hash !== payloadHash) {
        throw new Error('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
      }
      db.exec('COMMIT');
      return { replayed: true, outcome: previous.outcome };
    }

    if (!['admin', 'agent', 'partner'].includes(actorRole)) throw new Error('ACTOR_ROLE_NOT_ALLOWED');
    const request = db.prepare('SELECT status, version FROM synthetic_requests WHERE request_id = ?').get(requestId);
    if (!request) throw new Error('REQUEST_NOT_FOUND');
    if (request.status !== 'awaiting_payment') throw new Error('INVALID_STATE_TRANSITION');

    db.prepare("INSERT INTO synthetic_operation_ledger(operation_id, request_id, operation_type, actor_role, payload_hash, outcome, created_at) VALUES (?, ?, 'confirm_payment', ?, ?, 'payment_confirmed', ?)").run(operationId, requestId, actorRole, payloadHash, now);
    const changed = db.prepare("UPDATE synthetic_requests SET status = 'payment_confirmed', version = version + 1, updated_at = ? WHERE request_id = ? AND status = 'awaiting_payment' AND version = ?").run(now, requestId, request.version);
    if (Number(changed.changes) !== 1) throw new Error('CONCURRENT_STATE_CHANGE');
    db.prepare("INSERT INTO synthetic_request_events(operation_id, request_id, from_status, to_status, actor_role, created_at) VALUES (?, ?, 'awaiting_payment', 'payment_confirmed', ?, ?)").run(operationId, requestId, actorRole, now);
    db.exec('COMMIT');
    return { replayed: false, outcome: 'payment_confirmed' };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

const base = {
  operationId: 'op-synthetic-001',
  requestId: 'req-synthetic-001',
  actorRole: 'admin',
  payloadHash: 'sha256:synthetic-payload-a',
  now: '2026-12-27T00:01:00.000Z'
};

test('first confirmation updates state and records one operation plus one event', () => {
  const db = setup();
  assert.deepEqual(confirmPayment(db, base), { replayed: false, outcome: 'payment_confirmed' });
  assert.equal(db.prepare('SELECT status FROM synthetic_requests WHERE request_id = ?').get(base.requestId).status, 'payment_confirmed');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_operation_ledger').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_request_events').get().n, 1);
  db.close();
});

test('exact replay is idempotent and does not create another event', () => {
  const db = setup();
  confirmPayment(db, base);
  assert.deepEqual(confirmPayment(db, base), { replayed: true, outcome: 'payment_confirmed' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_operation_ledger').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_request_events').get().n, 1);
  db.close();
});

test('reusing an idempotency key with a different payload is rejected', () => {
  const db = setup();
  confirmPayment(db, base);
  assert.throws(() => confirmPayment(db, { ...base, payloadHash: 'sha256:synthetic-payload-b' }), /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_request_events').get().n, 1);
  db.close();
});

test('invalid state transition leaves no partial ledger or event', () => {
  const db = setup();
  db.prepare("UPDATE synthetic_requests SET status = 'payment_confirmed' WHERE request_id = ?").run(base.requestId);
  assert.throws(() => confirmPayment(db, { ...base, operationId: 'op-synthetic-002' }), /INVALID_STATE_TRANSITION/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_operation_ledger').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_request_events').get().n, 0);
  db.close();
});

test('disallowed role is rejected before any write', () => {
  const db = setup();
  assert.throws(() => confirmPayment(db, { ...base, actorRole: 'client' }), /ACTOR_ROLE_NOT_ALLOWED/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_operation_ledger').get().n, 0);
  db.close();
});

test('foreign-key constraint rejects a ledger row referencing a missing request', () => {
  const db = setup();
  assert.throws(() => db.prepare("INSERT INTO synthetic_operation_ledger(operation_id, request_id, operation_type, actor_role, payload_hash, outcome, created_at) VALUES (?, ?, 'confirm_payment', 'admin', ?, 'payment_confirmed', ?)").run('op-orphan', 'missing-request', 'sha256:synthetic', base.now), /FOREIGN KEY constraint failed/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM synthetic_operation_ledger').get().n, 0);
  db.close();
});
