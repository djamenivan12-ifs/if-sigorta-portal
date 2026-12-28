import { canServe } from "./environment.ts";
import { timingSafeEqual } from "node:crypto";
import { derivePassword, verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";
interface Statement {bind(...v:unknown[]):Statement;first<T=unknown>():Promise<T|null>;all<T=unknown>():Promise<{results:T[]}>}
interface Database extends AuthDatabase {prepare(sql:string):Statement;batch(s:Statement[]):Promise<unknown[]>}
interface Env {APP_ENV:string;ENABLE_PREVIEW_ACCOUNTING?:string;ENABLE_PREVIEW_AUTH?:string;AUTH_ORIGIN?:string;DB?:Database}
type Reply={status:number;body:Record<string,unknown>};
const fail=(status:number,error:string):Reply=>({status,body:{success:false,error}});
const clean=(v:unknown,max:number)=>typeof v==="string"&&v.trim().length<=max?v.trim():"";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function handleStaffAdmin(request:Request,env:Env):Promise<Reply|null> {
  if (new URL(request.url).pathname!=="/api/admin/staff") return null;
  if (!canServe(env)||env.ENABLE_PREVIEW_ACCOUNTING!=="true"||env.ENABLE_PREVIEW_AUTH!=="true") return fail(404,"not_found");
  if (!["GET","POST","PATCH"].includes(request.method)) return fail(405,"method_not_allowed");
  if (request.method!=="GET"&&(!env.AUTH_ORIGIN||request.headers.get("origin")!==env.AUTH_ORIGIN)) return fail(403,"origin_not_allowed");
  const db=env.DB;if(!db)return fail(503,"service_unavailable");
  try {
    const user=await verifyStaff(request,db,true);
    if(!user)return fail(401,"unauthenticated");
    if(user.role!=="admin")return fail(403,"forbidden");
    if(request.method==="GET") {
      const rows=await db.prepare("SELECT i.id,i.role,i.is_active,c.email,p.display_name,t.id AS partner_id FROM auth_identities i " +
        "LEFT JOIN auth_credentials c ON c.user_id=i.id LEFT JOIN staff_profiles p ON p.user_id=i.id " +
        "LEFT JOIN partners t ON t.auth_user_id=i.id ORDER BY c.email,i.id LIMIT 500").all();
      return {status:200,body:{success:true,rows:rows.results}};
    }
    if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return fail(400,"invalid_body");
    const bytes=await readBytes(request,8000);if(!bytes)return fail(400,"invalid_body");
    let b:Record<string,unknown>;
    try{b=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return fail(400,"invalid_body");}
    if(!b||!uuid(b.operationId))return fail(400,"invalid_body");
    const op=b.operationId;
    if(request.method==="PATCH") {
      if(!uuid(b.id)||typeof b.active!=="boolean"||b.id===user.id||typeof b.expectedActive!=="boolean")return fail(400,"invalid_body");
      const payload=JSON.stringify({id:b.id,active:b.active,expectedActive:b.expectedActive}),action="staff:active";
      const previous=await db.prepare("SELECT actor,action,payload_json FROM accounting_operations WHERE id=?").bind(op)
        .first<{actor:string;action:string;payload_json:string}>();
      if(previous)return previous.actor===user.id&&previous.action===action&&previous.payload_json===payload
        ?{status:200,body:{success:true,id:b.id}}:fail(409,"operation_conflict");
      const ledger=db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) SELECT ?,?,?,?,? " +
        "FROM auth_identities WHERE id=? AND is_active=?").bind(op,user.id,action,payload,JSON.stringify({success:true,id:b.id}),b.id,b.expectedActive?1:0);
      try{await db.batch([ledger,db.prepare("INSERT INTO accounting_operation_idempotency VALUES (?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(op,op),
        db.prepare("UPDATE auth_identities SET is_active=? WHERE id=?").bind(b.active?1:0,b.id)]);}
      catch{return fail(409,"staff_conflict");}
      return {status:200,body:{success:true,id:b.id}};
    }
    const email=clean(b.email,254).toLowerCase(),name=clean(b.name,120),role=b.role,password=b.password;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!name||!["admin","agent","partner"].includes(String(role))||
        typeof password!=="string"||new TextEncoder().encode(password).length<12||new TextEncoder().encode(password).length>128)return fail(400,"invalid_fields");
    const company=role==="partner"?clean(b.companyName,120):"",country=role==="partner"?clean(b.countryCode,5).replace(/^\+/,""):"",
      phone=role==="partner"?clean(b.phone,24).replace(/\D/g,""):"";
    if(role==="partner"&&(!company||!/^\d{1,5}$/.test(country)||!/^\d{4,20}$/.test(phone)))return fail(400,"invalid_fields");
    const payload=JSON.stringify({email,name,role,company,country,phone}),action="staff:create";
    const previous=await db.prepare("SELECT actor,action,payload_json FROM accounting_operations WHERE id=?").bind(op)
      .first<{actor:string;action:string;payload_json:string}>();
    if(previous) {
      if(previous.actor!==user.id||previous.action!==action||previous.payload_json!==payload)return fail(409,"operation_conflict");
      const credential=await db.prepare("SELECT salt_hex,hash_hex FROM auth_credentials WHERE user_id=?").bind(op)
        .first<{salt_hex:string;hash_hex:string}>();
      if(!credential)return fail(409,"operation_conflict");
      const candidate=await derivePassword(password,credential.salt_hex);
      return timingSafeEqual(Buffer.from(candidate,"hex"),Buffer.from(credential.hash_hex,"hex"))
        ?{status:200,body:{success:true,id:op}}:fail(409,"operation_conflict");
    }
    const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
    const hash=await derivePassword(password,salt);
    const statements=[
      db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) VALUES (?,?,?,?,?)")
        .bind(op,user.id,action,payload,JSON.stringify({success:true,id:op})),
      db.prepare("INSERT INTO auth_identities(id,role,is_active) VALUES (?,?,1)").bind(op,role),
      db.prepare("INSERT INTO auth_credentials(user_id,email,scheme,salt_hex,hash_hex) VALUES (?,?,'scrypt-v1',?,?)").bind(op,email,salt,hash),
      db.prepare("INSERT INTO staff_profiles(user_id,display_name) VALUES (?,?)").bind(op,name),
    ];
    if(role==="partner")statements.push(db.prepare("INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) " +
      "VALUES (?,?,?,?,?,?,?,?)").bind(op,"PART-"+op.replace(/-/g,"").slice(0,8).toUpperCase(),company,name,email,country,phone,op));
    try{await db.batch(statements);}catch{return fail(409,"staff_conflict");}
    return {status:200,body:{success:true,id:op}};
  } catch{return fail(503,"service_unavailable");}
}
