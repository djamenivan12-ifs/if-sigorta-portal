// Pure local simulation. No browser actions, no real credit lookup, no purchase authorization.
export function simulateSelection(preparation,quote,limits){
 const blocked=(reason)=>({mode:"simulation",status:"blocked",reason,candidate:null,purchasePerformed:false,financialInputsVerified:false});
 if(!preparation?.startDateVerified||!preparation?.endDateVerified||!quote?.quotePerformed||quote.purchasePerformed!==false)return blocked("unverified_quote_or_period");
 if(!limits||limits.mode!=="simulation"||!Number.isSafeInteger(limits.maxCents)||limits.maxCents<=0||!Number.isSafeInteger(limits.balanceCents)||limits.balanceCents<0||!Array.isArray(limits.approvedProducts)||!limits.approvedProducts.length)return blocked("invalid_simulation_limits");
 const keys=new Set();
 for(const p of limits.approvedProducts){
  if(!p||typeof p.company!=="string"||!p.company||typeof p.product!=="string"||!p.product)return blocked("invalid_product_list");
  const key=JSON.stringify([p.company,p.product]);
  if(keys.has(key))return blocked("duplicate_product");
  keys.add(key);
 }
 const rows=quote.rankedOffers;
 if(quote.tables?.length!==1||quote.offerStructure?.length!==1||quote.offerStructure[0].truncated||!Number.isSafeInteger(quote.lowestObservedCents)||!Array.isArray(rows)||!rows.length||rows.length!==quote.tables[0].rowCount)return blocked("incomplete_quote");
 const seen=new Set(), prices=new Map(quote.tables[0].rows.map(r=>[r.row,r]));
 for(const r of rows){
  if(!Number.isSafeInteger(r.row)||r.row<1||seen.has(r.row)||!Number.isSafeInteger(r.cents)||r.cents<=0||!prices.get(r.row)?.valid||prices.get(r.row).cents!==r.cents)return blocked("ambiguous_quote");
  seen.add(r.row);
 }
 if(Math.min(...rows.map(r=>r.cents))!==quote.lowestObservedCents)return blocked("inconsistent_minimum");
 const allowed=rows.filter(r=>keys.has(JSON.stringify([r.company,r.product]))&&r.recognizedPurchaseControls===1).sort((a,b)=>a.cents-b.cents||a.row-b.row);
 if(!allowed.length)return blocked("no_recognized_approved_product");
 const best=allowed[0];
 // Unknown cheaper/equal offers could change the ranking: never silently skip them.
 if(rows.some(r=>r.cents<=best.cents&&(!r.company||!r.product||!Number.isSafeInteger(r.recognizedPurchaseControls)||r.recognizedPurchaseControls>1)))return blocked("unresolved_competitive_offer");
 if(allowed.filter(r=>r.cents===best.cents).length>1)return blocked("equal_price_requires_review");
 if(rows.filter(r=>r.company===best.company&&r.product===best.product).length!==1)return blocked("ambiguous_product_rows");
 if(best.cents>limits.maxCents)return blocked("simulated_cost_limit");
 if(best.cents>limits.balanceCents)return blocked("simulated_insufficient_credit");
 return {mode:"simulation",status:"candidate_identified",candidate:{row:best.row,company:best.company,product:best.product,cents:best.cents,paymentMode:"agency_credit"},purchasePerformed:false,financialInputsVerified:false,eligibilityVerified:false};
}
