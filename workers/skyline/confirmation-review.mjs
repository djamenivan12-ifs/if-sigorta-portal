import {parseTahsilat} from "./rules.mjs";

// Strict dry-run review of a modeled native confirmation. This is not an
// authorization to issue, and the two-year live message format is not verified.
// Never return raw text, customer identity or policy data in diagnostics.
const canonical=v=>typeof v==="string"?v.normalize("NFC").trim().replace(/[ \t]+/g," ").toLocaleUpperCase("tr"):"";
const heading="YSS poliçesi kesilecek";
const names=new Map([["Şirket","company"],["Sigortalı","identity"],["Dönem","period"],["Prim","premium"],["TAHSİLAT","cost"],["Ödeme","payment"]].map(([k,v])=>[canonical(k),v]));
const amount=v=>{try{return parseTahsilat(v);}catch{return null;}};
const positive=v=>Number.isSafeInteger(v)&&v>0;
export function reviewConfirmation(message,expected){
 const checks={heading:false,company:false,identity:false,period:false,premium:false,cost:false,payment:false};
 const result=(reason)=>({mode:"confirmation_dry_run",status:reason?"blocked":"matched_fixture",...(reason?{reason}:{}),checks:{...checks},purchasePerformed:false,authorizationGranted:false});
 if(!expected||![expected.company,expected.fullName,expected.period].every(v=>typeof v==="string"&&v.trim()&&!/[\r\n]/.test(v))||!positive(expected.cents)||!positive(expected.premiumCents))return result("invalid_expected_values");
 if(typeof message!=="string"||message.length>4000)return result("invalid_message");
 const lines=message.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 checks.heading=canonical(lines.shift())===canonical(heading);
 if(!checks.heading)return result("unexpected_heading");
 const fields=new Map();
 for(const line of lines){
  const i=line.indexOf(":");
  if(i<1)return result("unrecognized_line");
  const key=names.get(canonical(line.slice(0,i)));
  if(!key||fields.has(key))return result("unknown_or_duplicate_field");
  fields.set(key,line.slice(i+1).trim());
 }
 const eq=(k,v)=>fields.has(k)&&canonical(fields.get(k))===canonical(v);
 checks.company=eq("company",expected.company);
 checks.identity=eq("identity",expected.fullName);
 checks.period=eq("period",expected.period);
 checks.premium=fields.has("premium")&&amount(fields.get("premium"))===expected.premiumCents;
 checks.cost=fields.has("cost")&&amount(fields.get("cost"))===expected.cents;
 checks.payment=eq("payment","Bayi kredisinden");
 return result(Object.values(checks).every(Boolean)?null:"confirmation_mismatch");
}
