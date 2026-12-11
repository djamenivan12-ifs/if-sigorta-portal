import {lstat,readFile} from "node:fs/promises";
import {validWorkerSecret} from "./worker-status-contract.mjs";
import {createAlertJournal} from "./preview-alert-journal.mjs";
import {startPreviewMonitor} from "./preview-monitor.mjs";

// Hosting rehearsal only. The image deliberately contains no Playwright,
// provider client, queue runner, Supabase key, or real purchasing capability.
const keyPath="/run/if-auto/bridge.key";
const stateParent="/app/state";
let monitor;
try{
 if(process.env.IF_AUTO_HOST_PREVIEW!=="1"||typeof process.getuid!=="function"||process.getuid()===0)throw Error("unsafe_host_configuration");
 const keyInfo=await lstat(keyPath),stateInfo=await lstat(stateParent);
 if(!keyInfo.isFile()||keyInfo.isSymbolicLink()||keyInfo.size<64||keyInfo.size>65||(keyInfo.mode&0o077)!==0||!stateInfo.isDirectory()||stateInfo.isSymbolicLink())throw Error("invalid_private_mounts");
 const key=(await readFile(keyPath,"utf8")).replace(/\n$/u,"");
 if(!validWorkerSecret(key))throw Error("invalid_key");
 const alerts=await createAlertJournal("/app/alerts");
 monitor=await startPreviewMonitor({
  baseUrl:process.env.IF_AUTO_MONITOR_BRIDGE_URL,
  secret:key,journalDir:stateParent+"/pilot-state.local",port:8787,
  onObservation:async state=>{const result=await alerts.observe(state);if(result.recorded)console.log(JSON.stringify({type:"preview_alert",...result.event}));},
  onTransition:state=>console.log(JSON.stringify(state))
 });
 console.log(JSON.stringify({status:"host_preview_monitor_started",operationalWorkerReady:false}));
 let stopping=false;
 const stop=async()=>{if(stopping)return;stopping=true;try{await monitor.close();}catch{process.exitCode=1;}};
 process.once("SIGINT",stop);process.once("SIGTERM",stop);
}catch{console.error("Hosted preview monitor refused startup: check explicit opt-in, non-root user, private mounts and loopback bridge.");process.exitCode=1;}
