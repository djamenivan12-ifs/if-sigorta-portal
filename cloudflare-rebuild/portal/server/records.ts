// Server-only D1 projections. This module never accepts SQL from HTTP requests.
import type {Principal} from "@/lib/auth/getVerifiedUser";
const prices="one_year_price_minor/100.0 one_year_price,two_year_price_minor/100.0 two_year_price";
const areas="LEFT JOIN provinces a ON a.id=c.province_id LEFT JOIN districts b ON b.id=c.district_id LEFT JOIN neighborhoods d ON d.id=c.neighborhood_id";
const region="json_object('name',a.name) province,json_object('name',b.name) district,json_object('name',d.name) neighborhood";
const payment="json_object('id',p.id,'status',p.status,'expected_amount',p.expected_amount_minor/100.0,'submitted_at',p.submitted_at,'verified_at',p.verified_at,'rejection_reason',p.rejection_reason)";
const client="json_object('id',c.id,'first_name',c.first_name,'last_name',c.last_name,'father_name',c.father_name,'birth_date',c.birth_date,'gender',c.gender,'nationality',c.nationality,'whatsapp_country_code','+'||c.whatsapp_country_code,'whatsapp_number',c.whatsapp_number,'street',c.street,'building_number',c.building_number,'apartment_number',c.apartment_number,'province',json_object('name',a.name),'district',json_object('name',b.name),'neighborhood',json_object('name',d.name))";
const request="json_object('id',r.id,'request_code',r.request_code,'status',r.status,'assigned_agent_id',r.assigned_agent_id,'partner_id',r.partner_id,'source',r.source,'policy_end_date',r.policy_end_date,'client',"+client+")";
const linked="JOIN insurance_requests r ON r.id=t.request_id JOIN clients c ON c.id=r.client_id "+areas;
const amounts="r.calculated_price_minor/100.0 calculated_price,r.actual_insurance_cost_minor/100.0 actual_insurance_cost";
const cash="t.*,t.company_id insurance_company_id,t.amount_minor/100.0 amount,t.actor_id created_by";
export const views:Record<string,string>={
  insurance_requests:"SELECT r.*,"+amounts+","+client+" client,CASE WHEN p.id IS NOT NULL THEN "+payment+" END payment,"+
    "CASE WHEN k.id IS NOT NULL THEN json_object('id',k.id,'code',k.code,'company_name',k.company_name,'manager_name',k.manager_name,'whatsapp_country_code',k.whatsapp_country_code,'whatsapp_number',k.whatsapp_number) END partner "+
    "FROM insurance_requests r JOIN clients c ON c.id=r.client_id "+areas+" LEFT JOIN payments p ON p.request_id=r.id LEFT JOIN partners k ON k.id=r.partner_id",
  clients:"SELECT c.*,"+region+" FROM clients c "+areas,
  payments:"SELECT t.*,t.expected_amount_minor/100.0 expected_amount,"+request+" request FROM payments t "+linked,
  insurance_renewals:"SELECT t.*,"+request+" request FROM insurance_renewals t "+linked,
  insurance_policies:"SELECT t.*,"+request+" request FROM insurance_policies t "+linked,
  uploaded_documents:"SELECT *,storage_key storage_path FROM uploaded_documents",
  activity_logs:"SELECT id,request_id,actor_id,action,created_at,actor_id user_id,action description FROM request_activity UNION ALL SELECT id,request_id,user_id,action,created_at,user_id,description FROM imported_activity",
  request_notes:"SELECT *,author_id user_id FROM internal_notes WHERE request_id IS NOT NULL AND deleted=0",
  client_notes:"SELECT *,author_id user_id FROM internal_notes WHERE client_id IS NOT NULL AND deleted=0",
  insurance_price_ranges:"SELECT *,"+prices+" FROM insurance_price_ranges",
  partner_price_ranges:"SELECT *,"+prices+",NULL updated_at FROM partner_price_ranges",
  partner_request_drafts:"SELECT partner_id,payload,version,strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,'unixepoch') expires_at FROM partner_request_drafts",
  partners:"SELECT * FROM partners",
  insurance_nationality_rates:"SELECT *,one_year_cost_minor/100.0 one_year_cost,two_year_cost_minor/100.0 two_year_cost,"+prices+" FROM insurance_nationality_rates",
  insurer_request_events:"SELECT id,request_id,captured_at,event_type,snapshot FROM insurer_request_events",
  accounting_capture_metadata:"SELECT id,started_at FROM accounting_capture_metadata",
  insurance_companies:"SELECT * FROM insurance_companies",
  insurance_cost_rates:"SELECT *,real_cost_minor/100.0 real_cost FROM insurance_cost_rates",
  insurance_cost_rate_history:"SELECT *,real_cost_minor/100.0 real_cost FROM insurance_cost_rate_history",
  insurance_company_deposits:"SELECT "+cash+",entry_date deposit_date,reason note FROM insurer_cash_entries t WHERE kind='deposit'",
  insurance_company_withdrawals:"SELECT "+cash+",entry_date withdrawal_date,v.cancelled_at,v.actor_id cancelled_by FROM insurer_cash_entries t LEFT JOIN insurer_withdrawal_cancellations v ON v.entry_id=t.id WHERE t.kind='withdrawal'",
  client_refunds:"SELECT t.*,t.amount_minor/100.0 amount,t.actor_id created_by,t.method payment_method,v.voided_at,v.reason void_reason,v.actor_id voided_by,p.storage_key proof_path FROM client_refunds t LEFT JOIN client_refund_voids v ON v.refund_id=t.id LEFT JOIN refund_proof_objects p ON p.id=t.proof_object_id",
  bank_settings:"SELECT kind id,1 is_active,json_extract(value_json,'$.bankName') bank_name,json_extract(value_json,'$.beneficiary') beneficiary,json_extract(value_json,'$.iban') iban FROM service_settings WHERE kind='bank'",
  contact_settings:"SELECT kind id,1 is_active,json_extract(value_json,'$.whatsappCountryCode') whatsapp_country_code,json_extract(value_json,'$.whatsappNumber') whatsapp_number FROM service_settings WHERE kind='contact'",
  notification_outbox:"SELECT t.id,t.status,t.request_id,t.template,t.last_error,t.created_at,(SELECT status FROM notification_delivery_events e WHERE e.provider_id=t.provider_id ORDER BY event_time DESC LIMIT 1) delivery_status, t.last_error delivery_error FROM notification_outbox t UNION ALL SELECT id,status,request_id,template,NULL,created_at,delivery_status,NULL FROM imported_notifications",
  // Snapshots are non-destructive. Live payments already include archived requests.
  cancelled_request_archives:"SELECT id,request_code,storage_key storage_path,sha256,created_at archived_at,0 has_financial FROM archive_snapshots",
  cancelled_archive_queue:"SELECT id request_id FROM insurance_requests r WHERE r.status='cancelled' AND NOT EXISTS(SELECT 1 FROM archive_snapshots s WHERE s.request_id=r.id)",
};
export function scope(table:string, actor:Principal) {
  if(!Object.hasOwn(views,table))throw new Error("Unsupported data source");
  const {role,partnerId,user}=actor;
  const deny=()=>{throw new Error("Forbidden");};
  if(role==="admin")return {sql:"1",params:[]};
  if(role==="partner"){
    if(!partnerId)return deny();
    const condition:Record<string,string>={
      partners:"id=?", partner_price_ranges:"partner_id=?",partner_request_drafts:"partner_id=?",
      insurance_requests:"source='partner' AND partner_id=?",
      clients:"id IN(SELECT client_id FROM insurance_requests WHERE source='partner' AND partner_id=?)",
    };
    if(["payments","insurance_policies","uploaded_documents"].includes(table))
      return {sql:"request_id IN(SELECT id FROM insurance_requests WHERE source='partner' AND partner_id=?)",params:[partnerId]};
    if(!Object.hasOwn(condition,table))return deny();
    return {sql:condition[table],params:[partnerId]};
  }
  if(role!=="agent")return deny();
  const assigned="SELECT id FROM insurance_requests WHERE assigned_agent_id=?";
  if(["insurance_policies","payments","activity_logs","request_notes","uploaded_documents","notification_outbox","insurance_renewals"].includes(table))
    return {sql:"request_id IN("+assigned+")",params:[user.id]};
  if(table==="insurance_requests")return {sql:"(assigned_agent_id=? OR (assigned_agent_id IS NULL AND status IN ('payment_review','payment_confirmed','policy_preparation')))",params:[user.id]};
  if(table==="clients"||table==="client_notes")return {sql:(table==="clients"?"id":"client_id")+" IN(SELECT client_id FROM insurance_requests WHERE assigned_agent_id=?)",params:[user.id]};
  if(table==="partners")return {sql:"id IN(SELECT partner_id FROM insurance_requests WHERE assigned_agent_id=?)",params:[user.id]};
  if(["insurance_companies","insurance_price_ranges"].includes(table))return {sql:"1",params:[]};
  return deny();
}
// Dynamic SQL aliases use the untyped row shape expected by the existing pages.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row=Record<string,any>;
export function decode(row:Row) {
  for(const k of ["payment","partner","client","request","province","district","neighborhood","client_snapshot","payload","snapshot"]) {
    if(typeof row[k]==="string")row[k]=JSON.parse(row[k]);
  }
  for(const k of ["is_active","has_kimlik","has_financial"])if(row[k]!=null)row[k]=!!row[k];
  if(row.whatsapp_country_code&&!String(row.whatsapp_country_code).startsWith("+"))row.whatsapp_country_code="+"+row.whatsapp_country_code;
  return row;
}
