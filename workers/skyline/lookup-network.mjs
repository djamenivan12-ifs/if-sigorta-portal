// Read-only diagnostic. No response body, URL, query, headers, cookies,
// request body, identity values or raw error text are collected in the report.
export function observeLookupNetwork(page){
 const rows=new Map(),groups=new Map();
 let overflow=false;
 const record=request=>{
  try{
   const url=new URL(request.url());
   if(!["http:","https:"].includes(url.protocol)||!["xhr","fetch","document","other"].includes(request.resourceType()))return;
   if(rows.size>=50){overflow=true;return;}
   const method=request.method();
   // Internal grouping only; never return paths or hashes.
   const key=method+" "+url.origin+url.pathname;
   if(!groups.has(key))groups.set(key,groups.size+1);
   rows.set(request,{group:groups.get(key),scope:url.origin==="https://skylinegroupsigorta.com"?"same_origin":"other_origin",method:["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"].includes(method)?method:"OTHER",type:request.resourceType(),status:null,outcome:"pending"});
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

// Install before navigation to detect persistent sockets, including those opened
// before the lookup. Count frame events only during the explicit observation window.
// No URLs, payloads, headers, credentials, or response bodies are read or logged.
export function createSocketObserver(context){
 let active=null;
 const attached=new Map(),sockets=new Map();
 const attach=page=>{
  if(attached.has(page))return;
  const onSocket=socket=>{
   const send=()=>{if(active?.page===page)active.sent++;};
   const receive=()=>{if(active?.page===page)active.received++;};
   const close=()=>{socket.off("framesent",send);socket.off("framereceived",receive);socket.off("close",close);sockets.delete(socket);};
   sockets.set(socket,{page,close});
   socket.on("framesent",send);socket.on("framereceived",receive);socket.on("close",close);
   if(active?.page===page)active.opened++;
  };
  page.on("websocket",onSocket);attached.set(page,onSocket);
 };
 context.on("page",attach);
 for(const page of context.pages())attach(page);
 return {
  start(page){
   if(active)throw Error("Observation already active");
   active={page,alreadyOpen:[...sockets.values()].filter(s=>s.page===page).length,opened:0,sent:0,received:0};
  },
  stop(){
   if(!active)return null;
   const {alreadyOpen,opened,sent,received}=active;active=null;
   return {alreadyOpen,opened,sent,received};
  },
  dispose(){
   active=null;context.off("page",attach);
   for(const [page,fn] of attached)page.off("websocket",fn);
   for(const s of [...sockets.values()])s.close();
   attached.clear();
  }
 };
}
