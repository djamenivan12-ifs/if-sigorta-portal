import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";
interface Statement { bind(...v: unknown[]): Statement; first<T = unknown>(): Promise<T | null> }
interface Database extends AuthDatabase { prepare(sql: string): Statement; batch(s: Statement[]): Promise<unknown[]> }
interface Env { APP_ENV: string; ENABLE_PREVIEW_ACCOUNTING?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string; DB?: Database }
type Reply = {status:number;body:Record<string,unknown>};
const fail=(status:number,error:string):Reply=>({status,body:{success:false,error}});
function validIban(s:string):boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  let remainder=0;
  for (const c of s.slice(4)+s.slice(0,4)) {
    const digits=c>="A"?String(c.charCodeAt(0)-55):c;
    for (const d of digits) remainder=(remainder*10+Number(d))%97;
  }
  return remainder===1;
}
export async function handleSettings(request:Request,env:Env):Promise<Reply|null> {
  const path=new URL(request.url).pathname;
  const publicKind=path==="/api/bank-settings"?"bank":path==="/api/contact-settings"?"contact":null;
  const match=path.match(/^\/api\/admin\/settings\/(bank|contact)$/);
  if (!publicKind&&!match) return null;
  if (!canServe(env)||env.ENABLE_PREVIEW_ACCOUNTING!=="true") return fail(404,"not_found");
  const kind=publicKind??match![1], db=env.DB;
  if (!db) return fail(503,"service_unavailable");
  if (publicKind&&request.method!=="GET" || match&&!["GET","PUT"].includes(request.method)) return fail(405,"method_not_allowed");
  if (match&&(env.ENABLE_PREVIEW_AUTH!=="true" || request.method==="PUT"&&
      (!env.AUTH_ORIGIN||request.headers.get("origin")!==env.AUTH_ORIGIN))) return fail(403,"forbidden");
  try {
    let actor:string|null=null;
    if (match) {
      const user=await verifyStaff(request,db,true);
      if (!user) return fail(401,"unauthenticated");
      if (user.role!=="admin") return fail(403,"forbidden");
      actor=user.id;
    }
    const current=await db.prepare("SELECT value_json,version FROM service_settings WHERE kind=?").bind(kind)
      .first<{value_json:string;version:number}>();
    if (request.method==="GET") {
      if (!current) return match?{status:200,body:{success:true,version:0,values:null}}:fail(404,"not_configured");
      const values=JSON.parse(current.value_json);
      if (match) return {status:200,body:{success:true,version:current.version,values}};
      return {status:200,body:kind==="bank"?{success:true,...values}:
        {success:true,whatsappNumber:values.whatsappCountryCode+values.whatsappNumber}};
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json") return fail(400,"invalid_body");
    const bytes=await readBytes(request,12000);
    if (!bytes) return fail(400,"invalid_body");
    let b:Record<string,unknown>;
    try {b=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));} catch {return fail(400,"invalid_body");}
    if (!b||typeof b.operationId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.operationId)||
        !Number.isSafeInteger(b.version)||Number(b.version)<0) return fail(400,"invalid_body");
    const clean=(v:unknown)=>typeof v==="string"?v.trim():"";
    let values:Record<string,string>;
    if (kind==="bank") {
      const beneficiary=clean(b.beneficiary),bankName=clean(b.bankName),iban=clean(b.iban).replace(/\s/g,"").toUpperCase();
      if (!beneficiary||beneficiary.length>160||!bankName||bankName.length>160||!validIban(iban)) return fail(400,"invalid_fields");
      values={beneficiary,bankName,iban};
    } else {
      const whatsappCountryCode=clean(b.whatsappCountryCode).replace(/^\+/,""),whatsappNumber=clean(b.whatsappNumber).replace(/\D/g,"");
      if (!/^\d{1,5}$/.test(whatsappCountryCode)||!/^\d{4,20}$/.test(whatsappNumber)) return fail(400,"invalid_fields");
      values={whatsappCountryCode,whatsappNumber};
    }
    const payload=JSON.stringify({kind,version:b.version,values}), op=b.operationId, action="settings:"+kind;
    const prior=await db.prepare("SELECT actor,action,payload_json,result_json FROM accounting_operations WHERE id=?")
      .bind(op).first<{actor:string;action:string;payload_json:string;result_json:string}>();
    if (prior) return prior.actor===actor&&prior.action===action&&prior.payload_json===payload
      ?{status:200,body:JSON.parse(prior.result_json)}:fail(409,"operation_conflict");
    const version=Number(b.version), result={success:true,version:version+1};
    // The guarded ledger insert plus its foreign key reject stale writes atomically.
    const ledger=db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) " +
      "SELECT ?,?,?,?,? WHERE coalesce((SELECT version FROM service_settings WHERE kind=?),0)=?")
      .bind(op,actor,action,payload,JSON.stringify(result),kind,version);
    const save=db.prepare("INSERT INTO service_settings(kind,value_json,version,updated_by) VALUES (?,?,?,?) " +
      "ON CONFLICT(kind) DO UPDATE SET value_json=excluded.value_json,version=excluded.version,updated_by=excluded.updated_by," +
      "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(kind,JSON.stringify(values),version+1,actor);
    try {await db.batch([ledger,db.prepare("INSERT INTO accounting_operation_idempotency(operation_key,accounting_operation_id) VALUES (?,?)").bind(op,op),save]);}
    catch {return fail(409,"settings_conflict");}
    return {status:200,body:result};
  } catch {return fail(503,"service_unavailable");}
}
