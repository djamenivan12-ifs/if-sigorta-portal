// Keep the original form contracts at the edge. The preview API still authorizes
// each read and mutation. No endpoint accepts a host, table or storage key from a form.
import { validatePriceGridRequest, validatePriceRanges } from "./lib/insurance/validatePriceRanges.ts";
import { savePrices, saveCosts, editDirectory, editPricing, removeEmptyPartner, requestPolicyNotice } from "./writes.mjs";

const json = data => Response.json(data);
const error = (status,message) => Response.json({ success:false,error:message }, {status});
const stale = () => error(409,"Ces données ont changé. Rechargez la page avant de les modifier.");
const invalid = () => error(400,"Vérifiez les champs du formulaire.");
const uuid = () => crypto.randomUUID();
const string = value => typeof value==="string"?value.trim():"";
const cents = n => {
  if(typeof n!=="number"||!Number.isFinite(n)||n<=0||n>999999999.99||Math.abs(n*100-Math.round(n*100))>0.00001)throw Error("amount");
  return Math.round(n*100);
};
function convertRange(r) {
  return {minimum_age:r.minimumAge,maximum_age:r.maximumAge,one_year_price_minor:cents(r.oneYearPrice),
    two_year_price_minor:cents(r.twoYearPrice),is_active:r.isActive?1:0};
}
async function body(request){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")throw Error("type");
  const reader=request.body?.getReader();
  if(!reader)throw Error("missing");
  const decoder=new TextDecoder("utf8",{fatal:true});
  let total=0,text="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>96000){await reader.cancel();throw Error("too large");}
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.releaseLock();}
  const data=JSON.parse(text+decoder.decode());
  if(!data||Array.isArray(data)||typeof data!=="object")throw Error("invalid");
  return data;
}
function service(request,env) {
  return async (path,method="GET",data)=>{
    const target=new URL(request.url);
    const [name,query]=path.split("?");
    target.pathname=name;
    target.search=query??"";
    const headers=new Headers();
    for(const key of ["origin","cookie","cf-connecting-ip"]) {
      const value=request.headers.get(key);
      if(value)headers.set(key,value);
    }
    if(data)headers.set("content-type","application/json");
    return env.API.fetch(new Request(target,{headers,method,body:data?JSON.stringify(data):undefined,redirect:"manual"}));
  };
}
async function settings(call,path,b){
  // An already open management tab can still send the native versioned form.
  // The same authenticated API enforces permissions and version conflicts.
  if(!Object.hasOwn(b,"expected")&&Number.isSafeInteger(b.version)&&typeof b.operationId==="string")
    return call(path,"PUT",b);
  const response=await call(path);
  if(!response.ok)return response;
  const {version,values}=await response.json();
  const bank=path.endsWith("/bank");
  if(!b.expected||typeof b.expected!=="object")return invalid();
  const fields=bank?["beneficiary","bankName","iban"]:["whatsappCountryCode","whatsappNumber"];
  const normalized=(k,v)=>k==="whatsappCountryCode"?string(v).replace(/^\+/,""):
    k==="iban"?string(v).replace(/\s/g,"").toUpperCase():string(v);
  for(const key of fields){
    if(typeof b.expected[key]!=="string")return invalid();
    const old=values?.[key]??(key==="whatsappCountryCode"?"90":"");
    if(normalized(key,old)!==normalized(key,b.expected[key]))return stale();
  }
  const saved=Object.fromEntries(fields.map(k=>[k,normalized(k,b[k])]));
  const result=await call(path,"PUT",{...saved,version,operationId:uuid()});
  if(!result.ok)return result;
  return json({success:true,saved});
}
async function grids(call,db,b,partner){
  const bulk=partner===null;
  if(bulk&&(!b.confirmAll||typeof b.revision!=="string"))return invalid();
  const checked=bulk?validatePriceRanges(b):validatePriceGridRequest(b);
  if(!checked.success)return error(400,checked.error);
  const rows=checked.ranges.map(convertRange);
  if(!rows.some(r=>r.is_active===1))return invalid();
  if(partner===undefined)return savePrices(db,call,checked,rows,convertRange);
  const path="/api/admin/pricing/partner-grids"+(bulk?"":"?partnerId="+partner);
  const previous=await call(path);
  if(!previous.ok)return previous;
  const current=await previous.json();
  if(bulk){
    if(b.revision!==current.revision)return stale();
  }else{
    const expected=checked.expectedRanges.map(convertRange).sort((a,b)=>a.minimum_age-b.minimum_age);
    if(JSON.stringify(expected)!==JSON.stringify(current.rows))return stale();
  }
  const response=await call(path,"PUT",{operationId:uuid(),revision:current.revision,rows});
  if(!response.ok)return response;
  if(bulk)return json({success:true,partnerCount:current.partnerCount});
  const result=await db.prepare("SELECT id,minimum_age minimumAge,maximum_age maximumAge,one_year_price_minor/100.0 oneYearPrice,two_year_price_minor/100.0 twoYearPrice,is_active isActive FROM partner_price_ranges WHERE partner_id=? ORDER BY minimum_age,id").bind(partner).all();
  return json({success:true,ranges:result.results.map(r=>({...r,isActive:!!r.isActive}))});
}
async function dispatch(request,env){
  const url=new URL(request.url),path=url.pathname,method=request.method,call=service(request,env);
  const archive=path.match(/^\/api\/admin\/archives\/([a-z0-9_-]{1,128})$/i);
  if(archive&&method==="GET"&&url.searchParams.has("file")){
    const index=url.searchParams.get("file");
    if(!/^\d{1,2}$/.test(index))return invalid();
    return call(path+"/files/"+index);
  }
  if(path==="/api/admin/search"&&method==="GET"){
    const q=string(url.searchParams.get("q"));
    if(q.length<2||q.length>200)return invalid();
    const response=await call("/api/admin/requests?limit=8&q="+encodeURIComponent(q));
    if(!response.ok)return response;
    const {rows,total}=await response.json();
    return json({success:true,total,rows:rows.map(r=>({id:r.id,code:r.request_code,status:r.status,
      clientName:[r.first_name,r.last_name].filter(Boolean).join(" "),partnerName:r.company_name??null}))});
  }
  const notice=path.match(/^\/api\/admin\/requests\/([a-z0-9_-]{1,128})\/whatsapp$/i);
  if(notice&&method==="POST")return requestPolicyNotice(env.DB,call,notice[1],await body(request));
  const policy=path.match(/^\/api\/partner\/requests\/([a-z0-9_-]{1,128})\/policy$/i);
  if(policy&&method==="POST"){
    const {policyYear}=await body(request);
    if(policyYear!==1&&policyYear!==2)return invalid();
    const base="/api/partner/requests/"+policy[1];
    const response=await call(base);
    if(!response.ok)return response;
    const {policies}=await response.json();
    const doc=policies?.find(d=>d.policy_year===policyYear&&d.available===true);
    if(!doc)return error(404,"Ce document est temporairement indisponible.");
    return json({success:true,downloadUrl:base+"/policies/"+encodeURIComponent(doc.id)});
  }
  if(method==="PUT"&&["/api/admin/settings/bank","/api/admin/settings/contact"].includes(path))
    return settings(call,path,await body(request));
  const grid=path.match(/^\/api\/admin\/partners(?:\/([a-z0-9_-]{1,128}))?\/prices$/i);
  if(method==="PUT"&&(grid||path==="/api/admin/settings/prices"))
    return grids(call,env.DB,await body(request),grid?(grid[1]??null):undefined);
  if(path==="/api/admin/accounting/insurance-rates"&&method==="POST")return saveCosts(env.DB,call,await body(request));
  const price=path.match(/^\/api\/admin\/accounting\/insurance-(companies|rates)(?:\/([a-zA-Z0-9_-]{1,128}))?$/);
  if(price&&(method==="POST"&&!price[2]||method==="PATCH"&&price[2]))return editPricing(env.DB,call,price[1],price[2],await body(request));
  const directory=path.match(/^\/api\/admin\/(agents|partners)(?:\/([a-zA-Z0-9_-]{1,128}))?$/);
  if(directory){
    const partner=directory[1]==="partners",id=directory[2];
    if(!id&&method==="POST"){
      const b=await body(request);
      if(!partner&&!["admin","agent"].includes(b.role))return invalid();
      const operationId=uuid();
      const response=await call("/api/admin/staff","POST",{operationId,email:b.email,password:b.password,
        role:partner?"partner":b.role,name:partner?b.managerName:[string(b.firstName),string(b.lastName)].join(" ").trim(),
        ...(partner?{countryCode:b.whatsappCountryCode,phone:b.whatsappNumber,companyName:b.companyName}:{})});
      if(!response.ok)return response;
      const result=await response.json();
      return json({...result,...(partner?{partnerCode:"PART-"+operationId.slice(0,8).toUpperCase()}:{})});
    }
    if(id&&method==="PATCH")return editDirectory(env.DB,call,partner,id,await body(request));
    if(id&&partner&&method==="DELETE")return removeEmptyPartner(env.DB,call,id);
  }
  return env.API.fetch(request);
}
export async function portalApi(request,env){
  try{return await dispatch(request,env);}
  catch(e){
    if(e instanceof SyntaxError||["missing","invalid","amount","type","too large"].includes(e?.message))return invalid();
    if(e?.name==="AccountingError"||e?.constructor?.name==="AccountingError")return error(400,"Vérifiez la grille tarifaire.");
    return error(503,"Service temporairement indisponible.");
  }
}
