import "server-only";
import {cookies} from "next/headers";
import {cloud,principal,profilesFor,toUser,type User} from "@/lib/auth/getVerifiedUser";
import {Query} from "./queries";
import {views,scope,decode,type Row} from "./records";
export type {User};
export type PortalClient=ReturnType<typeof createServiceClient>;
async function api(path:string){
  const token=(await cookies()).get("__Host-if_session")?.value;
  if(!token||!/^([0-9a-f]{64})$/.test(token))throw Error("login");
  const response=await cloud().API.fetch(new Request("https://if-sigorta-api-preview.djamenivan12.workers.dev"+path,
    {headers:{cookie:"__Host-if_session="+token}}));
  if(!response.ok)throw Error("unavailable");
  return await response.json() as Row;
}

type IfAutoOverview = {
  observedAt: string; enabled: boolean; workerReady: boolean; revision: number;
  confirmed: number; queuedJobCount: number; direct: number; partner: number;
  reserved: number; handovers: number; automatic: boolean;
  skyline: {outcome:"verified_closed"|"unconfirmed_closed";checkedAt:string}|null;
  holds: {id:string;code:string;source:"direct"|"partner";since:string}[]; more:boolean;
  manual: Record<"assigned"|"policy"|"payment"|"refund"|"inactivePartner"|"outsideWindow",number>;
};

export async function getIfAutoOverview(): Promise<IfAutoOverview | null> {
  if ((await principal())?.role !== "admin") return null;
  try {
    const data = await api("/api/admin/if-auto/status");
    if (data.canClaim !== false || data.canUpload !== false || data.canPurchase !== false ||
        !Number.isFinite(Date.parse(data.observedAt)) || !data.manual || !Number.isSafeInteger(data.reserved) ||
        !Number.isSafeInteger(data.handovers) || typeof data.automatic!=="boolean") return null;
    const list=data.reserved ? await api("/api/admin/if-auto/reservations") : {reservations:[],more:false};
    if (!Array.isArray(list.reservations)) return null;
    return {...data,holds:list.reservations,more:!!list.more} as IfAutoOverview;
  } catch { return null; }
}

async function listing(args:Row,partner:boolean){
  const actor=await principal();
  if(!actor||args.p_actor!==actor.user.id||partner!==(actor.role==="partner")||
    (partner&&actor.partnerId!==args.p_partner))throw Error("Forbidden");
  const f=args.p_filters??{},bound=scope("insurance_requests",actor);
  const conditions=[bound.sql],params:unknown[]=[...bound.params];
  const add=(condition:string,...value:unknown[])=>{conditions.push(condition);params.push(...value);};
  const groups:Record<string,string[]>={waiting:["waiting_payment","payment_rejected"],review:["payment_review"],
    processing:["payment_confirmed","policy_preparation"],available:["policy_available"]};
  if(partner&&args.p_status)add("v.status IN (SELECT value FROM json_each(?))",JSON.stringify(groups[args.p_status]??[args.p_status]));
  if(f.status)add("v.status=?",f.status);
  if(["direct","partner"].includes(f.source))add("v.source=?",f.source);
  if(["1","2"].includes(f.duration))add("v.insurance_duration_years=?",Number(f.duration));
  if(f.agent==="me")add("v.assigned_agent_id=?",actor.user.id);
  else if(f.agent==="unassigned")add("v.assigned_agent_id IS NULL");
  else if(f.agent&&actor.role==="admin")add("v.assigned_agent_id=?",f.agent);
  if(f.dateFrom)add("date(v.created_at,'+3 hours')>=?",f.dateFrom);
  if(f.dateTo)add("date(v.created_at,'+3 hours')<=?",f.dateTo);
  const nationality="trim(coalesce(json_extract(v.client_snapshot,'$.nationality'),json_extract(v.client,'$.nationality')))";
  if(f.nationality)add(nationality+"=? COLLATE NOCASE",f.nationality.trim());
  const term=String(args.p_q??f.search??"").trim();
  if(args.p_search_mode&&!term)add("0");
  if(term){
    const parts=["v.request_code","coalesce(json_extract(v.client_snapshot,'$.first_name'),json_extract(v.client,'$.first_name'))",
      "coalesce(json_extract(v.client_snapshot,'$.last_name'),json_extract(v.client,'$.last_name'))"];
    if(!partner)parts.push(parts[2],parts[1],"v.passport_number","v.kimlik_number","json_extract(v.client,'$.whatsapp_number')","json_extract(v.partner,'$.company_name')","json_extract(v.partner,'$.code')");
    add("instr(lower("+parts.map(p=>"coalesce("+p+",'')").join("||' '||") +"), lower(?))>0",term);
  }
  const db=cloud().DB;
  const from=" FROM ("+views.insurance_requests+") v WHERE "+conditions.map(c=>"("+c+")").join(" AND ");
  const total=(await db.prepare("SELECT count(*) n"+from).bind(...params).all<{n:number}>()).results[0].n;
  const pages=Math.max(1,Math.ceil(total/20)),page=Math.min(Math.max(1,Number(args.p_page)||1),pages);
  const offset=(page-1)*20;
  const fields="id,request_code,status,insurance_duration_years,calculated_price,created_at,client,client_snapshot"+
    (partner?"":",source,partner_id,assigned_agent_id,passport_number,kimlik_number,partner");
  const result=await db.prepare("SELECT "+fields+from+" ORDER BY v.created_at DESC,v.id LIMIT 20 OFFSET ?").bind(...params,offset).all<Row>();
  const rows=result.results.map(item=>{
    const row=decode(item);
    const client={...row.client,...(row.client_snapshot??{})};
    delete row.client_snapshot;
    row.client={first_name:client.first_name,last_name:client.last_name,...(!partner?{nationality:client.nationality,
      whatsapp_country_code:client.whatsapp_country_code,whatsapp_number:client.whatsapp_number}:{})};
    return row;
  });
  const nationalities=partner?[]:(await db.prepare("SELECT DISTINCT "+nationality+" n FROM ("+views.insurance_requests+") v WHERE ("+bound.sql+") AND "+nationality+"<>'' ORDER BY n").bind(...bound.params).all<{n:string}>()).results.map(r=>r.n);
  return {rows,total,page,pages,first:total?offset+1:0,last:offset+rows.length,nationalities};
}

