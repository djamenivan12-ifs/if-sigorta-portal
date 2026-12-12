// Session classification from explicitly observed markers only.
// No login credentials, cookie storage, CAPTCHA solving, or navigation.
const origin="https://skylinegroupsigorta.com";
export function classifySessionObservation(o){
 const result=(state,reason)=>({state,reason,sessionRestored:false,canPurchase:false,canUpload:false});
 if(!o||typeof o.url!=="string"||![o.loginVisible,o.challengeVisible,o.authenticatedMarkerVisible].every(v=>typeof v==="boolean"))return result("unknown","invalid_observation");
 let u;try{u=new URL(o.url);}catch{return result("unknown","invalid_url");}
 if(u.origin!==origin||u.username||u.password)return result("unknown","unexpected_origin");
 if(o.challengeVisible)return result("challenge","operator_required");
 const p=u.pathname.replace(/\/+$/,"").toLowerCase()||"/";
 if(o.loginVisible&&o.authenticatedMarkerVisible)return result("unknown","conflicting_markers");
 if(p==="/login"||o.loginVisible)return result("expired","operator_login_required");
 if(o.authenticatedMarkerVisible&&["/","/app/yssatinalma","/app/policeislemleri"].includes(p))return result("authenticated","observed_marker_only");
 return result("unknown","unverified_session");
}
