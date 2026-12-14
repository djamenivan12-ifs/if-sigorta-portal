import "server-only";
import {createClient} from "@supabase/supabase-js";
import {timingSafeEqual} from "node:crypto";
import {mapDossierForLocalPreview} from "../../workers/skyline/dossier-payload.mjs";

const STAGING_URL="https://zgqbjbrsagsbliemytqo.supabase.co";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const HEX64=/^[a-f0-9]{64}$/u;
export const WORKER_PROTOCOL="if-auto-preview-v1";

export function stagingWorkerConfig(){
 const url=process.env.IF_AUTO_STAGING_SUPABASE_URL;
 const key=process.env.IF_AUTO_STAGING_SUPABASE_SERVICE_KEY;
 const secret=process.env.IF_AUTO_WORKER_SECRET;
 const signingKey=process.env.IF_AUTO_GRANT_SIGNING_KEY;
 if(process.env.IF_AUTO_WORKER_API_ENABLED!=="1"||process.env.IF_AUTO_WORKER_TARGET!=="staging"||
  url!==STAGING_URL||!key||!HEX64.test(secret??"")||!HEX64.test(signingKey??"")||secret===signingKey)return null;
 return {url,key,secret,signingKey};
}
export function createStagingWorkerDb(config){
 if(!config||config.url!==STAGING_URL||!config.key)throw Error("staging_unavailable");
 return createClient(config.url,config.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)})}});
}
export function authorizeStagingWorker(request,secret){
 const supplied=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}
export function validReservationBinding(binding){
 return Boolean(binding&&typeof binding==="object"&&!Array.isArray(binding)&&
  Object.keys(binding).sort().join(",")==="jobId,leaseToken,requestId,revision"&&
  [binding.jobId,binding.requestId,binding.leaseToken].every(v=>typeof v==="string"&&UUID.test(v))&&
  Number.isSafeInteger(binding.revision)&&binding.revision>=0);
}
export async function readBoundJson(request,{maxBytes=2048,keys=[]}={}){
 if(request.method!=="POST"||request.headers.get("content-type")?.split(";")[0]!=="application/json")return null;
 try{
  const reader=request.body?.getReader();if(!reader)return null;
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return null;}chunks.push(value);}}
  finally{reader.releaseLock();}
  const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).sort().join(",")!==[...keys].sort().join(","))return null;
  return body;
 }catch{return null;}
}

// Read-only eligibility recheck. No logs include dossier fields, lease tokens,
// payment details or grant tokens. Any DB uncertainty fails closed.
export async function readCurrentStagingReservation(db,binding){
 if(!validReservationBinding(binding))return null;
 const gate=await db.rpc("if_auto_dossier_reservation_current",{
  p_job_id:binding.jobId,p_request_id:binding.requestId,p_lease_token:binding.leaseToken,p_revision:binding.revision
 });
 if(gate.error)throw Error("reservation_check_unavailable");
 if(gate.data!==true)return null;
 const requestResult=await db.from("insurance_requests")
  .select("id,status,assigned_agent_id,source,insurance_company_id,passport_number,kimlik_number,has_kimlik,kimlik_expiration_date,insurance_start_date,insurance_duration_years,calculated_price,client_snapshot,updated_at")
  .eq("id",binding.requestId).maybeSingle();
 if(requestResult.error)throw Error("dossier_unavailable");
 const dossier=requestResult.data;
 if(!dossier||dossier.id!==binding.requestId||dossier.status!=="payment_confirmed"||
  dossier.assigned_agent_id!==null||dossier.insurance_company_id!==null||!["direct","partner"].includes(dossier.source))return null;
 return {dossier};
}

export async function readStagingReservedDossier(db,binding){
 const before=await readCurrentStagingReservation(db,binding);
 if(!before)return null;
 const snapshot=before.dossier.client_snapshot;
 if(!snapshot||![snapshot.province_id,snapshot.district_id,snapshot.neighborhood_id].every(v=>Number.isSafeInteger(v)&&v>0))throw Error("immutable_snapshot_unavailable");
 const lookup=async(table,fields,id)=>{
  const result=await db.from(table).select(fields).eq("id",id).limit(2);
  if(result.error||!Array.isArray(result.data)||result.data.length!==1)throw Error("geography_unavailable");
  return result.data[0];
 };
 const [province,district,neighborhood]=await Promise.all([
  lookup("provinces","id,name",snapshot.province_id),
  lookup("districts","id,name,province_id",snapshot.district_id),
  lookup("neighborhoods","id,name,district_id",snapshot.neighborhood_id)
 ]);
 const payload=mapDossierForLocalPreview(before.dossier,{province,district,neighborhood});
 const after=await readCurrentStagingReservation(db,binding);
 if(!after||after.dossier.updated_at!==before.dossier.updated_at)return null;
 return payload;
}
