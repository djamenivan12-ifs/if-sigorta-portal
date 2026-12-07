import {NextResponse} from "next/server";
import {requireApiRole} from "@/lib/auth/requireApiRole";
import {createServiceClient} from "@/lib/supabase/service";
import {readArchive} from "@/lib/archives/read";
import {sha256} from "@/lib/archives/worker";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
 const auth=await requireApiRole(["admin"]);if(!auth.success)return auth.response;
 const {id}=await params;const db=createServiceClient();
 const {data,error}=await db.from("cancelled_request_archives").select("*").eq("id",id).maybeSingle();
 if(error)return NextResponse.json({error:"Archives indisponibles."},{status:503,headers});
 if(!data)return NextResponse.json({error:"Archive introuvable."},{status:404,headers});
 try {
  const archive=await readArchive(db,data);const selected=new URL(request.url).searchParams.get("file");
  if(selected!==null){
   if(!/^\d+$/.test(selected)||!archive.files[Number(selected)])return new Response(null,{status:404,headers});
   const file=archive.files[Number(selected)],download=await db.storage.from(file.bucket).download(file.path);
   if(download.error||!download.data)throw Error("Missing file");
   const bytes=await download.data.arrayBuffer();if(await sha256(bytes)!==file.sha256)throw Error("File changed");
   return new Response(bytes,{headers:{...headers,"Content-Type":download.data.type||"application/octet-stream","Content-Disposition":`attachment; filename="piece-${Number(selected)+1}"`}});
  }
  return new Response(JSON.stringify(archive,null,2),{headers:{...headers,"Content-Type":"application/json; charset=utf-8","Content-Disposition":`attachment; filename="archive-${id}.json"`}});
 }catch{return NextResponse.json({error:"Archive non vérifiée ou temporairement indisponible."},{status:503,headers});}
}
