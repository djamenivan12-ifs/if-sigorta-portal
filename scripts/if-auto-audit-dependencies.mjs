import {spawnSync} from "node:child_process";
let blocked=false;
for(const [scope,cwd,args] of [["app_runtime",".",["--omit=dev"]],["app_all",".",[]],["worker_runtime","workers/skyline",["--omit=dev"]]]){
 const cmd=process.platform==="win32"?"npm.cmd":"npm";
 const r=spawnSync(cmd,["audit","--json",...args],{cwd,encoding:"utf8",maxBuffer:8*1024*1024,timeout:90000,shell:process.platform==="win32"});
 try{
  const data=JSON.parse(r.stdout);
  if(!data.metadata?.vulnerabilities||!data.vulnerabilities)throw Error("audit unavailable");
  const counts=data.metadata.vulnerabilities;
  console.log(JSON.stringify({scope,counts,packages:Object.entries(data.vulnerabilities).map(([name,v])=>({name,severity:v.severity,direct:v.isDirect,range:v.range,fixAvailable:typeof v.fixAvailable==="object"?{name:v.fixAvailable.name,version:v.fixAvailable.version,isSemVerMajor:v.fixAvailable.isSemVerMajor}:v.fixAvailable,advisories:v.via.filter(a=>typeof a==="object").map(a=>({title:a.title,url:a.url,severity:a.severity}))}))},null,2));
  if(scope!=="app_all"&&(counts.high>0||counts.critical>0))blocked=true;
 }catch{console.error(JSON.stringify({scope,status:"audit_unavailable"}));blocked=true;}
}
if(blocked){console.error("Release security gate blocked; inspect findings before changing versions.");process.exitCode=1;}
