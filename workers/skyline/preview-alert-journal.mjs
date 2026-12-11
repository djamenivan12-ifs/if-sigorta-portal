import {lstat,readdir,readFile,open,mkdir} from "node:fs/promises";
import {join} from "node:path";
const healthy=new Set(["preview_idle","preview_stopped"]);
const incidents=new Set(["bridge_unavailable","unexpected_gate_open","manual_review_required","heartbeat_stale"]);
const maxRecords=1000;
const fileName=n=>String(n).padStart(4,"0")+".json";
const event=(n,state)=>({version:1,sequence:n,kind:state==="healthy"?"recovery":"incident",state,purchaseAuthorized:false});
async function inspect(dir){
 const st=await lstat(dir);
 if(!st.isDirectory()||st.isSymbolicLink())throw Error("invalid_alert_directory");
 const files=(await readdir(dir)).sort();
 if(files.length>maxRecords)throw Error("alert_capacity_exceeded");
 let state="healthy";
 for(let i=0;i<files.length;i++){
  if(files[i]!==fileName(i))throw Error("invalid_alert_journal");
  const path=join(dir,files[i]),info=await lstat(path);
  if(!info.isFile()||info.isSymbolicLink()||info.size>256)throw Error("invalid_alert_record");
  const r=JSON.parse(await readFile(path,"utf8"));
  if(!r||!(incidents.has(r.state)||r.state==="healthy")||r.state===state||JSON.stringify(r)!==JSON.stringify(event(i,r.state)))throw Error("invalid_alert_record");
  state=r.state;
 }
 return {state,next:files.length};
}
export async function createAlertJournal(dir,{create=false}={}){
 if(create){try{await mkdir(dir,{mode:0o700});}catch(e){if(e.code!=="EEXIST")throw e;}}
 await inspect(dir);
 let busy=false;
 return Object.freeze({async observe(state){
  if(busy)throw Error("concurrent_alert_write");
  const nextState=healthy.has(state)?"healthy":incidents.has(state)?state:null;
  if(!nextState)throw Error("invalid_alert_state");
  busy=true;
  try{
   const current=await inspect(dir);
   if(current.state===nextState)return {recorded:false};
   if(current.next>=maxRecords)throw Error("alert_capacity_exceeded");
   const item=event(current.next,nextState);
   const f=await open(join(dir,fileName(current.next)),"wx",0o600);
   try{await f.writeFile(JSON.stringify(item)+"\n","utf8");await f.sync();}finally{await f.close();}
   return {recorded:true,event:item};
  }finally{busy=false;}
 }});
}
