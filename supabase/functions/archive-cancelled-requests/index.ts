import { createClient } from "@supabase/supabase-js";
import { archiveCancelledBatch } from "../../../lib/archives/worker.ts";
Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return new Response(null,{status:405});
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  let token: unknown; let previewId: string | undefined;
  try { const body=await request.json(); token=body.token; if(typeof body.previewId==="string" && /^[0-9a-f-]{36}$/.test(body.previewId))previewId=body.previewId; } catch { return new Response(null,{status:400}); }
  if(typeof token!=="string" || token.length!==72) return new Response(null,{status:401});
  const auth=await db.rpc("consume_cancelled_archive_token",{p_token:token});
  if(auth.error || auth.data!==true) return new Response(null,{status:401});
  try { return Response.json(await archiveCancelledBatch(db,previewId)); }
  catch { return Response.json({error:"Archive worker unavailable"},{status:503}); }
});
