import { isFormUrl } from "./inspection-target.mjs";
import { describeControls } from "./inspect-controls.mjs";

const controls="input,select,textarea,[role=combobox]";
const identityLabels={passport:["Passport No","Pasaport No","Pasaport Numarası"],kimlik:["Kimlik No","Kimlik Numarası","TC Kimlik No","T.C. Kimlik No","Yabancı Kimlik No"]};
const matches=(meta,labels)=>meta.visible&&!meta.disabled&&meta.tag==="input"&&[...meta.labels,...meta.nearbyLabels,meta.placeholder].some(x=>labels.includes(x));
export async function enterDocumentOnBlur(page,field,value){
 if(!isFormUrl(page.url())||!Object.hasOwn(identityLabels,field)||typeof value!=="string"||!value.trim())throw Error("Invalid lookup context");
 const all=page.locator(controls);
 const metadata=await all.evaluateAll(describeControls);
 const candidates=metadata.filter(m=>matches(m,identityLabels[field]));
 if(candidates.length!==1)throw Error("Ambiguous identity locator");
 const input=all.nth(candidates[0].index);
 // Recheck the semantic label before touching the control. No fallback to an unverified index.
 const fresh=(await all.evaluateAll(describeControls)).filter(m=>matches(m,identityLabels[field]));
 if(fresh.length!==1||fresh[0].index!==candidates[0].index||!isFormUrl(page.url()))throw Error("Identity control changed");
 await input.fill(value.trim());
 if(!isFormUrl(page.url()))throw Error("Unexpected navigation during lookup");
 await input.blur();
 if(!isFormUrl(page.url()))throw Error("Unexpected navigation during lookup");
 // Blur starts lookup, not proof that the request has completed.
}
export async function observeLookupShape(page){
 if(!isFormUrl(page.url()))throw Error("Unexpected lookup page");
 const all=page.locator(controls);
 const metadata=await all.evaluateAll(describeControls);
 const flags=await all.evaluateAll(elements=>elements.map(e=>({
  nonempty:typeof e.value==="string"&&e.value.trim().length>0,
  disabled:e.matches(":disabled,[aria-disabled=true]")
 })));
 if(flags.length!==metadata.length||!isFormUrl(page.url()))throw Error("Lookup controls changed");
 const groups={birthDate:["Doğum Tarihi"],firstName:["Adı","Ad","İsim"],lastName:["Soyadı","Soyad"],gender:["Cinsiyet"],nationality:["Uyruğu","Uyruk","Ülke"],province:["İl"],district:["İlçe"],address:["Adres","Açık Adres"]};
 return Object.fromEntries(Object.entries(groups).map(([key,labels])=>{
  const candidates=metadata.filter(m=>m.visible&&[...m.labels,...m.nearbyLabels,m.placeholder].some(x=>labels.includes(x)));
  return [key,candidates.length===1?flags[candidates[0].index]:{status:candidates.length?"ambiguous":"not_detected"}];
 }));
}
