'use strict';
/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCsv, loadManifest, compare } = require('../../exports/compare-data-manifests.cjs');

test('parses quoted CSV fields and escaped quotes', () => {
  const rows = parseCsv('schema_name,table_name,row_count,scope_complete,notes\npublic,clients,12,true,"contains, comma and ""quote"""\n');
  assert.equal(rows[0].notes, 'contains, comma and "quote"');
});

test('detects row count mismatches and incomplete scopes', () => {
  const source = new Map([
    ['public.clients', { count: 12n, complete: true }],
    ['public.payments', { count: 5n, complete: false }],
  ]);
  const target = new Map([
    ['public.clients', { count: 11n, complete: true }],
    ['public.payments', { count: 5n, complete: true }],
    ['public.refunds', { count: 0n, complete: true }],
  ]);
  assert.deepEqual(compare(source, target).map(x => [x.table, x.status]), [
    ['public.clients', 'COUNT_MISMATCH'],
    ['public.payments', 'INCOMPLETE_SCOPE'],
    ['public.refunds', 'MISSING_SOURCE'],
  ]);
});

test('flags absent target tables', () => {
  const result = compare(new Map([['public.clients', { count: 1n, complete: true }]]), new Map());
  assert.equal(result[0].status, 'MISSING_TARGET');
});

test('rejects missing required headers even when manifest has no rows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'if-manifest-'));
  const file = path.join(dir, 'bad.csv');
  try {
    fs.writeFileSync(file, 'schema_name,table_name,row_count\n');
    assert.throws(() => loadManifest(file), /missing required column: scope_complete/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects invalid row counts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'if-manifest-'));
  const file = path.join(dir, 'bad-count.csv');
  try {
    fs.writeFileSync(file, 'schema_name,table_name,row_count,scope_complete\npublic,clients,1.5,true\n');
    assert.throws(() => loadManifest(file), /invalid row_count/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects ambiguous completeness flags instead of treating them as false', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'if-manifest-'));
  const file = path.join(dir, 'bad-scope.csv');
  try {
    fs.writeFileSync(file, 'schema_name,table_name,row_count,scope_complete\\npublic,clients,1,yes\\n');
    assert.throws(() => loadManifest(file), /invalid scope_complete/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
