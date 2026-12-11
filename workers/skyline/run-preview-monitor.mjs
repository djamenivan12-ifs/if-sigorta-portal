import {fileURLToPath} from "node:url";
import {createAlertJournal} from "./preview-alert-journal.mjs";
import {startPreviewMonitor} from "./preview-monitor.mjs";
if(process.env.IF_AUTO_LOCAL_MONITOR!=="1"){
 console.error("Explicit local preview monitor opt-in required.");process.exitCode=1;
}else{
 let monitor;
 try{
  const alerts=await createAlertJournal(fileURLToPath(new URL("./preview-alerts.local/",import.meta.url)),{create:true});
  monitor=await startPreviewMonitor({baseUrl:process.env.IF_AUTO_MONITOR_BRIDGE_URL,secret:process.env.IF_AUTO_MONITOR_SECRET,journalDir:fileURLToPath(new URL("./pilot-state.local/",import.meta.url)),port:Number(process.env.IF_AUTO_MONITOR_PORT??"8787"),onObservation:async state=>{const result=await alerts.observe(state);if(result.recorded)console.log(JSON.stringify({type:"preview_alert",...result.event}));},onTransition:state=>console.log(JSON.stringify(state))});
  console.log(JSON.stringify({status:"local_monitor_started",port:monitor.port,operationalWorkerReady:false}));
  let stopping=false;
  const stop=async()=>{if(stopping)return;stopping=true;try{await monitor.close();}catch{process.exitCode=1;}};
  process.once("SIGINT",stop);process.once("SIGTERM",stop);
 }catch{console.error("Local preview monitor blocked: invalid configuration or unavailable local port.");process.exitCode=1;}
}
