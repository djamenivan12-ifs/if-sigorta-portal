import {NextResponse} from "next/server";
import {requireApiRole} from "@/lib/auth/requireApiRole";
import {createServiceClient} from "@/lib/supabase/service";
import {processClaimedNotification} from "@/lib/notifications/processOutbox";
import {deliveryLabel} from "@/lib/notifications/deliveryLabel";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
 const auth=await requireApiRole(["admin","agent"]);
 if(!auth.success)return auth.response;
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({success:false,error:"Origine non autorisée."},{status:403,headers});
 const {id}=await params;
 let body;try{body=await request.json();}catch{return NextResponse.json({success:false,error:"Demande invalide."},{status:400,headers});}
 if(!uuid.test(id)||typeof body?.operationId!=="string"||!uuid.test(body.operationId))return NextResponse.json({success:false,error:"Identifiant d’envoi invalide."},{status:400,headers});
 try {
  const db=createServiceClient();
  const {data,error}=await db.rpc("claim_policy_notification",{p_request_id:id,p_actor_id:auth.user.id,p_operation_id:body.operationId});
  if(error){
   const expected=["42501","P0002","22023","40001","P0001"].includes(error.code);
   const status=error.code==="42501"?403:error.code==="P0002"?404:error.code==="22023"?400:expected?409:503;
   return NextResponse.json({success:false,error:expected?error.message:"Envoi indisponible. Rechargez le dossier avant de réessayer.",completed:expected,retryAfter:error.code==="P0001"?60:0},{status,headers});
  }
  if(!data?.event)throw Error("Événement absent.");
  if(!data.claimed){
   const event=data.event,completed=event.status==="sent"||event.status==="failed";
   return NextResponse.json({success:event.status==="sent"&&event.delivery_status!=="failed",completed,retryAfter:60,message:deliveryLabel(event.status,event.delivery_status),error:event.delivery_error??event.last_error??undefined},{status:completed?200:202,headers});
  }
  const result=await processClaimedNotification(data.event,db);
  return NextResponse.json({success:result.sent===1,completed:true,retryAfter:60,message:result.sent?"Notification transmise à WhatsApp. La réception reste à confirmer.":undefined,error:result.error},{status:result.sent?200:502,headers});
 }catch{
  return NextResponse.json({success:false,completed:false,error:"Le résultat de l’envoi est incertain. Rechargez le dossier pour vérifier son état avant toute relance."},{status:503,headers});
 }
}
