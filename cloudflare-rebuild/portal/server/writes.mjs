import { ratesBody, rateBody } from "./lib/accounting/validation.ts";
import { derivePassword } from "./cloudflare-rebuild/worker/src/auth.ts";

const reply = (status, error) => Response.json({success:false,error},{status});
const bad = () => reply(400,"Données invalides. Vérifiez les champs saisis.");
const deny = () => reply(403,"Accès refusé.");
const conflict = () => reply(409,"Modification incompatible avec les données actuelles. Rechargez la page.");
const text = x => typeof x==="string"?x.trim():"";
const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const intId = () => crypto.getRandomValues(new Uint8Array(6)).reduce((n,x)=>n*256+x,0)||1;
const operation = () => crypto.randomUUID();
export async function requestPolicyNotice(db,call,id,b){
  const response=await call("/api/auth/session");
  if(!response.ok)return deny();
  const {user}=await response.json();
  if(!user||!["admin","agent"].includes(user.role))return deny();
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.operationId))return bad();
  const permitted=await db.prepare("SELECT r.source,r.insurance_duration_years years FROM insurance_requests r "+
    "WHERE r.id=? AND r.status='policy_available' AND (?='admin' OR r.assigned_agent_id=?) AND "+
    "(SELECT count(*) FROM insurance_policies p WHERE p.request_id=r.id AND p.storage_path LIKE 'documents/v1/%')=r.insurance_duration_years")
    .bind(id,user.role,user.id).first();
  if(!permitted)return reply(409,"Ce dossier ou ses documents ne sont pas disponibles.");
  const template=permitted.source==="partner"?"partner_policy_available":"policy_available";
  const key="manual:"+id+":"+user.id+":"+b.operationId;
  const statement=db.prepare("INSERT OR IGNORE INTO notification_outbox(id,event_key,request_id,template) "+
    "SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM notification_outbox WHERE request_id=? AND template=? "+
    "AND (status IN ('pending','processing') OR unixepoch(created_at)>unixepoch()-60)) "+
    "AND EXISTS(SELECT 1 FROM auth_identities i JOIN insurance_requests r ON r.id=? WHERE i.id=? AND i.is_active=1 "+
    "AND (i.role='admin' OR (i.role='agent' AND i.id=r.assigned_agent_id)) AND r.status='policy_available')");
  await statement.bind(operation(),key,id,template,id,template,id,user.id).run();
  return Response.json({success:true,completed:true,retryAfter:60,
    message:"Demande prise en compte. L’envoi externe reste désactivé en préproduction."},{status:202});
}

// The original admin action only applies to an empty partner. The user and
// partner identifiers are rechecked together in the same transaction.
export async function removeEmptyPartner(db,call,id){
  const actor=await getAdmin(call);
  if(!actor)return deny();
  const partner=await db.prepare("SELECT auth_user_id uid FROM partners WHERE id=?").bind(id).first();
  if(!partner||!partner.uid||partner.uid===actor)return conflict();
  const result={success:true};
  const safe="EXISTS(SELECT 1 FROM partners p JOIN auth_identities i ON p.auth_user_id=i.id "+
    "WHERE p.id=? AND i.id=? AND i.role='partner') AND NOT EXISTS(SELECT 1 FROM insurance_requests WHERE partner_id=?) "+
    "AND NOT EXISTS(SELECT 1 FROM partner_request_drafts WHERE partner_id=?) "+
    "AND NOT EXISTS(SELECT 1 FROM pending_document_owners WHERE partner_id=?)";
  const statements=guard(db,operation(),actor,"portal:empty-partner",{id},safe,[id,partner.uid,id,id,id],result);
  statements.push(db.prepare("DELETE FROM partner_price_ranges WHERE partner_id=?").bind(id),
    db.prepare("DELETE FROM partners WHERE id=? AND auth_user_id=?").bind(id,partner.uid),
    db.prepare("DELETE FROM staff_profiles WHERE user_id=?").bind(partner.uid),
    db.prepare("DELETE FROM auth_identities WHERE id=? AND role='partner'").bind(partner.uid));
  try{await db.batch(statements);return Response.json(result);}catch{
    return reply(409,"Suppression impossible. Vérifiez les dossiers et les brouillons de ce partenaire.");
  }
}

export async function getAdmin(call) {
  const session=await call("/api/auth/session");
  if(!session.ok)return null;
  const {user}=await session.json();
  return user?.role==="admin"&&user.id?user.id:null;
}

