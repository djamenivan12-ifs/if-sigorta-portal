try{
 const r=await fetch("http://127.0.0.1:8787/healthz",{redirect:"error",signal:AbortSignal.timeout(3000)});
 const body=await r.json();
 if(r.status!==200||body.protocol!=="if-auto-monitor-v1"||body.mode!=="local_preview_only"||!["preview_idle","preview_stopped"].includes(body.state)||body.monitorResponsive!==true||["operationalWorkerReady","canClaim","canPurchase","canUpload","automaticRetryAllowed"].some(k=>body[k]!==false))process.exitCode=1;
}catch{process.exitCode=1;}
