interface Statement {
  bind(...values: unknown[]): Statement;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface CleanupDatabase {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}
interface CleanupBucket {
  delete(keys: string[]): Promise<void>;
}

export async function cleanupDocuments(db: CleanupDatabase, bucket: CleanupBucket, now: number): Promise<void> {
  // The batch is atomic. Referenced documents never enter the deletion queue.
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO document_cleanup_queue(storage_key,created_at) " +
      "SELECT p.storage_key,? FROM pending_documents p WHERE p.expires_at<=? " +
      "AND NOT EXISTS (SELECT 1 FROM uploaded_documents u WHERE u.storage_key=p.storage_key) LIMIT 20").bind(now, now),
    db.prepare("DELETE FROM pending_documents WHERE expires_at<=? " +
      "AND storage_key IN (SELECT storage_key FROM document_cleanup_queue) " +
      "AND NOT EXISTS (SELECT 1 FROM uploaded_documents u WHERE u.storage_key=pending_documents.storage_key)").bind(now),
    db.prepare("INSERT OR IGNORE INTO document_cleanup_queue(storage_key,created_at) " +
      "SELECT storage_key,? FROM payment_receipt_objects WHERE state='staged' AND expires_at<=? LIMIT 20").bind(now, now),
    db.prepare("DELETE FROM payment_receipt_objects WHERE state='staged' AND expires_at<=? " +
      "AND storage_key IN (SELECT storage_key FROM document_cleanup_queue)").bind(now),
    db.prepare("INSERT OR IGNORE INTO document_cleanup_queue(storage_key,created_at) " +
      "SELECT storage_key,? FROM policy_upload_objects WHERE state='staged' AND expires_at<=? LIMIT 20").bind(now, now),
    db.prepare("DELETE FROM policy_upload_objects WHERE state='staged' AND expires_at<=? " +
      "AND storage_key IN (SELECT storage_key FROM document_cleanup_queue)").bind(now),
    db.prepare("INSERT OR IGNORE INTO document_cleanup_queue(storage_key,created_at) " +
      "SELECT storage_key,? FROM refund_proof_objects WHERE state='staged' AND expires_at<=? LIMIT 20").bind(now, now),
    db.prepare("DELETE FROM refund_proof_objects WHERE state='staged' AND expires_at<=? " +
      "AND storage_key IN (SELECT storage_key FROM document_cleanup_queue)").bind(now),
    db.prepare("DELETE FROM partner_request_drafts WHERE partner_id IN " +
      "(SELECT partner_id FROM partner_request_drafts WHERE expires_at<=? LIMIT 20)").bind(now),
    db.prepare("DELETE FROM auth_rate_limits WHERE key_hash IN " +
      "(SELECT key_hash FROM auth_rate_limits WHERE window_start<? LIMIT 500)").bind(now - 86400),
    db.prepare("DELETE FROM account_recovery_codes WHERE token_sha256 IN " +
      "(SELECT token_sha256 FROM account_recovery_codes WHERE expires_at<? LIMIT 100)").bind(now - 86400),
  ]);
  const queued = await db.prepare("SELECT storage_key FROM document_cleanup_queue ORDER BY created_at LIMIT 20")
    .all<{ storage_key: string }>();
  const keys = queued.results.map(row => row.storage_key);
  if (!keys.length) return;
  if (keys.some(key => !/^documents\/v1\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key))) {
    throw new Error("Invalid document cleanup key");
  }
  // A failed object deletion leaves the queue intact for the next run.
  await bucket.delete(keys);
  await db.batch(keys.flatMap(key => [
    db.prepare("DELETE FROM document_integrity WHERE storage_key=?").bind(key),
    db.prepare("DELETE FROM document_cleanup_queue WHERE storage_key=?").bind(key),
  ]));
}
