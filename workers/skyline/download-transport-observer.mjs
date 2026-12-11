// Metadata-only, bounded network observation. No raw URL, filename, body, identity or secret in report.
const methods=new Set(["GET","POST","HEAD","OPTIONS","PUT","PATCH","DELETE"]);
const types=new Set(["xhr","fetch","document","other"]);
export function createDownloadObservation(context,{origin="https://skylinegroupsigorta.com",limit=50}={}){
 const requests=new Map(),pending=new Set(),pages=new Map();
 let active=true,overflow=false,downloads=0,metadataUnavailable=0;
 const onRequest=req=>{
  if(!active||!types.has(req.resourceType()))return;
  try{
   const u=new URL(req.url());
   if(!["https:","http:"].includes(u.protocol))return;
   if(requests.size>=limit){overflow=true;return;}
   requests.set(req,{scope:u.origin===origin?"same_origin":"other_origin",method:methods.has(req.method())?req.method():"OTHER",type:req.resourceType(),redirected:!!req.redirectedFrom(),statusClass:null,pdf:false,binary:false,json:false,attachment:false,completed:false});
  }catch{}
 };
 const onResponse=res=>{
  const row=requests.get(res.request());if(!active||!row)return;
  const status=res.status();
  row.statusClass=Number.isInteger(status)&&status>=100&&status<=599?Math.floor(status/100)+"xx":null;
  const task=(async()=>{
   try{
    const mime=(await res.headerValue("content-type")??"").split(";")[0].trim().toLowerCase();
    const disposition=(await res.headerValue("content-disposition")??"").split(";")[0].trim().toLowerCase();
    row.pdf=mime==="application/pdf";row.binary=mime==="application/octet-stream";row.json=mime==="application/json"||mime.endsWith("+json");row.attachment=disposition==="attachment";
   }catch{metadataUnavailable++;}
  })();
  pending.add(task);task.finally(()=>pending.delete(task));
 };
 const onFinished=req=>{const row=requests.get(req);if(row)row.completed=true;};
 const onDownload=()=>{if(active)downloads++;};
 const attach=page=>{if(!active||pages.has(page))return;page.on("download",onDownload);pages.set(page,true);};
 const listeners=[["request",onRequest],["response",onResponse],["requestfinished",onFinished],["page",attach]];
 for(const [event,fn] of listeners)context.on(event,fn);
 for(const p of context.pages())attach(p);
 return {async stop(){
  if(!active)throw Error("observation_already_stopped");
  active=false;
  for(const [event,fn] of listeners)context.off(event,fn);
  for(const p of pages.keys())p.off("download",onDownload);
  let timer;
  await Promise.race([Promise.allSettled([...pending]),new Promise(resolve=>{timer=setTimeout(resolve,2000)})]);clearTimeout(timer);
  const incompleteMetadata=pending.size>0;
  const grouped=new Map();
  for(const row of requests.values()){
   const key=JSON.stringify(row);grouped.set(key,(grouped.get(key)??0)+1);
  }
  const report={mode:"local_download_metadata_only",downloads,overflow,metadataUnavailable,incompleteMetadata,requests:[...grouped].map(([key,count])=>({...JSON.parse(key),count})),bodyRead:false,cloudflareContacted:false,purchasePerformedByProbe:false};
  requests.clear();pages.clear();return report;
 }};
}
