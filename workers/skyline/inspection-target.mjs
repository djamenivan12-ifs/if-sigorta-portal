const origin="https://skylinegroupsigorta.com";
export function isFormUrl(raw){
 try {const u=new URL(raw);return u.origin===origin&&/^\/app\/yssatinalma(?:~\d+)?\/?$/i.test(u.pathname);}catch{return false;}
}
export function classifyPages(urls){
 const count=urls.filter(isFormUrl).length;
 if(count===1)return "form_ready";
 if(count>1)return "multiple_forms";
 return urls.some(raw=>{try{return new URL(raw).origin===origin;}catch{return false;}})?"skyline_form_not_open":"skyline_origin_not_found";
}
