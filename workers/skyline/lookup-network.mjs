// Read-only diagnostic. No response body, URL, query, headers, cookies,
// request body, identity values or raw error text are collected in the report.
export function observeLookupNetwork(page){
 const rows=new Map(),groups=new Map();
 let overflow=false;
 const record=request=>{
  try{
   const url=new URL(request.url());
   if(url.origin!=="https://skylinegroupsigorta.com"||!["xhr","fetch"].includes(request.resourceType()))return;
   if(rows.size>=50){overflow=true;return;}
   const method=request.method();
   // Internal grouping only; never return paths or hashes.
   const key=method+" "+url.pathname;
   if(!groups.has(key))groups.set(key,groups.size+1);
   rows.set(request,{group:groups.get(key),method:["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"].includes(method)?method:"OTHER",type:request.resourceType(),status:null,outcome:"pending"});
  }catch{}
 };
 const response=res=>{const row=rows.get(res.request());if(row)row.status=res.status();};
 const finished=req=>{const row=rows.get(req);if(row)row.outcome="finished";};
 const failed=req=>{const row=rows.get(req);if(row)row.outcome="failed";};
 const listeners=[["request",record],["response",response],["requestfinished",finished],["requestfailed",failed]];
 for(const [event,fn] of listeners)page.on(event,fn);
 return {stop(){
  for(const [event,fn] of listeners)page.off(event,fn);
  const requests=[...rows.values()].map(r=>({...r}));
  rows.clear();groups.clear();
  return {overflow,requests};
 }};
}
