import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
interface Statement {bind(...v:unknown[]):Statement;first<T=unknown>():Promise<T|null>;all<T=unknown>():Promise<{results:T[]}>}
interface Database extends AuthDatabase {prepare(sql:string):Statement;batch(s:Statement[]):Promise<unknown[]>}
interface Env {APP_ENV:string;ENABLE_PREVIEW_STAFF?:string;ENABLE_PREVIEW_AUTH?:string;AUTH_ORIGIN?:string;DB?:Database}
type Reply={status:number;body:Record<string,unknown>};
const fail=(status:number,error:string):Reply=>({status,body:{success:false,error}});
export async function handleRenewals(request:Request,env:Env):Promise<Reply|null>{
  const path=new URL(request.url).pathname,match=path.match(/^\/api\/admin\/renewals\/([a-zA-Z0-9_-]{1,128})\/(contact|interest)$/);
  if(path!=="/api/admin/renewals"&&!match)return null;
  if(!canServe(env)||env.ENABLE_PREVIEW_AUTH!=="true"||env.ENABLE_PREVIEW_STAFF!=="true")return fail(404,"not_found");
  if(match?request.method!=="POST":request.method!=="GET")return fail(405,"method_not_allowed");
  if(match&&(!env.AUTH_ORIGIN||request.headers.get("origin")!==env.AUTH_ORIGIN))return fail(403,"origin_not_allowed");
  const db=env.DB;if(!db)return fail(503,"service_unavailable");
  try{
    const user=await verifyStaff(request,db,true);if(!user)return fail(401,"unauthenticated");
    if(!["admin","agent"].includes(user.role))return fail(403,"forbidden");
    const scope=user.role==="agent"?" AND (r.assigned_agent_id IS NULL OR r.assigned_agent_id=?)":"";
    const args=user.role==="agent"?[user.id]:[];
    if(!match){
      const raw=new URL(request.url).searchParams.get("offset")??"0";
      if(!/^\d{1,6}$/.test(raw))return fail(400,"invalid_pagination");
      const rows=await db.prepare("SELECT n.id,n.status,n.contacted_at,r.id AS request_id,r.request_code,r.policy_end_date,r.assigned_agent_id,"+
        "c.first_name,c.last_name FROM insurance_renewals n JOIN insurance_requests r ON r.id=n.request_id JOIN clients c ON c.id=n.client_id "+
        "WHERE 1=1"+scope+" ORDER BY r.policy_end_date,n.id LIMIT 100 OFFSET ?").bind(...args,Number(raw)).all();
      return {status:200,body:{success:true,rows:rows.results}};
    }
    const row=await db.prepare("SELECT n.status,n.request_id FROM insurance_renewals n JOIN insurance_requests r ON r.id=n.request_id WHERE n.id=?"+scope)
      .bind(match[1],...args).first<{status:string;request_id:string}>();
    if(!row)return fail(404,"not_found");
    const target=match[2]==="interest"?"interested":"contacted";
    if(row.status==="interested"||row.status===target)return {status:200,body:{success:true,status:row.status}};
    // Recheck assignment at write time, including concurrent reassignment.
    const updated=await db.prepare("UPDATE insurance_renewals SET status=?,contacted_at=CASE WHEN ?='contacted' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE contacted_at END,"+
      "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status=? AND EXISTS (SELECT 1 FROM insurance_requests r WHERE r.id=insurance_renewals.request_id"+scope+") RETURNING id")
      .bind(target,target,match[1],row.status,...args).first();
    return updated?{status:200,body:{success:true,status:target}}:fail(409,"renewal_conflict");
  }catch{return fail(503,"service_unavailable");}
}
