import { isFormUrl } from "./inspection-target.mjs";
import { describeControls } from "./inspect-controls.mjs";
import { enterDocumentOnBlur,observeLookupShape } from "./lookup-trigger.mjs";
import { classifyLookupTransition } from "./lookup-state.mjs";
import { preferredIdentity,planClientFields,identityMismatches,isPrefilledCongo } from "./client-profile.mjs";
import { resolveCoverageStart } from "./coverage-start.mjs";
import { observeManualWidget } from "./widget-observation.mjs";

const labels={
 passport:["Passport No","Pasaport No","Pasaport Numarası"],kimlik:["Kimlik No","Kimlik Numarası"],
 birthDate:["Doğum Tarihi"],firstName:["Adı","Ad","İsim"],lastName:["Soyadı","Soyad"],gender:["Cinsiyet"],
 nationality:["Uyruğu","Uyruk","Ülke"],province:["İl"],district:["İlçe"],address:["Adres","Açık Adres"],
 durationYears:["Poliçe Süresi","Sigorta Süresi"],startDate:["Başlangıç Tarihi","Poliçe Başlangıç Tarihi","Sigorta Başlangıç Tarihi","Başlama Tarihi","Poliçe Başlama Tarihi","Sigorta Başlama Tarihi","Başlangıç","Poliçe Başlangıcı"],endDate:["Bitiş Tarihi","Poliçe Bitiş Tarihi","Sigorta Bitiş Tarihi","Bitiş","Poliçe Bitişi","Bitiş Tarih"]
};
const identity=["birthDate","firstName","lastName","gender","nationality"];
const address=["province","district","address"];
const text=v=>String(v??"").trim().normalize("NFC").replace(/\s+/g," ").toLocaleUpperCase("tr");
function check(page){if(!isFormUrl(page.url()))throw Error("Form navigation changed");}
async function locate(page,field){
 check(page);
 const all=page.locator("input,select,textarea,[role=combobox]");
 const rows=(await all.evaluateAll(describeControls)).filter(m=>m.visible&&[...m.labels,...m.nearbyLabels,m.placeholder].some(l=>labels[field]?.includes(l)));
 if(rows.length===0&&["startDate","endDate"].includes(field)){
  // Start was confirmed before the labelled duration block. The corresponding
  // following date block is a candidate for read-only end-date verification.
  const duration=await locate(page,"durationYears");
  if(duration.meta.tag!=="select")throw Error("Unverified duration anchor");
  const adjacent=duration.control.locator("xpath=..").locator(field==="startDate"?"xpath=preceding-sibling::*[1]":"xpath=following-sibling::*[1]");
  const candidate=adjacent.locator("input.form-control:visible");
  if(await candidate.count()!==1)throw Error("Unverified coverage start");
  const shape=await candidate.evaluate(e=>({
   valid:e.type==="text"&&/^(?:dd|gg)[./-](?:mm|aa)[./-]yyyy$/i.test((e.getAttribute("placeholder")??"").trim()),
   type:e.getAttribute("type"),disabled:e.matches(":disabled,[aria-disabled=true]")
  }));
  if(!shape.valid){
   if(field!=="endDate"||!await candidate.evaluate(e=>e.type==="text"&&(e.readOnly||e.disabled)&&/^(?:\d{2}[./-]\d{2}[./-]\d{4}|\d{4}-\d{2}-\d{2})$/.test(e.value.trim())))throw Error("Unverified coverage date");
  }
  check(page);
  return {control:candidate,meta:{tag:"input",type:shape.type,disabled:shape.disabled}};
 }
 if(rows.length!==1)throw Error("Missing or ambiguous control: "+field);
 check(page);
 return {control:all.nth(rows[0].index),meta:rows[0]};
}
async function read(page,field){
 const {control,meta}=await locate(page,field);
 let value=meta.tag==="select"?await control.evaluate(e=>e.selectedOptions[0]?.textContent?.trim()??""):await control.inputValue();
 check(page);
 if(["birthDate","startDate","endDate"].includes(field)){
  const m=/^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(value);
  if(m)value=m[3]+"-"+m[2]+"-"+m[1];
 }
 if(field==="durationYears")return text(value)==="1 YIL"?1:text(value)==="2 YIL"?2:null;
 return value;
}
export async function writeKnownField(page,field,value){
 const {control,meta}=await locate(page,field);
 if(meta.disabled||(meta.tag==="select"?!await control.isEnabled():!await control.isEditable()))throw Error("Control unavailable: "+field);
 check(page);
 if(field==="gender"||field==="durationYears"||(["nationality","province","district"].includes(field)&&meta.tag==="select")){
  if(meta.tag!=="select")throw Error("Unverified select: "+field);
  const wanted=field==="durationYears"?value+" Yıl":value;
  const options=await control.evaluate(e=>Array.from(e.options).map((o,index)=>({index,label:o.textContent?.trim()??"",disabled:o.disabled||o.parentElement?.matches("optgroup:disabled")})));
  const matching=options.filter(o=>!o.disabled&&text(o.label)===text(wanted));
  if(matching.length!==1)throw Error("Missing or ambiguous select option");
  check(page);
  await control.selectOption({index:matching[0].index},{timeout:5000});
 }else if(["birthDate","startDate"].includes(field)){
  if(meta.tag!=="input"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("Unverified date widget");
  if(meta.type==="date"){
   await control.fill(value,{timeout:5000});
  }else{
   const shape=await control.evaluate(e=>({text:e.type==="text",formControl:e.classList.contains("form-control"),placeholder:(e.getAttribute("placeholder")??"").trim()}));
   const mask=/^(?:dd|gg)([./-])(?:mm|aa)\1yyyy$/i.exec(shape.placeholder);
   if(!shape.text||!shape.formControl||!mask)throw Error("Unverified date text format");
   const [year,month,day]=value.split("-");
   await control.fill([day,month,year].join(mask[1]),{timeout:5000});
  }
  await control.blur({timeout:5000});
 }else if(["nationality","province","district"].includes(field)){
  if(meta.tag!=="input")throw Error("Unverified autocomplete");
  const targetId=await control.getAttribute("aria-controls")??await control.getAttribute("aria-owns");
  if(targetId&&/^[A-Za-z0-9_:\[\].-]{1,120}$/.test(targetId)){
   const bound=page.locator("[id="+JSON.stringify(targetId)+"]").and(page.getByRole("listbox"));
   await control.fill(value,{timeout:5000});
   await bound.waitFor({state:"visible",timeout:5000});
   if(await bound.count()!==1)throw Error("Ambiguous autocomplete list");
   const option=bound.getByRole("option",{name:value,exact:true});
   await option.waitFor({state:"visible",timeout:5000});
   if(await option.count()!==1||!await option.isEnabled())throw Error("Missing or ambiguous autocomplete option");
   check(page);
   await option.click({timeout:5000});
  }else{
   // Observed input and sibling div containing button.list-group-item.
   const shape=await control.evaluate(e=>e.type==="text"&&e.classList.contains("form-control")&&e.parentElement?.localName==="div"&&e.parentElement.querySelectorAll(":scope > input").length===1);
   if(!shape)throw Error("Unverified autocomplete list");
   const parent=control.locator("xpath=..");
   const options=parent.locator(":scope > div > button.list-group-item:visible");
   await control.click({timeout:5000});
   // City/district lists may already contain the right option without filtering.
   // Match exact normalized Turkish labels (including uppercase), never substrings.
   const pattern=new RegExp("^\\s*"+text(value).split("").map(c=>{
    if(c==="İ"||c==="I")return c==="İ"?"[İi]":"[Iı]";
    return "\\^$.*+?()[]{}|".includes(c)?"\\"+c:c;
   }).join("").replace(/ /g,"\\s+")+"\\s*$","iu");
   const option=options.filter({hasText:pattern});
   if(!await option.count()){
    await control.fill(value,{timeout:5000});
   }
   await option.first().waitFor({state:"visible",timeout:12000});
   if(await option.count()!==1||!await option.isEnabled()||text(await option.innerText())!==text(value))throw Error("Missing or ambiguous autocomplete option");
   check(page);
   await option.click({timeout:5000});
   await options.first().waitFor({state:"hidden",timeout:5000});
  }
 }else if(["firstName","lastName","address"].includes(field)){
  if(!["input","textarea"].includes(meta.tag))throw Error("Unexpected text control");
  await control.fill(value,{timeout:5000});
  await control.blur({timeout:5000});
 }else throw Error("Unverified write: "+field);
 check(page);
 if(field==="durationYears"?await read(page,field)!==value:text(await read(page,field))!==text(value))throw Error("Write verification failed: "+field);
}
export function coverageAnniversary(start,years){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||![1,2].includes(years))return null;
 const [y,m,d]=start.split("-").map(Number);
 const original=new Date(Date.UTC(y,m-1,d)),end=new Date(Date.UTC(y+years,m-1,d));
 if(original.toISOString().slice(0,10)!==start||end.getUTCMonth()!==m-1||end.getUTCDate()!==d)return null;
 return end.toISOString().slice(0,10);
}
export async function supervisedPrepare(page,client,ask,progress=()=>{},widgetReport=()=>{}){
 const chosen=preferredIdentity(client),start=resolveCoverageStart(client);
 if(![1,2].includes(client.durationYears)||[...identity,...address].some(k=>typeof client[k]!=="string"||!client[k].trim()))throw Error("Incomplete test dossier");
 const before=await observeLookupShape(page);
 if(classifyLookupTransition(before,before)!=="unresolved_empty")throw Error("Clean form required");
 if(await ask("Dossier de test autorisé, formulaire vierge : tapez OUI pour lancer la recherche. ")!=="OUI")throw Error("Cancelled");
 await enterDocumentOnBlur(page,chosen.field,chosen.value);
 const confirmation=await ask("Vérifiez la recherche dans le navigateur. Tapez EXISTANT ou NOUVEAU seulement si le résultat est certain, sinon STOP. ");
 progress("lookup","checking");
 const after=await observeLookupShape(page);
 const signature=classifyLookupTransition(before,after);
 progress("lookup",signature);
 // Only fixed field names and booleans: no identity values.
 widgetReport("lookup_shape",{identity:Object.fromEntries(identity.map(k=>[k,{nonempty:after[k]?.nonempty??null,disabled:after[k]?.disabled??null}]))});
 if(!((confirmation==="EXISTANT"&&signature==="found_signature")||(confirmation==="NOUVEAU"&&signature==="unresolved_empty")))throw Error("Unconfirmed lookup");
 const verifyDocument=async()=>{if(text(await read(page,chosen.field))!==text(chosen.value))throw Error("Document mismatch");};
 progress("identity_document","checking");
 await verifyDocument();
 progress("identity_document","verified");
 let profile=null;
 if(confirmation==="EXISTANT"){
  profile={};
  for(const k of identity){
   progress("prefilled_"+k,"reading");
   try{profile[k]=await read(page,k);}catch(error){progress("prefilled_"+k,"unreadable");throw error;}
   progress("prefilled_"+k,"read");
  }
  progress("identity_comparison","checking");
  const mismatches=identityMismatches(client,profile);
  for(const k of identity)progress("prefilled_"+k,mismatches.includes(k)?"mismatch":"matches");
  if(isPrefilledCongo(profile.nationality))progress("identity_comparison","SKYLINE_CONGO_PREFILLED");
  else if(mismatches.length)progress("identity_comparison","mismatch");
  else progress("identity_comparison","verified");
 }
 const plan=planClientFields(client,{state:profile?"found":"not_found",field:chosen.field,document:chosen.value,profile});
 const automatic=[],manual=[];
 const fieldNames={birthDate:"Doğum Tarihi",firstName:"Adı",lastName:"Soyadı",gender:"Cinsiyet",nationality:"Uyruğu",province:"İl",district:"İlçe",address:"Adres",durationYears:"Poliçe Süresi",startDate:"Date de début"};
 const manualWrite=async(field,value)=>{
  if(await (["birthDate","nationality","province","district"].includes(field)?observeManualWidget(page,field,value,ask,"Dans Skyline, renseignez "+fieldNames[field]+" conformément au dossier local, puis tapez OK (ou STOP). ",widgetReport):ask("Dans Skyline, renseignez "+fieldNames[field]+" conformément au dossier local, puis tapez OK (ou STOP). "))!=="OK")throw Error("Cancelled");
  await verifyDocument();
  const actual=await read(page,field);
  if(field==="durationYears"?actual!==value:text(actual)!==text(value))throw Error("Manual field verification failed");
  manual.push(field);
 };
 // Only verified text/select controls are automated. Dependent autocomplete and date
 // widgets are still operator-controlled, with value verification where available.
 const apply=async(field,value)=>{
  progress(field,"checking");
  await verifyDocument();
  if(["firstName","lastName","gender","address","durationYears","birthDate","nationality","province","district"].includes(field)){
   progress(field,"automatic");
   try{
    await writeKnownField(page,field,value);
    automatic.push(field);
   }catch(error){
    // An unsuccessful write can have partially changed the widget. Do not retry
    // blindly: verify document and require an operator to set and verify the value.
    progress(field,error?.name==="TimeoutError"?"timeout_manual_required":"manual_required");
    await verifyDocument();
    await manualWrite(field,value);
   }
  }else await manualWrite(field,value);
  progress(field,"verified");
 };
 for(const {field,value} of plan.writes)await apply(field,value);
 progress("startDate","checking");
 await verifyDocument();
 let startVerified=false;
 try{
  await writeKnownField(page,"startDate",start);
  automatic.push("startDate");startVerified=true;
 }catch{
  progress("startDate","manual_required");
  if(await observeManualWidget(page,"startDate",start,ask,"Renseignez la date de début exacte du dossier dans Skyline (expiration Kimlik si applicable), puis tapez OK. Ne demandez aucun devis. ",widgetReport)!=="OK")throw Error("Cancelled");
  manual.push("startDate");
  try{startVerified=(await read(page,"startDate"))===start;}catch{}
 }
 progress("startDate",startVerified?"verified":"not_machine_verified");
 await apply("durationYears",client.durationYears);
 progress("endDate","manual");
 if(await ask("Vérifiez la date de début et la date de fin après la sélection de la durée. Tapez OK sans demander de devis. ")!=="OK")throw Error("Cancelled");
 manual.push("endDate");
 progress("final_check","checking");
 // Distinguish a missing locator from a detected but incorrect value.
 let startActual=null,endActual=null;
 try{startActual=await read(page,"startDate");}catch{}
 if(startActual!==null&&startActual!==start)throw Error("Start date mismatch");
 if(startVerified&&startActual===null)throw Error("Start date locator lost");
 startVerified=startActual===start;
 try{endActual=await read(page,"endDate");}catch{}
 // End convention has not been verified live; report detection only, never certify it.
 const endDateDetected=Boolean(endActual);
 const anniversary=coverageAnniversary(start,client.durationYears);
 const endDateVerified=Boolean(anniversary&&endActual===anniversary);

 await verifyDocument();
 for(const k of [...identity,...address])if(text(await read(page,k))!==text(client[k]))throw Error("Final profile mismatch: "+k);
 if(await read(page,"durationYears")!==client.durationYears)throw Error("Final duration mismatch");
 // Start date remains a manual gate until the actual live widget is identified.
 return {mode:plan.mode,automatic,manual,startDateVerified:startVerified,endDateDetected,endDateVerified,quotePerformed:false,purchasePerformed:false};
}

 // Read-only revalidation. Never refill or infer a missing form after a quote.
 // Return fixed checks, not the observed values or raw exceptions.
