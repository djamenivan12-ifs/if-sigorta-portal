// Local operator probe only; never calls run(), reads credentials or launches browsers.
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function operatorProbe(request,env){
 const u=new URL(request.url);
 if(!["localhost","127.0.0.1"].includes(u.hostname)||request.method!=="GET"||u.pathname!=="/status"||u.search)return reply({error:"not_found"},404);
 try{
  const r=await env.LOGIN_PREVIEW.status();
  if(r?.mode!=="hosted_login_only_preview"||typeof r.hostedLoginEnabled!=="boolean"||typeof r.providerApproved!=="boolean"||r.canPurchase!==false||r.canUpload!==false||r.automaticRetryAllowed!==false)return reply({error:"unexpected_status"},502);
  const closed=!r.hostedLoginEnabled&&!r.providerApproved;
  return reply({status:closed?"connected_closed":"connected_not_closed",hostedLoginEnabled:r.hostedLoginEnabled,providerApproved:r.providerApproved,canPurchase:false,canUpload:false,automaticRetryAllowed:false,browserInvoked:false},closed?200:409);
 }catch{return reply({error:"private_binding_unavailable"},503);}
}
export default {fetch:operatorProbe};