// The NOT NULL ledger field aborts the whole D1 batch on a stale read or lost access.
function guard(db,id,user,action,payload,condition,params,result) {
  return [
    db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) VALUES (?,?,?,?,"+
      "CASE WHEN EXISTS(SELECT 1 FROM auth_identities WHERE id=? AND role='admin' AND is_active=1) AND ("+
      condition+") THEN ? END)").bind(id,user,action,JSON.stringify(payload),user,...params,JSON.stringify(result)),
    db.prepare("INSERT INTO accounting_operation_idempotency(operation_key,accounting_operation_id) VALUES (?,?)").bind(id,id),
  ];
}
const bands = "SELECT id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active FROM insurance_price_ranges ORDER BY minimum_age,id";
const publicSnapshot = "SELECT json_group_array(json_array(id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active)) FROM ("+bands+")";
export async function savePrices(db,call,checked,rows,convert) {
  const actor=await getAdmin(call);
  if(!actor)return deny();
  const old=checked.expectedRanges.map(r=>({id:r.id,...convert(r)})).sort((a,b)=>a.minimum_age-b.minimum_age||a.id-b.id);
  const ids=new Set(old.map(r=>r.id));
  const next=rows.map((r,i)=>({id:checked.ranges[i].id??intId(),...r}));
  if(checked.ranges.some(r=>r.id!==undefined&&!ids.has(r.id)))return conflict();
  const active=next.filter(r=>r.is_active).sort((a,b)=>a.minimum_age-b.minimum_age);
  if(!active.length||active.some((r,i)=>r.maximum_age>10000||i&&active[i-1].maximum_age>=r.minimum_age))return bad();
  const expected=JSON.stringify(old.map(r=>[r.id,r.minimum_age,r.maximum_age,r.one_year_price_minor,r.two_year_price_minor,r.is_active]));
  const ranges=next.map(r=>({id:r.id,minimumAge:r.minimum_age,maximumAge:r.maximum_age,oneYearPrice:r.one_year_price_minor/100,
    twoYearPrice:r.two_year_price_minor/100,isActive:!!r.is_active}));
  const result={success:true,ranges};
  const data=JSON.stringify(next);
  const statements=guard(db,operation(),actor,"portal:public-prices",{old,next},"("+publicSnapshot+")=?",[expected],result);
  statements.push(
    db.prepare("UPDATE insurance_price_ranges SET is_active=0 WHERE is_active=1"),
    db.prepare("DELETE FROM insurance_price_ranges WHERE id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?))").bind(data),
    db.prepare("INSERT INTO insurance_price_ranges(id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active) "+
      "SELECT json_extract(value,'$.id'),json_extract(value,'$.minimum_age'),json_extract(value,'$.maximum_age'),"+
      "json_extract(value,'$.one_year_price_minor'),json_extract(value,'$.two_year_price_minor'),json_extract(value,'$.is_active') "+
      "FROM json_each(?) WHERE 1 ON CONFLICT(id) DO UPDATE SET minimum_age=excluded.minimum_age,maximum_age=excluded.maximum_age,"+
      "one_year_price_minor=excluded.one_year_price_minor,two_year_price_minor=excluded.two_year_price_minor,is_active=excluded.is_active,updated_at="+now).bind(data));
  try{await db.batch(statements);return Response.json(result);}catch{return conflict();}
}

export async function saveCosts(db,call,body){
  const actor=await getAdmin(call);
  if(!actor)return deny();
  let valid;
  try{valid=ratesBody(body);}catch{return bad();}
  const {operationId:id,insuranceCompanyId:company,effectiveFrom:date,rows}=valid;
  const action="portal:insurer-grid";
  const previous=await db.prepare("SELECT actor,action,payload_json,result_json FROM accounting_operations WHERE id=?").bind(id).first();
  if(previous)return previous.actor===actor&&previous.action===action&&previous.payload_json===JSON.stringify(valid)?
    Response.json(JSON.parse(previous.result_json)):conflict();
  const prices=rows.flatMap(row=>[1,2].map(year=>({
    id:operation(),min:row.minAge,max:row.maxAge,year,cost:Math.round(100*(year===1?row.oneYearCost:row.twoYearCost))
  })));
  const result={success:true,count:prices.length};
  const statements=guard(db,id,actor,action,valid,"EXISTS(SELECT 1 FROM insurance_companies WHERE id=? AND is_active=1)",[company],result);
  statements.push(db.prepare("INSERT INTO insurance_cost_rates(id,insurance_company_id,min_age,max_age,duration_years,real_cost_minor,effective_from,is_active) "+
    "SELECT json_extract(value,'$.id'),?,json_extract(value,'$.min'),json_extract(value,'$.max'),json_extract(value,'$.year'),json_extract(value,'$.cost'),?,1 FROM json_each(?)")
    .bind(company,date,JSON.stringify(prices)));
  try{await db.batch(statements);return Response.json(result);}catch{return conflict();}
}

