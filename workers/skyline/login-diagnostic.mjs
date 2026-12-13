// Redacted observation only; no response bodies, URLs, cookies or credentials.
const origin="https://skylinegroupsigorta.com";
const creditStates=new Set(["observed","unexpected_dashboard_route","dashboard_changed","heading_missing_or_ambiguous","balance_missing_or_ambiguous","invalid_balance_format","evaluation_unavailable","not_tested"]);
export function loginRoute(raw){
 try{const u=new URL(raw);if(u.origin!==origin||u.username||u.password)return "other_origin";
  if(u.pathname.replace(/\/+$/,"")==="/login")return "login";
  if(u.pathname==="/")return u.search||u.hash?"dashboard_variant":"dashboard";
  return "other_skyline_route";
 }catch{return "unknown";}
}
export function redactLoginDiagnostic({url,creditStatus,loginVisible,challengeVisible,thirdPartyBlocked,sameOriginAuthErrors,openPages}={}){
 const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 const bool=v=>typeof v==="boolean"?v:null;
 return {route:loginRoute(url),creditStatus:creditStates.has(creditStatus)?creditStatus:"unknown",loginVisible:bool(loginVisible),challengeVisible:bool(challengeVisible),thirdPartyBlocked:count(thirdPartyBlocked),sameOriginAuthErrors:count(sameOriginAuthErrors),openPages:count(openPages)};
}
