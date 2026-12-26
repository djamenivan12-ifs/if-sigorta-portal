#!/usr/bin/env node
'use strict';
/* eslint-disable @typescript-eslint/no-require-imports */

// Compare two reviewed data-manifest CSV files. No database connection is made.
// The manifests must contain metadata only; never pass raw customer exports here.
const fs = require('node:fs');
const path = require('node:path');

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field.length === 0) quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some(v => v.trim() !== '')) rows.push(row);
      row = []; field = '';
    } else field += c;
  }
  if (quoted) throw new Error('CSV has an unterminated quoted field.');
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ''));
    if (row.some(v => v.trim() !== '')) rows.push(row);
  }
  if (!rows.length) throw new Error('CSV is empty.');
  const headers = rows.shift().map(h => h.trim());
  if (new Set(headers).size !== headers.length) throw new Error('CSV has duplicate headers.');
  return rows.map((values, i) => {
    if (values.length !== headers.length) throw new Error(`Row ${i + 2} has ${values.length} fields; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((h, j) => [h, values[j].trim()]));
  });
}

function loadManifest(file) {
  const raw = fs.readFileSync(file, 'utf8');
  // Parse header names independently so required columns are checked even for empty manifests.
  const headers = raw.split(/\r?\n/, 1)[0].split(',').map(h => h.trim());
  for (const h of ['schema_name', 'table_name', 'row_count', 'scope_complete']) {
    if (!headers.includes(h)) throw new Error(`${path.basename(file)} is missing required column: ${h}`);
  }
  const rows = parseCsv(raw);
  const map = new Map();
  for (const r of rows) {
    const key = `${r.schema_name}.${r.table_name}`;
    if (!r.schema_name || !r.table_name) throw new Error(`${path.basename(file)} contains a row without schema/table name.`);
    if (map.has(key)) throw new Error(`${path.basename(file)} contains duplicate table: ${key}`);
    if (!/^\d+$/.test(r.row_count)) throw new Error(`${key} has an invalid row_count.`);
    const scope = r.scope_complete.toLowerCase();
    if (scope !== 'true' && scope !== 'false') throw new Error(`${key} has an invalid scope_complete; expected true or false.`);
    map.set(key, { count: BigInt(r.row_count), complete: scope === 'true' });
  }
  return map;
}

function compare(source, target) {
  const keys = [...new Set([...source.keys(), ...target.keys()])].sort();
  return keys.map(key => {
    const s = source.get(key), t = target.get(key);
    let status = 'MATCH';
    if (!s) status = 'MISSING_SOURCE';
    else if (!t) status = 'MISSING_TARGET';
    else if (!s.complete || !t.complete) status = 'INCOMPLETE_SCOPE';
    else if (s.count !== t.count) status = 'COUNT_MISMATCH';
    return { table: key, source: s ? String(s.count) : '-', target: t ? String(t.count) : '-', status };
  });
}

if (require.main === module) {
  const [, , sourcePath, targetPath] = process.argv;
  if (!sourcePath || !targetPath) {
    console.error('Usage: node compare-data-manifests.cjs <source-manifest.csv> <target-manifest.csv>');
    process.exitCode = 2;
  } else {
    try {
      const result = compare(loadManifest(sourcePath), loadManifest(targetPath));
      console.log('table,source_rows,target_rows,status');
      for (const r of result) console.log([r.table, r.source, r.target, r.status].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
      if (result.some(r => r.status !== 'MATCH')) process.exitCode = 1;
    } catch (e) {
      console.error(e.message);
      process.exitCode = 2;
    }
  }
}

module.exports = { parseCsv, loadManifest, compare };