export async function editPricing(db,call,kind,id,b){
  if(!await getAdmin(call))return deny();
  const company=kind==="companies";
  const path="/api/admin/pricing/"+(company?"insurance-companies":"insurance-cost-rates");
  let version,previous,fields;
  if(id){
    const sql=company?"SELECT updated_at,json_array(id,name,is_active) version FROM insurance_companies WHERE id=?":
      "SELECT updated_at,insurance_company_id,duration_years,json_array(id,insurance_company_id,min_age,max_age,duration_years,real_cost_minor,effective_from,is_active) version FROM insurance_cost_rates WHERE id=?";
    previous=await db.prepare(sql).bind(id).first();
    if(!previous||previous.updated_at!==b.version)return conflict();
    version=previous.version;
  }
  if(company){
    if(!text(b.name)||typeof b.isActive!=="boolean")return bad();
    fields={name:text(b.name),is_active:Number(b.isActive)};
  }else{
    if(!previous)return bad();
    let edit;
    try{edit=rateBody(b);}catch{return bad();}
    fields={insurance_company_id:previous.insurance_company_id,duration_years:previous.duration_years,
      min_age:edit.minAge,max_age:edit.maxAge,real_cost_minor:Math.round(100*edit.realCost),
      effective_from:edit.effectiveFrom,is_active:Number(edit.isActive)};
  }
  return call(path,id?"PATCH":"POST",{id,version,operationId:b.operationId??operation(),fields});
}

export async function editDirectory(db,call,partner,id,b){
  const actor=await getAdmin(call);
  if(!actor)return deny();
  const lookup="SELECT i.id,i.role,i.is_active,p.id partner_id,p.is_active partner_active,c.email "+
    "FROM auth_identities i JOIN auth_credentials c ON c.user_id=i.id LEFT JOIN partners p ON p.auth_user_id=i.id WHERE "+
    (partner?"p.id=? AND i.role='partner'":"i.id=? AND i.role IN ('admin','agent')");
  const current=await db.prepare(lookup).bind(id).first();
  if(!current)return reply(404,"Compte introuvable.");
  if(current.id===actor)return deny();
  const toggle=partner&&Object.keys(b).length===1&&typeof b.isActive==="boolean";
  const active=partner?(toggle?Number(b.isActive):current.partner_active):Number(!b.disabled);
  const role=partner?"partner":b.role;
  if(!partner&&(!["agent","admin"].includes(role)||typeof b.disabled!=="boolean"))return bad();
  const result={success:true,id,isActive:!!active};
  const statements=guard(db,operation(),actor,"portal:directory",{id,role,active,passwordChanged:!!b.password},
    "EXISTS(SELECT 1 FROM auth_identities i JOIN auth_credentials c ON c.user_id=i.id WHERE i.id=? AND i.role=? AND i.is_active=? AND c.email=?)"+
    (partner?" AND EXISTS(SELECT 1 FROM partners WHERE id=? AND auth_user_id=? AND is_active=?)":""),
    [current.id,current.role,current.is_active,current.email,...(partner?[id,current.id,current.partner_active]:[])],result);
  if(!toggle){
    const email=text(b.email).toLowerCase();
    const name=partner?text(b.managerName):[text(b.firstName),text(b.lastName)].join(" ").trim();
    if(!name||name.length>120||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return bad();
    if(partner){
      const country=text(b.whatsappCountryCode).replace(/^\+/,""),phone=text(b.whatsappNumber).replace(/\D/g,"");
      if(!/^\d{1,5}$/.test(country)||!/^\d{4,20}$/.test(phone)||!text(b.companyName)||text(b.companyName).length>120||
        !["fr","en","tr"].includes(b.preferredLanguage))return bad();
      statements.push(db.prepare("UPDATE partners SET company_name=?,manager_name=?,email=?,whatsapp_country_code=?,whatsapp_number=?,preferred_language=?,updated_at="+now+" WHERE id=?")
        .bind(text(b.companyName),name,email,country,phone,b.preferredLanguage,id));
    }
    statements.push(db.prepare("INSERT INTO staff_profiles(user_id,display_name) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name").bind(current.id,name));
    if(b.password){
      const length=typeof b.password==="string"?new TextEncoder().encode(b.password).length:0;
      if(length<12||length>128)return reply(400,"Choisissez un mot de passe de 12 à 128 octets.");
      const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
      const hash=await derivePassword(b.password,salt);
      statements.push(db.prepare("UPDATE account_recovery_codes SET revoked_at=unixepoch() WHERE user_id=? AND consumed_at IS NULL AND revoked_at IS NULL").bind(current.id));
      statements.push(db.prepare("UPDATE auth_credentials SET email=?,salt_hex=?,hash_hex=? WHERE user_id=?").bind(email,salt,hash,current.id));
    }else if(email!==current.email){
      statements.push(db.prepare("UPDATE auth_credentials SET email=? WHERE user_id=?").bind(email,current.id));
    }
  }
  if(toggle)statements.push(db.prepare("UPDATE partners SET is_active=?,updated_at="+now+" WHERE id=?").bind(active,id));
  statements.push(db.prepare("UPDATE auth_identities SET role=?,is_active=? WHERE id=?").bind(role,active,current.id));
  statements.push(db.prepare("UPDATE account_recovery_codes SET revoked_at=unixepoch() WHERE user_id=? AND consumed_at IS NULL AND revoked_at IS NULL").bind(current.id));
  try{await db.batch(statements);return Response.json(result);}catch{return conflict();}
}
