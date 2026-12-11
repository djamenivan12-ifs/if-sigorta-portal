import { isFormUrl } from "./inspection-target.mjs";

// Browser-side helpers deliberately return only structural descriptors.
// No text, values, IDs, arbitrary attributes, keyboard events or HTML are exported.
export function beginWidgetObservation(){
 const key=Symbol.for("if-auto.widget-observation");
 globalThis[key]?.dispose();
 const knownClasses=new Set(["form-control","form-select","ng-select","ng-select-container","ng-input","ng-dropdown-panel","ng-option","ng-option-label","p-autocomplete","p-autocomplete-input","p-autocomplete-panel","p-autocomplete-item","p-datepicker","p-calendar","p-inputtext","ui-autocomplete","ui-menu-item","select2-container","select2-results__option","select2-search__field","flatpickr-input","flatpickr-calendar","react-datepicker","react-datepicker__input-container","dx-texteditor-input","dx-list-item","dx-popup-content","rz-autocomplete","rz-autocomplete-panel","rz-autocomplete-list-item","rz-datepicker","rz-inputtext","k-input","k-list-item","k-list","mud-input","mud-list-item","dropdown-menu","dropdown-item","list-group-item","datepicker","input-group"]);
 const roles=new Set(["combobox","textbox","option","listbox","button","dialog","grid","gridcell","presentation"]);
 const tags=new Set(["input","select","textarea","div","span","li","ul","ol","button","label","a","td","tr","table","svg","path","i","section","form","main","body","p","strong","small","b","em"]);
 const types=new Set(["text","date","search","number","tel","hidden","button","submit"]);
 const path=e=>{
  const parts=[];
  while(e&&e!==document.body&&parts.length<48){
   const tag=e.localName;
   if(!tags.has(tag))return null;
   const n=[...e.parentElement?.children??[]].filter(c=>c.localName===tag).indexOf(e)+1;
   if(n<1)return null;
   parts.unshift(tag+":nth-of-type("+n+")");e=e.parentElement;
  }
  return e===document.body?"body > "+parts.join(" > "):null;
 };
 const describe=e=>{
  const tag=tags.has(e.localName)?e.localName:"other";
  const role=e.getAttribute("role"),type=e.getAttribute("type"),p=e.getAttribute("placeholder")??"";
  return {tag,role:roles.has(role)?role:null,type:types.has(type)?type:null,
   readOnly:e.matches("[readonly],[aria-readonly=true]"),disabled:e.matches(":disabled,[aria-disabled=true]"),
   hasControls:e.hasAttribute("aria-controls"),hasOwns:e.hasAttribute("aria-owns"),
   datePlaceholder:/^(?:dd|gg)[./-](?:mm|aa)[./-](?:yyyy|yyyy|yy|yyyy)$/i.test(p.trim()),
   classes:[...e.classList].filter(c=>knownClasses.has(c)).sort()};
 };
 const events=[];
 const record=event=>{
  if(!event.isTrusted||!(event.target instanceof Element))return;
  const e=event.target;
  const chain=[];
  for(let a=e;a&&a!==document.body&&chain.length<5;a=a.parentElement)chain.push(describe(a));
  const row={event:event.type,path:path(e),chain};
  if(JSON.stringify(events.at(-1))===JSON.stringify(row))return;
  if(events.length<16)events.push(row);
 };
 document.addEventListener("pointerdown",record,true);
 document.addEventListener("focusin",record,true);
 globalThis[key]={events,describe,path,dispose(){
  document.removeEventListener("pointerdown",record,true);
  document.removeEventListener("focusin",record,true);
  delete globalThis[key];
 }};
}
export function finishWidgetObservation({expected,kind}){
 const key=Symbol.for("if-auto.widget-observation");
 const s=globalThis[key];
 if(!s)return {events:[],matches:[],unavailable:true};
 const normalize=v=>String(v??"").trim().normalize("NFC").replace(/\s+/g," ").toLocaleUpperCase("tr");
 const date=v=>{const m=/^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(v);return m?m[3]+"-"+m[2]+"-"+m[1]:v;};
 const matches=[];
 if(kind==="date"){
  for(const e of document.querySelectorAll("input,textarea")){
   if(!e.getClientRects().length||getComputedStyle(e).visibility==="hidden")continue;
   const v=String(e.value??"").trim();
   if(date(v)===expected)matches.push({path:s.path(e),...s.describe(e),format:/^\d{4}-\d{2}-\d{2}$/.test(v)?"ISO":/^\d{2}[./-]\d{2}[./-]\d{4}$/.test(v)?"DMY":"other"});
  }
 }else{
  for(const e of document.querySelectorAll("input,select")){
   if(!e.getClientRects().length||getComputedStyle(e).visibility==="hidden")continue;
   const v=e.localName==="select"?e.selectedOptions[0]?.textContent:e.value;
   if(normalize(v)===normalize(expected))matches.push({path:s.path(e),...s.describe(e)});
  }
 }
 const result={events:s.events,matches:matches.slice(0,6)};
 s.dispose();
 return result;
}
export async function observeManualWidget(page,field,expected,ask,prompt,report){
 if(!isFormUrl(page.url()))throw Error("Unexpected widget page");
 await page.evaluate(beginWidgetObservation);
 let answer;
 try{answer=await ask(prompt);}finally{
  if(isFormUrl(page.url())){
   const info=await page.evaluate(finishWidgetObservation,{expected,kind:["birthDate","startDate","endDate"].includes(field)?"date":"option"});
   report(field,info);
  }
 }
 return answer;
}
