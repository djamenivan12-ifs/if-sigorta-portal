// Only private uploads created by this Worker can be served. Historical policy
// metadata is retained without granting access to a source path or placeholder.
export function isPrivateDocumentKey(key: string): boolean {
  return /^documents\/v1\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key);
}
