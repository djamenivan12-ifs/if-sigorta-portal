import {isFormUrl} from "./inspection-target.mjs";
import {inspectQuoteStructure} from "./supervised-quote.mjs";
import {recheckPreparedDossier} from "./supervised-prepare.mjs";
import {previewWithObservedCredit} from "./observed-credit-preview.mjs";
// Real read-only pre-issuance candidate review. Never click, return a button
// handle, or grant a purchase permit. Server-side reservation remains missing.
const base={mode:"pre_issuance_recheck",purchasePerformed:false,purchaseAuthorized:false,financialInputsVerified:false,eligibilityVerified:false,automaticFinalizationAllowed:false};
const blocked=reason=>({...base,status:"blocked",reason});
export async function recheckIssuanceCandidate(page,{client,preparation,quote,limits,credit},{inspect=inspectQuoteStructure,recheck=recheckPreparedDossier,now=()=>Date.now()}={}){
 try{
  if(!isFormUrl(page.url())||quote?.quotePerformed!==true||quote.purchasePerformed!==false)return blocked("quote_context_invalid");
  const dossier=await recheck(page,client);
  if(dossier.status!=="dossier_rechecked")return {...blocked("dossier_changed_or_unreadable"),dossier};
  const current=await inspect(page);
  const unchanged=["tables","rankedOffers","offerStructure","lowestObservedCents","visibleTableCount"].every(k=>JSON.stringify(current[k])===JSON.stringify(quote[k]));
  if(!unchanged||!isFormUrl(page.url()))return blocked("quote_changed");
  // Check freshness at the end of the potentially slow form re-read.
  const candidate=previewWithObservedCredit(preparation,{...current,quotePerformed:true,purchasePerformed:false},limits,credit,now());
  if(candidate.status!=="candidate_identified")return blocked(candidate.reason??"selection_blocked");
  const structure=current.offerStructure[0];
  const headers=["Şirket","Poliçe Fiyatı","İndirim","Tahsilat","Satın Al"];
  if(JSON.stringify(structure?.headers)!==JSON.stringify(headers))return blocked("purchase_table_layout_unverified");
  const row=structure.rows.find(r=>r.row===candidate.candidate.row);
  const control=row?.columns.filter(c=>c.column===5).flatMap(c=>c.controls.filter(x=>x.tag==="button"&&x.title==="Kredi ile anında kes"&&x.action==="Kredi ile anında kes"&&x.paymentMode==="agency_credit"&&x.disabled===false))??[];
  if(control.length!==1)return blocked("purchase_control_not_unique");
  return {...base,status:"candidate_rechecked_not_authorized",candidate:candidate.candidate,observedBalanceCents:candidate.observedBalanceCents,projectedRemainingCents:candidate.projectedRemainingCents};
 }catch{return blocked("recheck_interrupted");}
}
