// IF Sigorta business rule; no assumptions about provider or legal acceptance.
const clean=v=>typeof v==="string"?v.trim():"";
function validDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+"T00:00:00Z");
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
function turkeyToday(){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const value=type=>parts.find(p=>p.type===type)?.value;
 return [value("year"),value("month"),value("day")].join("-");
}
export function resolveCoverageStart(client,today=turkeyToday()){
 if(!client||!validDate(today))throw Error("Invalid coverage context");
 const kimlik=client.hasKimlik===true||Boolean(clean(client.kimlik));
 const requested=clean(client.startDate);
 const expiry=clean(client.kimlikExpirationDate);
 if(kimlik){
  if(!validDate(expiry))throw Error("Kimlik expiry missing or invalid");
  if(expiry<today)throw Error("Kimlik expiry in the past: manual review required");
  if(requested&&requested!==expiry)throw Error("Conflicting requested start and Kimlik expiry");
  return expiry;
 }
 if(!validDate(requested))throw Error("Requested coverage start missing or invalid");
 return requested;
}
