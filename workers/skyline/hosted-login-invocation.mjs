// Additional operator authorization before the durable permit can be consumed.
const tokenPattern=/^[a-f0-9]{64}$/;
export function validInvocationToken(value){return typeof value==="string"&&tokenPattern.test(value);}
export function matchesInvocationToken(expected,supplied){
 if(!validInvocationToken(expected)||!validInvocationToken(supplied))return false;
 let difference=0;
 for(let i=0;i<64;i++)difference|=expected.charCodeAt(i)^supplied.charCodeAt(i);
 return difference===0;
}
export function checkHostedInvocation(env,token){
 if(env?.IF_AUTO_HOSTED_LOGIN_MODE!=="login-only"||env?.IF_AUTO_PROVIDER_LOGIN_APPROVED!=="1")return "preview_disabled";
 if(env?.IF_AUTO_HOSTED_LOGIN_BUDGET_APPROVED!=="1")return "budget_not_approved";
 if(!matchesInvocationToken(env?.LOGIN_INVOCATION_TOKEN,token))return "invocation_not_authorized";
 return null;
}
export function blockedInvocation(reason){return {mode:"hosted_login_only_preview",status:"blocked",reason,loginAttempted:false,authenticated:false,browserClosed:false,canClaim:false,canPurchase:false,canUpload:false,purchasePerformed:false,creditRequestPerformed:false,uploaded:false,automaticRetryAllowed:false};}
const reasons=new Set(["dashboard_verified_same_tab","preview_disabled","budget_not_approved","invocation_not_authorized","missing_private_configuration","permit_unavailable","unexpected_login_page","login_layout_or_challenge","login_layout_changed","invalid_login_configuration","authentication_not_verified","login_outcome_unverified","login_unavailable","login_post_not_observed","hosted_login_outcome_unverified","browser_cleanup_unverified"]);
export function sanitizeInvocationReceipt(r){
 if(r?.mode!=="hosted_login_only_preview"||!["passed","blocked"].includes(r.status)||!reasons.has(r.reason))return null;
 for(const k of ["canClaim","canPurchase","canUpload","purchasePerformed","creditRequestPerformed","uploaded","automaticRetryAllowed"])if(r[k]!==false)return null;
 for(const k of ["loginAttempted","authenticated","browserClosed"])if(typeof r[k]!=="boolean")return null;
 if(r.status==="passed"&&(!r.loginAttempted||!r.authenticated||!r.browserClosed||r.reason!=="dashboard_verified_same_tab"))return null;
 const out={...blockedInvocation(r.reason),status:r.status,loginAttempted:r.loginAttempted,authenticated:r.authenticated,browserClosed:r.browserClosed};
 if(r.diagnostic!==undefined){
  out.diagnostic={};
  for(const k of ["blocked","apiSuccess","apiAuthErrors","apiFailed"]){if(!Number.isSafeInteger(r.diagnostic?.[k])||r.diagnostic[k]<0)return null;out.diagnostic[k]=r.diagnostic[k];}
 }
 return out;
}