export async function recheckPreparedDossier(page,client,{reader=read}={}){
 const base={mode:"prepared_dossier_recheck",purchasePerformed:false,purchaseAuthorized:false};
 const checks={};
 let chosen,start,end;
 try{check(page);chosen=preferredIdentity(client);start=resolveCoverageStart(client);end=coverageAnniversary(start,client.durationYears);}catch{return {...base,status:"blocked",reason:"invalid_context"};}
 if(!end)return {...base,status:"blocked",reason:"invalid_period"};
 const expected={identityDocument:chosen.value,...Object.fromEntries([...identity,...address].map(k=>[k,client[k]])),startDate:start,endDate:end,durationYears:client.durationYears};
 for(const [field,value] of Object.entries(expected)){
  try{
   check(page);
   const actual=await reader(page,field==="identityDocument"?chosen.field:field);
   checks[field]=field==="identityDocument"?typeof actual==="string"&&/^[A-Za-z0-9]+$/u.test(actual.trim())&&actual.trim().toUpperCase()===value.toUpperCase():field==="durationYears"?actual===value:typeof value==="string"&&value.trim().length>0&&text(actual)===text(value);
  }catch{checks[field]=false;}
 }
 try{check(page);}catch{return {...base,status:"blocked",reason:"form_changed"};}
 return {...base,status:Object.values(checks).every(Boolean)?"dossier_rechecked":"blocked",checks,failedChecks:Object.keys(checks).filter(k=>!checks[k])};
}

