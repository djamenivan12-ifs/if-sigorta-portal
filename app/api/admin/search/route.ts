import {NextResponse} from "next/server";
import {requireApiRole} from "@/lib/auth/requireApiRole";
import {loadRequestPage} from "@/lib/admin/loadRequestPage";
import {consumeRateLimit} from "@/lib/security/rateLimit";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request) {
 const auth=await requireApiRole(["admin","agent"]);if(!auth.success)return auth.response;
 const query=(new URL(request.url).searchParams.get("q")??"").trim();
 if(query.length<2)return NextResponse.json({rows:[],total:0},{headers});
 if(query.length>100)return NextResponse.json({error:"Recherche trop longue."},{status:400,headers});
 const limit=await consumeRateLimit({namespace:"admin-quick-search",identifier:auth.user.id,limit:90,windowSeconds:60});
 if(!limit.allowed)return NextResponse.json({error:"Patientez quelques secondes avant de réessayer."},{status:limit.unavailable?503:429,headers:{...headers,"Retry-After":String(limit.retryAfterSeconds)}});
 try {
  const result=await loadRequestPage(auth.user.id,{search:query},1,true);
  const rows=result.rows.slice(0,6).map((row:{id:string;request_code:string;status:string;client?:{first_name?:string;last_name?:string};partner?:{company_name?:string}})=>({
   id:row.id,code:row.request_code,status:row.status,
   clientName:[row.client?.first_name,row.client?.last_name].filter(Boolean).join(" ")||"Client non renseigné",
   partnerName:row.partner?.company_name??null,
  }));
  return NextResponse.json({rows,total:result.total},{headers});
 }catch{return NextResponse.json({error:"Recherche rapide temporairement indisponible."},{status:503,headers});}
}
