// Test-only financial review. The real SQL reservation remains the authoritative
// transaction; a favorable simulation never authorizes a provider click.
const cents=(v,positive=false)=>Number.isSafeInteger(v)&&v>=(positive?1:0)&&v<=999999999999;
const blocked=reason=>({status:"blocked",reason,purchasePerformed:false,authorizationGranted:false});
export function reviewSyntheticFinancialIntent(quote,account,now=Date.now()){
 if(quote?.environment!=="synthetic_provider_memory"||quote.status!=="synthetic_quote_candidate"||quote.purchasePerformed!==false||quote.providerContacted!==false||quote.financialInputsVerified!==false||quote.coverageVerifiedInFixture!==true)return blocked("invalid_simulation_quote");
 if(account?.environment!=="isolated_accounting_fixture"||account.companyCode!=="skyline"||![1,2].includes(account.durationYears)||quote.durationYears!==account.durationYears||!Number.isSafeInteger(account.age)||account.age<0||account.age>120)return blocked("invalid_accounting_context");
 const q=quote.candidate;
 if(!q||q.paymentMode!=="agency_credit"||typeof q.company!=="string"||typeof q.product!=="string"||!cents(q.cents,true))return blocked("invalid_offer");
 // The server-side fixture owns this limit and allowlist; never derive them
 // from the worker's suggested maximum or its simulated balance.
 if(!Array.isArray(account.approvedProducts)||!account.approvedProducts.some(p=>p.company===q.company&&p.product===q.product))return blocked("unapproved_product");
 if(!cents(account.rateCents,true)||!cents(account.clientPriceCents,true)||!cents(account.confirmedPaymentCents,true)||!cents(account.capCents,true)||!cents(account.ledgerCents)||!cents(account.providerCreditCents))return blocked("invalid_money");
 if(!Number.isFinite(now)||![account.quoteObservedAt,account.creditObservedAt].every(v=>{const t=Date.parse(v);return Number.isFinite(t)&&t<=now&&now-t<=30000;}))return blocked("stale_observation");
 if(account.clientPriceCents!==account.confirmedPaymentCents)return blocked("payment_amount_mismatch");
 if(q.cents!==account.rateCents)return blocked("configured_rate_mismatch");
 if(q.cents>account.clientPriceCents)return blocked("negative_gross_margin");
 if(q.cents>account.capCents)return blocked("server_cap_exceeded");
 if(q.cents>account.providerCreditCents)return blocked("provider_credit_insufficient");
 if(q.cents>account.ledgerCents)return blocked("ledger_credit_insufficient");
 if(account.unresolvedIntent!==false)return blocked("unresolved_purchase_intent");
 return {status:"synthetic_intent_ready",companyCode:"skyline",costCents:q.cents,grossMarginCents:account.clientPriceCents-q.cents,projectedProviderCreditCents:account.providerCreditCents-q.cents,projectedLedgerCreditCents:account.ledgerCents-q.cents,capCents:account.capCents,quoteObservedAt:account.quoteObservedAt,purchasePerformed:false,authorizationGranted:false};
}
