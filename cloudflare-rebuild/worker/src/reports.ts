import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { reportPdf, workbook } from "./report-formats.ts";
interface Statement {bind(...v:unknown[]):Statement;first<T=unknown>():Promise<T|null>;all<T=unknown>():Promise<{results:T[]}>}
interface Database extends AuthDatabase {prepare(sql:string):Statement}
interface Env {APP_ENV:string;ENABLE_PREVIEW_STAFF?:string;ENABLE_PREVIEW_AUTH?:string;DB?:Database}
const fail=(status:number,error:string)=>Response.json({error},{status,headers:{"cache-control":"private, no-store"}});
function validDay(s:string):boolean{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const d=new Date(s+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
function file(bytes:Uint8Array,type:string,name:string):Response{
  return new Response(bytes as Uint8Array<ArrayBuffer>,{headers:{"content-type":type,"content-disposition":'attachment; filename="'+name+'"',
    "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
}
export async function handleReports(request:Request,env:Env):Promise<Response|null>{
  const url=new URL(request.url),monthly=url.pathname==="/api/admin/reports/monthly",exporting=url.pathname==="/api/admin/exports/dossiers";
  if(!monthly&&!exporting)return null;
  if(!canServe(env)||env.ENABLE_PREVIEW_AUTH!=="true"||env.ENABLE_PREVIEW_STAFF!=="true")return fail(404,"not_found");
  if(request.method!=="GET")return fail(405,"method_not_allowed");
  const db=env.DB;if(!db)return fail(503,"service_unavailable");
  try{
    const user=await verifyStaff(request,db,true);
    if(!user)return fail(401,"unauthenticated");
    if(!["admin","agent"].includes(user.role))return fail(403,"forbidden");
    if(monthly){
      const now=new Date(Date.now()+10800000).toISOString().slice(0,7);
      const year=Number(url.searchParams.get("year")??now.slice(0,4)),month=Number(url.searchParams.get("month")??now.slice(5));
      if(!Number.isInteger(year)||year<2020||year>2100||!Number.isInteger(month)||month<1||month>12)return fail(400,"invalid_period");
      const start=new Date(Date.UTC(year,month-1,1)-10800000).toISOString(),end=new Date(Date.UTC(year,month,1)-10800000).toISOString();
      const scope=user.role==="agent"?" AND r.assigned_agent_id=?":"",values=user.role==="agent"?[user.id]:[];
      const counts=await db.prepare("SELECT count(*) AS total,coalesce(sum(r.insurance_duration_years=1),0) AS one_year,"+
        "coalesce(sum(r.insurance_duration_years=2),0) AS two_year,coalesce(sum(r.status='policy_available'),0) AS policies,"+
        "coalesce(sum(r.status='payment_rejected'),0) AS rejected,coalesce(sum(r.status='cancelled'),0) AS cancelled "+
        "FROM insurance_requests r WHERE r.created_at>=? AND r.created_at<?"+scope).bind(start,end,...values).first<Record<string,number>>();
      const payments=await db.prepare("SELECT count(*) AS total,coalesce(sum(p.expected_amount_minor),0) AS amount FROM payments p "+
        "JOIN insurance_requests r ON r.id=p.request_id WHERE p.status='confirmed' AND p.verified_at>=? AND p.verified_at<?"+scope)
        .bind(start,end,...values).first<{total:number;amount:number}>();
      if(!counts||!payments||!Number.isSafeInteger(payments.amount))return fail(503,"invalid_totals");
      const period=year+"-"+String(month).padStart(2,"0");
      if(url.searchParams.get("format")==="json")return Response.json({period,counts,payments},{headers:{"cache-control":"private, no-store"}});
      return file(reportPdf(["IF Sigorta","Rapport mensuel "+period,user.role==="admin"?"Ensemble des dossiers":"Dossiers attribues",
        "Dossiers : "+counts.total,"Un an : "+counts.one_year,"Deux ans : "+counts.two_year,"Polices disponibles : "+counts.policies,
        "Paiements refuses : "+counts.rejected,"Annules : "+counts.cancelled,"Paiements confirmes : "+payments.total,
        "Montant confirme : "+(payments.amount/100).toFixed(2)+" TRY"]),"application/pdf","rapport-"+period+".pdf");
    }
    const p=url.searchParams,where=["1=1"],args:unknown[]=[];
    if(user.role==="agent"){where.push("(r.assigned_agent_id IS NULL OR r.assigned_agent_id=?)");args.push(user.id);}
    const q=(p.get("q")??"").trim(),status=p.get("status"),source=p.get("source"),nationality=p.get("nationality"),duration=p.get("duration"),agent=p.get("agent");
    if(q.length>100||nationality&&nationality.length>120||agent&&agent.length>128)return fail(400,"invalid_filter");
    if(q){const term="%"+q.replace(/[\\%_]/g,"\\$&")+"%";where.push("(r.request_code LIKE ? ESCAPE '\\' OR c.first_name LIKE ? ESCAPE '\\' OR c.last_name LIKE ? ESCAPE '\\')");args.push(term,term,term);}
    if(status){if(!["draft","waiting_payment","payment_review","payment_confirmed","payment_rejected","policy_preparation","policy_available","cancelled"].includes(status))return fail(400,"invalid_filter");where.push("r.status=?");args.push(status);}
    if(source){if(!["direct","partner"].includes(source))return fail(400,"invalid_filter");where.push("r.source=?");args.push(source);}
    if(nationality){where.push("c.nationality=?");args.push(nationality);}
    if(duration){if(!["1","2"].includes(duration))return fail(400,"invalid_filter");where.push("r.insurance_duration_years=?");args.push(Number(duration));}
    if(agent==="me"){where.push("r.assigned_agent_id=?");args.push(user.id);}
    else if(agent==="unassigned")where.push("r.assigned_agent_id IS NULL");
    else if(agent&&user.role==="admin"){where.push("r.assigned_agent_id=?");args.push(agent);}
    for(const [key,op] of [["dateFrom",">="],["dateTo","<="]]){
      const date=p.get(key);if(date){if(!validDay(date))return fail(400,"invalid_filter");where.push("date(r.created_at,'+3 hours')"+op+"?");args.push(date);}
    }
    const result=await db.prepare("SELECT r.request_code,r.source,t.company_name,t.code,c.last_name,c.first_name,c.nationality,"+
      "c.whatsapp_country_code,c.whatsapp_number,r.passport_number,r.kimlik_number,r.calculated_age,r.insurance_duration_years,"+
      "r.calculated_price_minor,r.status,r.insurance_start_date,r.created_at FROM insurance_requests r JOIN clients c ON c.id=r.client_id "+
      "LEFT JOIN partners t ON t.id=r.partner_id WHERE "+where.join(" AND ")+" ORDER BY r.created_at DESC,r.id DESC LIMIT 5001").bind(...args).all<Record<string,unknown>>();
    if(result.results.length>5000)return fail(413,"narrow_export_filters");
    const rows:unknown[][]=[["Matricule","Source","Partenaire","Code partenaire","Nom","Prénom","Nationalité","WhatsApp","Passeport","Kimlik","Âge","Durée","Prix (TL)","Statut","Début assurance","Date de création"]];
    for(const r of result.results)rows.push([r.request_code,r.source==="partner"?"Partenaire":"Client direct",r.company_name,r.code,r.last_name,r.first_name,r.nationality,
      String(r.whatsapp_country_code??"")+String(r.whatsapp_number??""),r.passport_number,r.kimlik_number,r.calculated_age,r.insurance_duration_years,
      Number(r.calculated_price_minor)/100,r.status,r.insurance_start_date,r.created_at]);
    return file(workbook(rows),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","dossiers.xlsx");
  }catch{return fail(503,"service_unavailable");}
}
