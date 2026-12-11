import {workerLocalDossierResponse} from "../../../../workers/skyline/worker-status-contract.mjs";
import {readLocalReservedDossier} from "../../../../lib/automation/read-local-worker-settings.mjs";
export const runtime="nodejs";
export async function POST(request){
 const url=new URL(request.url);
 if(process.env.NODE_ENV!=="development"||process.env.IF_AUTO_LOCAL_BRIDGE!=="1"||process.env.IF_AUTO_LOCAL_BRIDGE_DB!=="1"||process.env.IF_AUTO_LOCAL_BRIDGE_CLAIM!=="1"||process.env.IF_AUTO_LOCAL_BRIDGE_DOSSIER!=="1"||!["127.0.0.1","localhost"].includes(url.hostname))return Response.json({error:"unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
 return workerLocalDossierResponse(request,{secret:process.env.IF_AUTO_WORKER_SECRET,readDossier:readLocalReservedDossier});
}
