import type { SupabaseClient } from "@supabase/supabase-js";
export type ArchiveSnapshot = { request: Record<string, unknown>; client: Record<string, unknown>; [key: string]: unknown };
export type ArchiveFile = { bucket: string; path: string; sha256: string };
export type ArchiveManifest = { version: 1; snapshot: ArchiveSnapshot; files: ArchiveFile[] };
export const ARCHIVE_BUCKET = "cancelled-request-archives";
export async function sha256(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
}
export function sourceFiles(snapshot: ArchiveSnapshot) {
  const files = new Map<string, {bucket: string; path: string}>();
  for (const [table, bucket, field] of [["uploaded_documents","insurance-documents","storage_path"],["insurance_policies","insurance-documents","storage_path"],["client_refunds","refund-proofs","proof_path"]]) {
    for (const row of (snapshot[table] ?? []) as Record<string,unknown>[]) {
      if (typeof row[field] === "string" && row[field]) { const path = row[field] as string; files.set(bucket+":"+path,{bucket,path}); }
    }
  }
  return [...files.values()];
}
export async function archiveCancelledBatch(db: SupabaseClient, previewId?: string) {
  const claimed = previewId ? {data:[{request_id:previewId}],error:null} : await db.rpc("claim_cancelled_archives");
  if (claimed.error) throw Error("Queue unavailable");
  let archived=0, failed=0;
  const previews:{id:string;path:string;sha256:string}[]=[];
  for (const item of claimed.data ?? []) {
    try {
      const read = await db.rpc("cancelled_request_snapshot",{p_id:item.request_id});
      if (read.error || !read.data) throw Error("Snapshot unavailable");
      const snapshot = read.data as ArchiveSnapshot;
      if (snapshot.request.id !== item.request_id || snapshot.request.status !== "cancelled") throw Error("Dossier changed");
      const files: ArchiveFile[] = [];
      for (const source of sourceFiles(snapshot)) {
        const file = await db.storage.from(source.bucket).download(source.path);
        if (file.error || !file.data) throw Error("Attachment unavailable");
        files.push({...source,sha256:await sha256(await file.data.arrayBuffer())});
      }
      const manifest: ArchiveManifest = {version:1,snapshot,files};
      const text = JSON.stringify(manifest);
      const hash = await sha256(new TextEncoder().encode(text).buffer);
      const path = `${item.request_id}/${hash}.json`;
      const upload = await db.storage.from(ARCHIVE_BUCKET).upload(path,text,{contentType:"application/json",upsert:false});
      // A previous interrupted attempt may already have uploaded this exact archive.
      if (upload.error && !["409","Duplicate"].includes(String(upload.error.statusCode))) throw Error("Archive upload failed");
      const verification = await db.storage.from(ARCHIVE_BUCKET).download(path);
      if (verification.error || !verification.data || await sha256(await verification.data.arrayBuffer()) !== hash) throw Error("Archive verification failed");
      if (previewId) { previews.push({id:item.request_id,path,sha256:hash}); continue; }
      const finalized = await db.rpc("finalize_cancelled_archive",{p_id:item.request_id,p_snapshot:snapshot,p_path:path,p_sha256:hash});
      if (finalized.error || finalized.data !== true) throw Error("Archive finalization failed");
      archived++;
    } catch {
      failed++;
      // Preserve the dossier; the queue retries later. Never log client data or document paths.
      await db.from("cancelled_archive_queue").update({last_error:"Archivage non terminé ; dossier conservé."}).eq("request_id",item.request_id);
    }
  }
  return previewId ? {archived,failed,previews} : {archived,failed};
}
