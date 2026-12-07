import "server-only";
import {unstable_cache} from "next/cache";
import {createServiceClient} from "@/lib/supabase/service";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ARCHIVE_BUCKET, sha256, type ArchiveManifest } from "./worker";
import { collectRows } from "@/lib/supabase/collectRows";
export type ArchiveIndex = {id:string;request_code:string;storage_path:string;sha256:string;archived_at:string;has_financial:boolean};
export async function readArchive(db:SupabaseClient,index:ArchiveIndex):Promise<ArchiveManifest> {
  const file=await db.storage.from(ARCHIVE_BUCKET).download(index.storage_path);
  if(file.error||!file.data) throw Error("Archive temporairement indisponible.");
  const bytes=await file.data.arrayBuffer();
  if(await sha256(bytes)!==index.sha256) throw Error("L’intégrité de l’archive n’a pas pu être vérifiée.");
  const manifest=JSON.parse(new TextDecoder().decode(bytes)) as ArchiveManifest;
  if(manifest.version!==1||manifest.snapshot.request.id!==index.id)throw Error("Archive invalide.");
  return manifest;
}
const cachedFinancialArchive=unstable_cache(async(index:ArchiveIndex)=>readArchive(createServiceClient(),index),["cancelled-financial-archive-v1"],{revalidate:3600});
export async function financialArchives(db:SupabaseClient) {
  const rows=await collectRows((from,to)=>db.from("cancelled_request_archives").select("*").eq("has_financial",true).order("id").range(from,to));
  // Compatible deployment before the archive migration; other errors must fail closed.
  if(rows.error){if(["42P01","PGRST205"].includes(String((rows.error as {code?:string}).code)))return [];throw Error("Archives comptables indisponibles.");}
  const results:ArchiveManifest[]=[];
  for(let i=0;i<rows.data.length;i+=5) results.push(...await Promise.all(rows.data.slice(i,i+5).map(row=>cachedFinancialArchive(row as ArchiveIndex))));
  return results;
}
export function mergeArchivedRows(live:Record<string,unknown>[],archived:Record<string,unknown>[]) {
  const ids=new Set(live.map(row=>row.id));
  for(const row of archived)if(!ids.has(row.id)){live.push({...row,archived:true});ids.add(row.id);}
}
