// Exact HTTPS origins observed during the normal supervised login.
// Only the original site may navigate documents. The API may receive the
// browser's normal login/dashboard XHR or fetch traffic, never navigation.
// No arbitrary host, wildcard subdomain, direct API call or token handling.
const site="https://skylinegroupsigorta.com";
const api="https://api.skylinegroupsigorta.com";
export function loginNetworkAllowed(raw,method,kind,navigation=false){
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.username||u.password)return false;
  if(u.origin===site)return ["GET","HEAD","POST","OPTIONS"].includes(method);
  if(u.origin!==api||navigation)return false;
  return ["xhr","fetch"].includes(kind)&&["GET","POST","OPTIONS"].includes(method);
 }catch{return false;}
}
export function isLoginApiOrigin(raw){
 try{const u=new URL(raw);return u.origin===api&&!u.username&&!u.password;}catch{return false;}
}
