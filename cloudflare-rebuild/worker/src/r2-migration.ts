// Internal preview migration primitive. No HTTP route or deletion capability.
// The caller must obtain an authorized, private source export and manifest.
const sourceBuckets = ["insurance-documents", "cancelled-request-archives", "refund-proofs"] as const;
type SourceBucket = typeof sourceBuckets[number];

export type MigrationObject = {
  sourceBucket: SourceBucket;
  sourcePath: string;
  bytes: number;
  sha256: string;
};

type StoredObject = {
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
};

export interface MigrationBucket {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, value: ArrayBuffer, options: {
    onlyIf: Headers;
    sha256: string;
    httpMetadata: { contentType: string; cacheControl: string; contentDisposition: string };
  }): Promise<unknown>;
}

const MAX_BYTES = 10 * 1024 * 1024;

async function digest(value: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", value)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validate(entry: MigrationObject): void {
  if (!sourceBuckets.includes(entry.sourceBucket)) throw new Error("unsupported_source_bucket");
  if (typeof entry.sourcePath !== "string" || entry.sourcePath.length === 0 ||
      entry.sourcePath.length > 1024 || entry.sourcePath.includes("\\") ||
      Array.from(entry.sourcePath).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
      entry.sourcePath.split("/").some(part => !part.trim() || part === "." || part === "..")) {
    throw new Error("invalid_source_path");
  }
  const maxBytes = entry.sourceBucket === "refund-proofs" ? 4 * 1024 * 1024 : MAX_BYTES;
  if (!Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > maxBytes) {
    throw new Error("unsupported_object_size");
  }
  if (typeof entry.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(entry.sha256)) throw new Error("invalid_sha256");
}

// Hash the legacy path rather than embedding identifying filenames in R2 keys.
// Include bucket scope so identically named source objects never collide.
export async function objectKey(entry: MigrationObject): Promise<string> {
  validate(entry);
  const path = new TextEncoder().encode(entry.sourcePath);
  return "migration/v1/" + entry.sourceBucket + "/" + await digest(path.buffer);
}

async function verifyExisting(object: StoredObject, entry: MigrationObject): Promise<void> {
  if (object.size !== entry.bytes) throw new Error("destination_size_mismatch");
  const bytes = await object.arrayBuffer();
  if (bytes.byteLength !== entry.bytes || await digest(bytes) !== entry.sha256) {
    throw new Error("destination_checksum_mismatch");
  }
}

// Idempotent write-once + verified readback. An existing object is never
// overwritten, including concurrent writers. Errors leave source untouched.
export async function copyVerifiedObject(
  bucket: MigrationBucket, entry: MigrationObject, source: ArrayBuffer,
): Promise<{ key: string; outcome: "copied" | "already_verified"; sha256: string; bytes: number }> {
  // Snapshot caller-owned inputs before the first asynchronous operation.
  entry = { ...entry };
  validate(entry);
  if (source.byteLength !== entry.bytes) throw new Error("source_size_mismatch");
  const data = source.slice(0);
  const key = await objectKey(entry);
  if (await digest(data) !== entry.sha256) throw new Error("source_checksum_mismatch");

  const existing = await bucket.get(key);
  if (existing) {
    await verifyExisting(existing, entry);
    return { key, outcome: "already_verified", sha256: entry.sha256, bytes: entry.bytes };
  }

  const written = await bucket.put(key, data, {
    onlyIf: new Headers({ "if-none-match": "*" }),
    sha256: entry.sha256,
    httpMetadata: {
      contentType: "application/octet-stream",
      contentDisposition: "attachment",
      cacheControl: "private, no-store",
    },
  });
  // A concurrent copy can win the condition. Always re-read and verify bytes.
  const stored = await bucket.get(key);
  if (!stored) throw new Error("destination_missing_after_put");
  await verifyExisting(stored, entry);
  return { key, outcome: written === null ? "already_verified" : "copied", sha256: entry.sha256, bytes: entry.bytes };
}
