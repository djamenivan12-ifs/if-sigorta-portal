import { financialArchives } from "@/lib/archives/read";
import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/requireApiRole";
import { createServiceClient } from "@/lib/supabase/service";
export async function GET(_request:Request, context:{params:Promise<{id:string}>}) {
  const auth=await requireApiRole(["admin"]);
  if(!auth.success)return auth.response;
  const db=createServiceClient();
  const {id}=await context.params;
  const {data,error}=await db.from("client_refunds").select("proof_path").eq("id",id).maybeSingle();
  let proofPath=data?.proof_path;
  if(!error&&!proofPath){
    try {for(const archive of await financialArchives(db)){
      const refund=(archive.snapshot.client_refunds as Record<string,unknown>[]).find(r=>r.id===id);
      if(typeof refund?.proof_path==="string")proofPath=refund.proof_path;
    }}catch{return NextResponse.json({error:"Archives indisponibles."},{status:503});}
  }
  if(error||!proofPath)return NextResponse.json({error:"Justificatif indisponible."},{status:404,headers:{"Cache-Control":"private, no-store"}});
  const signed=await db.storage.from("refund-proofs").createSignedUrl(proofPath,60,{download:true});
  if(signed.error)return NextResponse.json({error:"Téléchargement indisponible."},{status:503,headers:{"Cache-Control":"private, no-store"}});
  return new NextResponse(null,{status:302,headers:{Location:signed.data.signedUrl,"Cache-Control":"private, no-store"}});
}