// Non-interactive preparation candidate for the observed existing-client
// signature ONLY. No quote, purchase, retries, credentials or browser launch.
// The caller must already hold a verified authorized session and dossier.
export async function prepareObservedExistingClient(page,client,{authorized=false,singlePage=()=>false,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const base={mode:"existing_client_preparation_preview",purchasePerformed:false,quotePerformed:false,purchaseAuthorized:false,automaticRetryAllowed:false};
 const stop=reason=>({...base,status:"blocked",reason,manualReviewRequired:true});
 let stage="configuration_unverified";
 try{
  if(authorized!==true||!singlePage()||!isFormUrl(page.url()))return stop(stage);
  const chosen=preferredIdentity(client),start=resolveCoverageStart(client);
  if(![1,2].includes(client.durationYears)||!coverageAnniversary(start,client.durationYears)||[...identity,...address].some(k=>typeof client[k]!=="string"||!client[k].trim()))return stop(stage);
  const before=await observeLookupShape(page);
  if(classifyLookupTransition(before,before)!=="unresolved_empty")return stop("clean_form_required");
  const guard=async()=>{if(!singlePage()||!isFormUrl(page.url())||text(await read(page,chosen.field))!==text(chosen.value))throw Error("context_changed");};
  stage="lookup_unverified";
  await enterDocumentOnBlur(page,chosen.field,chosen.value);
  const deadline=clock()+12000;
  let found=false;
  for(let i=0;i<25&&clock()<=deadline;i++){
   await guard();
   const state=classifyLookupTransition(before,await observeLookupShape(page));
   if(state==="found_signature"){found=true;break;}
   if(state==="invalid_baseline")break;
   await sleep(500);
  }
  // Never infer that a client does not exist from blank or partial fields.
  if(!found)return stop("lookup_requires_operator");
  stage="identity_unverified";
  const profile={};
  for(const k of identity)profile[k]=await read(page,k);
  await guard();
  const plan=planClientFields(client,{state:"found",field:chosen.field,document:chosen.value,profile});
  if(plan.mode!=="existing"||plan.writes.some(w=>!address.includes(w.field)))return stop(stage);
  stage="field_write_unverified";
  for(const {field,value} of [...plan.writes,{field:"startDate",value:start},{field:"durationYears",value:client.durationYears}]){
   await guard();
   // No fallback or repeat on a partly completed write.
   await writeKnownField(page,field,value);
  }
  stage="final_recheck_unverified";
  await guard();
  const final=await recheckPreparedDossier(page,client);
  if(final.status!=="dossier_rechecked"||!singlePage())return stop(stage);
  return {...base,status:"existing_prepared_not_authorized",manualReviewRequired:false,startDateVerified:true,endDateVerified:true,identityPreserved:true};
 }catch{return stop(stage);}
}
