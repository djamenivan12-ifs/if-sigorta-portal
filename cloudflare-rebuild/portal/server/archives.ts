import "server-only";
import {archive,type PortalClient} from "@/lib/cloudflare/server";
import type {ArchiveManifest} from "./worker";
export type ArchiveIndex={id:string;request_code:string;storage_path:string;sha256:string;archived_at:string;has_financial:boolean};
export async function readArchive(_db:PortalClient,index:ArchiveIndex):Promise<ArchiveManifest> {
  const data=await archive(index.id);
  if(data.version!==1||data.request.request_code!==index.request_code)throw Error("Archive invalide.");
  const records=data.records;
  return {version:1,files:data.files.map((item:{key:string;sha256:string})=>({path:item.key,sha256:item.sha256,bucket:"archives"})),
    snapshot:{request:{...data.request,calculated_price:data.request.calculated_price_minor/100},client:data.client,
      payments:records.payments.map((p:Record<string,number>)=>({...p,expected_amount:p.expected_amount_minor/100})),
      insurance_policies:records.policies,uploaded_documents:records.documents,client_refunds:records.refunds}};
}
// D1 snapshots are non-destructive. All transactions remain in the live tables.
export async function financialArchives(db:PortalClient):Promise<ArchiveManifest[]> {
  if (!db) throw Error("Accès indisponible.");
  return [];
}
export function mergeArchivedRows(live:Record<string,unknown>[],archived:Record<string,unknown>[]) {
  const ids=new Set(live.map(row=>row.id));
  for(const row of archived)if(!ids.has(row.id))live.push({...row,archived:true});
}
