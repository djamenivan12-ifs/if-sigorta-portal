// Closed rehearsal, fixed synthetic dossier only. No network, credentials,
// operational queue, purchase callback, upload or notification capability.
import {runLoginFixture} from "./cloudflare-login-fixture.mjs";
import {simulateReservedDossierQuote} from "./simulate-dossier-quote.mjs";
import {PROTOCOL} from "./worker-status-contract.mjs";
import {planRecovery} from "./runtime-recovery.mjs";
const fixed={passport:"FIXTURE123",kimlik:"",hasKimlik:false,kimlikExpirationDate:"",startDate:"2027-01-01",durationYears:1,birthDate:"2000-01-01",firstName:"TEST",lastName:"EXEMPLE",gender:"Erkek",originalNationality:"CG",nationalityCode:"COG",province:"TEST PROVINCE",district:"TEST DISTRICT",address:"TEST ADDRESS"};
const response=duration=>({protocol:PROTOCOL,mode:"local_test_dossier",providerMappingVerified:false,canPurchase:false,canUpload:false,dossier:{...fixed,durationYears:duration}});
const base={syntheticOnly:true,providerContacted:false,purchasePerformed:false,creditRequestPerformed:false,claimPerformed:false,uploaded:false,notificationSent:false,automaticRetryAllowed:false,canPurchase:false,canUpload:false};
export async function rehearsePreparation({mode,scenario,binding,launch,consumePermit}={}){
 let loginVerified=false,browserClosed=false;
 const result=(status,reason,extra={})=>({...base,status,reason,loginVerified,browserClosed,...extra});
 if(mode!=="synthetic-only"||!["new-one-year","existing-two-year"].includes(scenario))return result("blocked","configuration_closed");
 // The existing fixture owns launch, isolated request interception and cleanup.
 const login=await runLoginFixture({binding,launch,consumePermit});
 browserClosed=login.browserClosed===true;
 loginVerified=login.status==="passed"&&login.authenticated===true&&browserClosed&&login.fixturePosts===1&&login.providerContacted===false&&login.purchasePerformed===false;
 if(!loginVerified)return result("blocked","synthetic_login_unverified",{manualReviewRequired:true});
 const recovery=planRecovery({phase:"reserved",session:"authenticated",incident:"none",gatesVerified:true,revisionMatches:true});
 if(recovery.action!=="preview_next_step"||recovery.purchaseAuthorized!==false)return result("blocked","recovery_policy_refused");
 const duration=scenario==="new-one-year"?1:2;
 // This is a memory-only quote rehearsal after closing the browser, not a
 // same-tab provider form or an actual reserved dossier.
 try{
  const quote=await simulateReservedDossierQuote(response(duration),{scenario:duration===1?"new":"existing"});
  if(quote.status!=="synthetic_quote_candidate"||quote.durationYears!==duration||quote.coverageVerifiedInFixture!==true||quote.identityFieldsPreserved!==true||quote.originalNationalityPreserved!==true||quote.addressAndPeriodWritten!==true||quote.quoteCount!==1||quote.providerContacted!==false||quote.purchasePerformed!==false||quote.financialInputsVerified!==false)return result("blocked","synthetic_quote_unverified",{manualReviewRequired:true});
  return result("passed","stopped_before_purchase",{durationYears:duration,lookupMode:quote.lookupMode,fixtureQuoteVerified:true,financialInputsVerified:false,providerMappingVerified:false,sameTabFormVerified:false});
 }catch{return result("blocked","synthetic_quote_unavailable",{manualReviewRequired:true});}
}
