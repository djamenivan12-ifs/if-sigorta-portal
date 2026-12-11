import { isFormUrl } from "./inspection-target.mjs";
import { describeControls } from "./inspect-controls.mjs";
import { enterDocumentOnBlur,observeLookupShape } from "./lookup-trigger.mjs";
import { classifyLookupTransition } from "./lookup-state.mjs";
import { preferredIdentity,planClientFields } from "./client-profile.mjs";
import { resolveCoverageStart } from "./coverage-start.mjs";

const labels={
 passport:["Passport No","Pasaport No","Pasaport Numarası"],kimlik:["Kimlik No","Kimlik Numarası"],
 birthDate:["Doğum Tarihi"],firstName:["Adı","Ad","İsim"],lastName:["Soyadı","Soyad"],gender:["Cinsiyet"],
 nationality:["Uyruğu","Uyruk","Ülke"],province:["İl"],district:["İlçe"],address:["Adres","Açık Adres"],
 durationYears:["Poliçe Süresi","Sigorta Süresi"],startDate:["Başlangıç Tarihi","Poliçe Başlangıç Tarihi","Sigorta Başlangıç Tarihi"]
};
const identity=["birthDate","firstName","lastName","gender","nationality"];
const address=["province","district","address"];
const text=v=>String(v??"").trim().normalize("NFC").replace(/\s+/g," ").toLocaleUpperCase("tr");
function check(page){if(!isFormUrl(page.url()))throw Error("Form navigation changed");}
async function locate(page,field){
 check(page);
 const all=page.locator("input,select,textarea,[role=combobox]");
 const rows=(await all.evaluateAll(describeControls)).filter(m=>m.visible&&[...m.labels,...m.nearbyLabels,m.placeholder].some(l=>labels[field]?.includes(l)));
 if(rows.length!==1)throw Error("Missing or ambiguous control: "+field);
 check(page);
 return {control:all.nth(rows[0].index),meta:rows[0]};
}
async function read(page,field){
 const {control,meta}=await locate(page,field);
 let value=meta.tag==="select"?await control.evaluate(e=>e.selectedOptions[0]?.textContent?.trim()??""):await control.inputValue();
 check(page);
 if(field==="birthDate"||field==="startDate"){
  const m=/^(\d{2})[./](\d{2})[./](\d{4})$/.exec(value);
  if(m)value=m[3]+"-"+m[2]+"-"+m[1];
 }
 if(field==="durationYears")return text(value)==="1 YIL"?1:text(value)==="2 YIL"?2:null;
 return value;
}
export async function writeKnownField(page,field,value){
 const {control,meta}=await locate(page,field);
 if(meta.disabled||!await control.isEditable()&&meta.tag!=="select")throw Error("Control unavailable: "+field);
 check(page);
 if(field==="gender"||field==="durationYears"){
  if(meta.tag!=="select")throw Error("Unverified select: "+field);
  await control.selectOption({label:field==="durationYears"?value+" Yıl":value});
 }else if(["firstName","lastName","address"].includes(field)){
  if(!["input","textarea"].includes(meta.tag))throw Error("Unexpected text control");
  await control.fill(value);
  await control.blur();
 }else throw Error("Unverified write: "+field);
 check(page);
 if(field==="durationYears"?await read(page,field)!==value:text(await read(page,field))!==text(value))throw Error("Write verification failed: "+field);
}
export async function supervisedPrepare(page,client,ask){
 const chosen=preferredIdentity(client),start=resolveCoverageStart(client);
 if(![1,2].includes(client.durationYears)||[...identity,...address].some(k=>typeof client[k]!=="string"||!client[k].trim()))throw Error("Incomplete test dossier");
 const before=await observeLookupShape(page);
 if(classifyLookupTransition(before,before)!=="unresolved_empty")throw Error("Clean form required");
 if(await ask("Dossier de test autorisé, formulaire vierge : tapez OUI pour lancer la recherche. ")!=="OUI")throw Error("Cancelled");
 await enterDocumentOnBlur(page,chosen.field,chosen.value);
 const confirmation=await ask("Vérifiez la recherche dans le navigateur. Tapez EXISTANT ou NOUVEAU seulement si le résultat est certain, sinon STOP. ");
 const after=await observeLookupShape(page);
 const signature=classifyLookupTransition(before,after);
 if(!((confirmation==="EXISTANT"&&signature==="found_signature")||(confirmation==="NOUVEAU"&&signature==="unresolved_empty")))throw Error("Unconfirmed lookup");
 const verifyDocument=async()=>{if(text(await read(page,chosen.field))!==text(chosen.value))throw Error("Document mismatch");};
 await verifyDocument();
 const profile=confirmation==="EXISTANT"?Object.fromEntries(await Promise.all(identity.map(async k=>[k,await read(page,k)]))):null;
 const plan=planClientFields(client,{state:profile?"found":"not_found",field:chosen.field,document:chosen.value,profile});
 const automatic=[],manual=[];
 // Only verified text/select controls are automated. Dependent autocomplete and date
 // widgets are still operator-controlled, with value verification where available.
 for(const {field,value} of [...plan.writes,{field:"durationYears",value:client.durationYears}]){
  await verifyDocument();
  if(["firstName","lastName","gender","address","durationYears"].includes(field)){
   await writeKnownField(page,field,value);automatic.push(field);
  }else{
   if(await ask("Dans Skyline, renseignez "+field+" conformément au dossier local, puis tapez OK. ")!=="OK")throw Error("Cancelled");
   if(text(await read(page,field))!==text(value))throw Error("Manual field verification failed: "+field);
   manual.push(field);
  }
 }
 if(await ask("Renseignez la date de début exacte du dossier dans Skyline (expiration Kimlik si applicable), puis vérifiez la date de fin. Tapez OK sans demander de devis. ")!=="OK")throw Error("Cancelled");
 let startVerified=false;
 try{startVerified=(await read(page,"startDate"))===start;}catch{}
 await verifyDocument();
 for(const k of [...identity,...address])if(text(await read(page,k))!==text(client[k]))throw Error("Final profile mismatch: "+k);
 if(await read(page,"durationYears")!==client.durationYears)throw Error("Final duration mismatch");
 // Start date remains a manual gate until the actual live widget is identified.
 return {mode:plan.mode,automatic,manual,startDateVerified:startVerified,quotePerformed:false,purchasePerformed:false};
}
