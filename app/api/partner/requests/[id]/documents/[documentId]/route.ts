import {NextResponse} from "next/server";
import {requireApiPartner} from "@/lib/auth/requireApiPartner";
import {createServiceClient} from "@/lib/supabase/service";

export async function GET(_request:Request,{params}:{params:Promise<{id:string;documentId:string}>}) {
 const auth=await requireApiPartner();
 if(!auth.success)return auth.response;
 const {id,documentId}=await params,db=createServiceClient();
 const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
 const {data:dossier,error}=await db.from("insurance_requests").select("id").eq("id",id).eq("source","partner").eq("partner_id",auth.partner.id).maybeSingle();
 if(error)return NextResponse.json({error:"Document temporairement indisponible."},{status:503,headers});
 if(!dossier)return NextResponse.json({error:"Document introuvable."},{status:404,headers});
 const {data:document,error:docError}=await db.from("uploaded_documents").select("storage_path").eq("id",documentId).eq("request_id",id).maybeSingle();
 if(docError||!document)return NextResponse.json({error:"Document introuvable."},{status:404,headers});
 const {data:link,error:linkError}=await db.storage.from("insurance-documents").createSignedUrl(document.storage_path,300);
 if(linkError||!link)return NextResponse.json({error:"Document temporairement indisponible."},{status:503,headers});
 return NextResponse.redirect(link.signedUrl,{status:302,headers});
}
