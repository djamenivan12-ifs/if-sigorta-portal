import {resolveCoverageStart} from "./coverage-start.mjs";
import {resolveNationalityCode} from "./nationality-mapping.mjs";
// Pure mapping from the immutable dossier snapshot. No provider I/O.
// The original nationality is not a verified Skyline option.
const text=(v,max=200)=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=max&&!/[\p{Cc}\p{Cf}]/u.test(v)?v.trim().normalize("NFC"):null;
const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/u.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const id=v=>Number.isSafeInteger(v)&&v>0;
const same=(a,b)=>a?.normalize("NFC").toLocaleUpperCase("tr")===b?.normalize("NFC").toLocaleUpperCase("tr");
const invalid=()=>{throw Error("invalid_immutable_dossier");};
export function mapDossierForLocalPreview(request,geo){
 const s=request?.client_snapshot;
 if(!s||typeof s!=="object"||Array.isArray(s)||!["direct","partner"].includes(request.source))invalid();
 if(![1,2].includes(request.insurance_duration_years)||typeof request.has_kimlik!=="boolean")invalid();
 const firstName=text(s.first_name),lastName=text(s.last_name),originalNationality=text(s.nationality,100);
 const nationality=resolveNationalityCode(originalNationality);
 const gender=s.gender==="male"?"Erkek":s.gender==="female"?"Kadın":null;
 if(!firstName||!lastName||!originalNationality||!gender||!date(s.birth_date))invalid();
 const passport=request.passport_number==null||request.passport_number===""?"":text(request.passport_number,40);
 const kimlik=request.kimlik_number==null||request.kimlik_number===""?"":text(request.kimlik_number,11);
 if(passport===null||kimlik===null||(!passport&&!kimlik)|| (passport&&!/^[A-Za-z0-9]+$/u.test(passport)) || (kimlik&&!/^\d{11}$/u.test(kimlik))||request.has_kimlik!==Boolean(kimlik))invalid();
 const startDate=resolveCoverageStart({hasKimlik:request.has_kimlik,kimlik,kimlikExpirationDate:request.kimlik_expiration_date,startDate:request.insurance_start_date});
 if(s.birth_date>=startDate||(!request.has_kimlik&&request.kimlik_expiration_date))invalid();
 const province=text(geo?.province?.name),district=text(geo?.district?.name),neighborhood=text(geo?.neighborhood?.name);
 if(!province||!district||!neighborhood||!id(s.province_id)||!id(s.district_id)||!id(s.neighborhood_id)||geo.province.id!==s.province_id||geo.district.id!==s.district_id||geo.district.province_id!==s.province_id||geo.neighborhood.id!==s.neighborhood_id||geo.neighborhood.district_id!==s.district_id)invalid();
 for(const [field,value] of [["province_name",province],["district_name",district],["neighborhood_name",neighborhood]]){
  if(s[field]!=null&&(!text(s[field])||!same(text(s[field]),value)))invalid();
 }
 const street=text(s.street,250),building=text(s.building_number,40);
 const apartment=s.apartment_number==null||s.apartment_number===""?"":text(s.apartment_number,40);
 if(!street||!building||apartment===null)invalid();
 return {passport,kimlik:passport?"":kimlik,hasKimlik:request.has_kimlik,kimlikExpirationDate:request.has_kimlik?request.kimlik_expiration_date:"",startDate,durationYears:request.insurance_duration_years,birthDate:s.birth_date,firstName,lastName,gender,originalNationality,nationalityCode:nationality.status==="resolved"?nationality.iso3:"",province,district,address:[neighborhood,street,"No: "+building,...(apartment?["Daire: "+apartment]:[])].join(", ")};
}
export const DOSSIER_KEYS=["passport","kimlik","hasKimlik","kimlikExpirationDate","startDate","durationYears","birthDate","firstName","lastName","gender","originalNationality","nationalityCode","province","district","address"];
export function isLocalDossierPayload(data){
 if(!data||typeof data!=="object"||Object.keys(data).length!==DOSSIER_KEYS.length||!DOSSIER_KEYS.every(k=>Object.hasOwn(data,k)))return false;
 return typeof data.hasKimlik==="boolean"&&[1,2].includes(data.durationYears)&&DOSSIER_KEYS.filter(k=>!["hasKimlik","durationYears"].includes(k)).every(k=>typeof data[k]==="string"&&data[k].length<=600)&&Boolean(data.passport)!==Boolean(data.kimlik)&&date(data.startDate)&&date(data.birthDate)&&(!data.hasKimlik?data.kimlikExpirationDate==="":data.kimlikExpirationDate===data.startDate)&&["Erkek","Kadın"].includes(data.gender)&&["firstName","lastName","originalNationality","province","district","address"].every(k=>Boolean(data[k]));
}
