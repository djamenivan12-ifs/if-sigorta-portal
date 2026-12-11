// Production bucket bootstrap: deliberately has no document operations.
// Even changing STORAGE_MODE cannot unlock this build.
const VERSION="documents-locked-v1";
const reply=(status,body)=>Response.json({...body,version:VERSION},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export function handle(request,env){
 const url=new URL(request.url);
 if(request.method==="GET"&&url.pathname==="/version"&&!url.search){
  const configured=env.STORAGE_MODE==="disabled"&&typeof env.R2_DOCUMENTS?.head==="function";
  return configured?reply(200,{status:"locked",storageEnabled:false}):reply(503,{status:"locked",storageEnabled:false});
 }
 return reply(503,{error:"storage_disabled",storageEnabled:false});
}
export default {fetch:handle};
