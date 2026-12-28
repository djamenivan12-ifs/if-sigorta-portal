import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";
interface Statement {bind(...v:unknown[]):Statement;first<T=unknown>():Promise<T|null>;all<T=unknown>():Promise<{results:T[]}>}
interface Database extends AuthDatabase {prepare(sql:string):Statement;batch(s:Statement[]):Promise<unknown[]>}
interface Env {APP_ENV:string;ENABLE_PREVIEW_STAFF?:string;ENABLE_PREVIEW_AUTH?:string;AUTH_ORIGIN?:string;DB?:Database}
type Reply={status:number;body:Record<string,unknown>};
const fail=(status:number,error:string):Reply=>({status,body:{success:false,error}});
export async function handleNotes(request:Request,env:Env):Promise<Reply|null>{
  const match=new URL(request.url).pathname.match(/^\/api\/admin\/(requests|clients)\/([a-zA-Z0-9_-]{1,128})\/notes(?:\/([a-zA-Z0-9_-]{1,128}))?$/);
  if(!match)return null;
  if(!canServe(env)||env.ENABLE_PREVIEW_AUTH!=="true"||env.ENABLE_PREVIEW_STAFF!=="true")return fail(404,"not_found");
  if(!["GET","POST","PATCH","DELETE"].includes(request.method))return fail(405,"method_not_allowed");
  if(request.method!=="GET"&&(!env.AUTH_ORIGIN||request.headers.get("origin")!==env.AUTH_ORIGIN))return fail(403,"origin_not_allowed");
  const db=env.DB;if(!db)return fail(503,"service_unavailable");
  try{
    const user=await verifyStaff(request,db,true);
    if(!user)return fail(401,"unauthenticated");
    if(!["admin","agent"].includes(user.role))return fail(403,"forbidden");
    const [,target,id,noteId]=match, column=target==="requests"?"request_id":"client_id";
    const scope=user.role==="admin"?"":" AND assigned_agent_id=?";
    const access=await db.prepare("SELECT id FROM insurance_requests WHERE "+(target==="requests"?"id":"client_id")+"=?"+scope+" LIMIT 1")
      .bind(id,...(user.role==="admin"?[]:[user.id])).first();
    if(!access)return fail(404,"not_found");
    if(request.method==="GET"){
      if(noteId)return fail(405,"method_not_allowed");
      const rows=await db.prepare("SELECT id,author_id,content,version,created_at,updated_at FROM internal_notes WHERE "+column+"=? AND deleted=0 ORDER BY created_at DESC,id DESC LIMIT 200").bind(id).all();
      return {status:200,body:{success:true,notes:rows.results}};
    }
    if((request.method==="POST")===!!noteId)return fail(405,"method_not_allowed");
    if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return fail(400,"invalid_body");
    const bytes=await readBytes(request,14000);if(!bytes)return fail(400,"invalid_body");
    let b:Record<string,unknown>;try{b=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return fail(400,"invalid_body");}
    const content=typeof b?.content==="string"?b.content.trim():"";
    if(request.method!=="DELETE"&&(!content||content.length>(target==="requests"?2000:3000)))return fail(400,"invalid_content");
    if(request.method==="POST"){
      if(typeof b.id!=="string"||!/^[0-9a-f-]{36}$/i.test(b.id))return fail(400,"invalid_id");
      const previous=await db.prepare("SELECT author_id,request_id,client_id,content FROM internal_notes WHERE id=?").bind(b.id)
        .first<{author_id:string;request_id:string|null;client_id:string|null;content:string}>();
      if(previous)return previous.author_id===user.id&&previous[ target==="requests"?"request_id":"client_id"]===id&&previous.content===content
        ?{status:200,body:{success:true,id:b.id}}:fail(409,"note_conflict");
      const insert=db.prepare("INSERT INTO internal_notes(id,"+column+",author_id,content) VALUES (?,?,?,?)").bind(b.id,id,user.id,content);
      try{await db.batch([insert,...(target==="requests"?[db.prepare("INSERT INTO request_activity(id,request_id,actor_id,action) VALUES (?,?,?,'note_added')").bind(crypto.randomUUID(),id,user.id)]:[])]);}
      catch{return fail(409,"note_conflict");}
      return {status:201,body:{success:true,id:b.id}};
    }
    if(!Number.isSafeInteger(b.version)||Number(b.version)<1)return fail(400,"invalid_version");
    const row=await db.prepare("SELECT author_id,version FROM internal_notes WHERE id=? AND "+column+"=? AND deleted=0").bind(noteId,id)
      .first<{author_id:string;version:number}>();
    if(!row)return fail(404,"not_found");
    if(user.role!=="admin"&&row.author_id!==user.id)return fail(403,"forbidden");
    const updated=await db.prepare("UPDATE internal_notes SET content=CASE WHEN ?=1 THEN content ELSE ? END,deleted=?,version=version+1,"+
      "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND "+column+"=? AND version=? AND deleted=0 RETURNING id")
      .bind(request.method==="DELETE"?1:0,content,request.method==="DELETE"?1:0,noteId,id,b.version).first();
    return updated?{status:200,body:{success:true}}:fail(409,"note_conflict");
  }catch{return fail(503,"service_unavailable");}
}