// Each original RPC has a different nested result, validated by its page loader.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rpc(name:string,args:Row={}):Promise<{data:any;error:Error|null}>{
  try{
    if(name==="admin_requests_page"||name==="partner_requests_page")
      return {data:await listing(args,name==="partner_requests_page"),error:null};
    if(name==="all_partner_price_snapshot"&&(await principal())?.role==="admin"){
      const {revision}=await api("/api/admin/pricing/partner-grids");
      const rows=await cloud().DB.prepare("SELECT p.id pid,p.company_name,p.is_active active,t.* FROM partners p LEFT JOIN partner_price_ranges t ON t.partner_id=p.id ORDER BY p.id,t.minimum_age").bind().all<Row>();
      const map=new Map<string,Row>();
      for(const r of rows.results){
        if(!map.has(r.pid))map.set(r.pid,{id:r.pid,name:r.company_name,isActive:!!r.active,ranges:[]});
        if(r.id!=null)map.get(r.pid)!.ranges.push({id:r.id,minimumAge:r.minimum_age,maximumAge:r.maximum_age,
          oneYearPrice:r.one_year_price_minor/100,twoYearPrice:r.two_year_price_minor/100,isActive:!!r.is_active});
      }
      return {data:{revision,partners:[...map.values()]},error:null};
    }
    throw Error("Unavailable");
  }catch{return {data:null,error:new Error("Chargement impossible.")};}
}
async function listUsers({page,perPage}:{page:number;perPage:number}) {
  const actor=await principal();
  if (!actor||actor.role==="partner")return {data:{users:[]},error:new Error("Forbidden")};
  const where=actor.role==="agent"?"WHERE i.role IN ('agent','admin') ":"";
  const list=await profilesFor(where+"ORDER BY i.id LIMIT ? OFFSET ?",perPage,(page-1)*perPage);
  return {data:{users:list.map(toUser)},error:null};
}
async function getUserById(id:string){
  const actor=await principal();
  if(!actor||actor.role!=="admin"&&id!==actor.user.id)return {data:{user:null},error:new Error("Forbidden")};
  const [p]=await profilesFor("WHERE i.id=?",id);
  return {data:{user:p?toUser(p):null},error:null};
}
export async function archive(id:string) {
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id)||(await principal())?.role!=="admin")throw Error("Forbidden");
  return api("/api/admin/archives/"+id);
}
export function createServiceClient(){
  return {from:(name:string)=>new Query(name),rpc,auth:{admin:{listUsers,getUserById}}};
}
