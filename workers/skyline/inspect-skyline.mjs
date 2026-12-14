import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {beginPilotJournal,stopPilotAtPreview} from "./pilot-journal.mjs";
import {loadPilotInputs} from "./pilot-preflight.mjs";
import {loadBoundPolicy} from "./pilot-policy-binding.mjs";
import {buildBoundPairReviewTargets,recoverIssuedPolicy} from "./bound-document-review.mjs";
import {supervisedPrepare,recheckPreparedDossier} from "./supervised-prepare.mjs";
import {recheckIssuanceCandidate} from "./pre-issuance-recheck.mjs";
import { requestSupervisedQuote,inspectQuoteStructure } from "./supervised-quote.mjs";
import { previewWithObservedCredit } from "./observed-credit-preview.mjs";
import { simulateSelection } from "./simulate-selection.mjs";
import { previewHistoryMatch } from "./history-match.mjs";
import { downloadPolicyPreview } from "./history-download.mjs";
import { previewPolicyPair } from "./policy-pair.mjs";
import { inspectPolicyHistory,isHistoryUrl } from "./inspect-history.mjs";
import { inspectAvailableCredit,isCreditDashboard } from "./inspect-credit.mjs";
import {inspectDebitHistory,isDebitInspectionRoute} from "./inspect-debit-history.mjs";
import {captureReport,compareVisibleReports,isReportsUrl} from "./live-report-preview.mjs";
import { createInterface } from "node:readline/promises";
import { attachSkylineSafety } from "./adapter.mjs";
import { isFormUrl,classifyPages } from "./inspection-target.mjs";
import { describeControls } from "./inspect-controls.mjs";
import { inspectSkylineNationalityOptions } from "./skyline-nationality-options.mjs";
import { prepareNextStagingDossierOnSkyline, isStagingDossierClientConfigValid, STAGING_PREVIEW_HOST } from "./staging-dossier-preview.mjs";
import { observeLookupShape } from "./lookup-trigger.mjs";
import { classifyLookupTransition } from "./lookup-state.mjs";
import { observeLookupNetwork,createSocketObserver } from "./lookup-network.mjs";

if(process.env.IF_AUTO_AUTHORIZED_PREVIEW!=="1"){
 console.error("Autorisation de consultation requise. Aucune connexion.");
 process.exit(1);
}
const origin="https://skylinegroupsigorta.com";
const stagingDossierMode=process.argv.includes("--staging-dossier");
let stagingDossierConfig=null;
let browser,terminal,socketObserver,pilotJournal,pilotInputs,boundPolicy,reportInputs,stage="browser";
try{
 if(stagingDossierMode){
  const allowedFlags=new Set(["--staging-dossier","--prepare","--quote"]);
  if(!process.argv.includes("--prepare")||process.argv.some(flag=>flag.startsWith("--")&&!allowedFlags.has(flag)))throw Error("invalid_staging_dossier_mode");
  stagingDossierConfig={
   baseUrl:process.env.IF_AUTO_STAGING_BASE_URL?.trim()||`https://${STAGING_PREVIEW_HOST}`,
   allowedHost:STAGING_PREVIEW_HOST,
   secret:process.env.IF_AUTO_STAGING_WORKER_SECRET?.trim(),
   vercelBypass:process.env.IF_AUTO_STAGING_VERCEL_BYPASS?.trim(),
  };
  if(!isStagingDossierClientConfigValid(stagingDossierConfig))throw Error("staging_dossier_configuration_blocked");
 }
 if(process.argv.includes("--pilot-preview")){
  stage="pilot_journal";
  if(!["--prepare","--quote","--observed-credit"].every(x=>process.argv.includes(x))||process.argv.includes("--history")||process.argv.includes("--credit")||process.argv.includes("--download"))throw Error("invalid_pilot_mode");
  stage="pilot_preflight";
  pilotInputs=await loadPilotInputs();
  if(pilotInputs.report.status!=="inputs_valid"){console.log(JSON.stringify(pilotInputs.report));throw Error("pilot_preflight_blocked");}
  stage="pilot_journal";
  pilotJournal=await beginPilotJournal(fileURLToPath(new URL("./pilot-state.local/",import.meta.url)));
 }
 if(process.argv.includes("--history")&&process.argv.includes("--download")){
  stage="policy_dossier_binding";
  const bound=await loadBoundPolicy({pair:process.argv.includes("--pair")});
  console.log(JSON.stringify(bound.report,null,2));
  if(!bound.config)throw Error("policy_dossier_binding_blocked");
  boundPolicy=process.argv.includes("--pair")?buildBoundPairReviewTargets(bound.client,bound.config):bound.config;
  if(!boundPolicy)throw Error("bound_document_target_invalid");
 }
 if(process.argv.includes("--reports-review")){
  stage="report_dossier_binding";
  reportInputs=await loadBoundPolicy();
  if(!reportInputs.config){console.log(JSON.stringify(reportInputs.report));throw Error("report_dossier_binding_blocked");}
 }
 const chromiumExecutablePath=process.env.IF_AUTO_CHROMIUM_EXECUTABLE?.trim();
 browser=await chromium.launch({
  headless:false,
  chromiumSandbox:true,
  ...(chromiumExecutablePath?{executablePath:chromiumExecutablePath}:{})
 });
 const context=await browser.newContext({acceptDownloads:(process.argv.includes("--history")&&process.argv.includes("--download"))||process.argv.includes("--recover-issued"),serviceWorkers:"block"});
 context.on("page",attachSkylineSafety);
 if(process.argv.includes("--network"))socketObserver=createSocketObserver(context);
 const page=await context.newPage();
 stage="login_page";
 await page.goto(origin+"/login");
 if(new URL(page.url()).origin!==origin)throw Error("origin");
 terminal=createInterface({input:process.stdin,output:process.stdout});
 if(process.argv.includes("--history")){
  stage="policy_history_structure";
  console.log("Connectez-vous manuellement et ouvrez Poliçe İşlemleri. Affichez une police déjà émise que vous êtes autorisé à consulter. Ne cliquez sur aucun téléchargement, renouvellement ou annulation.");
  await terminal.question("Lorsque le tableau des polices est visible, appuyez sur Entrée. ");
  const histories=context.pages().filter(p=>!p.isClosed()&&isHistoryUrl(p.url()));
  if(histories.length!==1)console.log(JSON.stringify({status:"history_missing_or_ambiguous",downloadPerformed:false,purchasePerformed:false},null,2));
  else if(process.argv.includes("--pair")){
   stage="policy_history_pair";
   const config=boundPolicy??JSON.parse(await readFile(new URL("./policy-pair.local.json",import.meta.url),"utf8"));
   console.log(JSON.stringify(await previewPolicyPair(histories[0],config,async prompt=>(await terminal.question(prompt)).trim()),null,2));
  }else if(process.argv.includes("--match")){
   stage="policy_history_match";
   const target=boundPolicy??JSON.parse(await readFile(new URL("./policy.local.json",import.meta.url),"utf8"));
   if(process.argv.includes("--download")){
    stage="policy_history_download";
    console.log(JSON.stringify(await downloadPolicyPreview(histories[0],target,async prompt=>(await terminal.question(prompt)).trim()),null,2));
   }else console.log(JSON.stringify(await previewHistoryMatch(histories[0],target),null,2));
  }else console.log(JSON.stringify(await inspectPolicyHistory(histories[0]),null,2));
  await terminal.question("Inspection terminée. Appuyez sur Entrée pour fermer le navigateur. ");
 }else if(process.argv.includes("--reports-review")){
  stage="reports_read_only";
  console.log("Connectez-vous. Ouvrez Raporlar > Kredi Ekstresi, avec la période incluant le débit et le mouvement précédent. Aucun achat ou demande de crédit.");
  await terminal.question("Quand le relevé est affiché, appuyez sur Entrée. ");
  const views=()=>context.pages().filter(p=>!p.isClosed()&&isReportsUrl(p.url()));
  const first=views();
  const credit=first.length===1?await captureReport(first[0],"credit"):{status:"ambiguous"};
  if(credit.status!=="observed")console.log(JSON.stringify({status:"blocked",reason:"credit_report_layout",purchasePerformed:false}));
  else{
   await terminal.question("Dans le même onglet, ouvrez Poliçe Raporu, avec toutes les polices de la période (sans filtre client). Appuyez sur Entrée. ");
   const second=views();
   const policy=second.length===1&&second[0]===first[0]?await captureReport(second[0],"policy"):{status:"ambiguous"};
   const correlation=compareVisibleReports(credit,policy,{client:reportInputs.client,target:reportInputs.config,limits:reportInputs.limits});
   console.log(JSON.stringify(correlation,null,2));
   if(process.argv.includes("--recover-issued")&&correlation.status==="visible_correlation_pending_independent_review"){
    stage="issued_policy_recovery";
    await terminal.question("Ouvrez maintenant Poliçe İşlemleri et affichez la police déjà émise. Aucun achat. Appuyez sur Entrée. ");
    const histories=context.pages().filter(p=>!p.isClosed()&&isHistoryUrl(p.url()));
    if(histories.length!==1)console.log(JSON.stringify({status:"blocked",reason:"history_missing_or_ambiguous",purchasePerformed:false}));
    else console.log(JSON.stringify(await recoverIssuedPolicy(histories[0],reportInputs,correlation,async prompt=>(await terminal.question(prompt)).trim()),null,2));
   }
  }
  await terminal.question("Lecture seule terminée. Appuyez sur Entrée pour fermer le navigateur. ");
 }else if(process.argv.includes("--debit-history")){
  stage="debit_history_structure";
  console.log("Connectez-vous manuellement. Si Skyline propose un historique des mouvements de crédit ou du compte, ouvrez-le en lecture seule. Sinon restez sur Ana Sayfa. Aucun achat, paiement ou demande de crédit.");
  await terminal.question("Fermez les autres onglets Skyline. Lorsque la page à inspecter est visible, appuyez sur Entrée. ");
  const views=context.pages().filter(p=>!p.isClosed()&&isDebitInspectionRoute(p.url()));
  console.log(JSON.stringify(views.length===1?await inspectDebitHistory(views[0]):{status:"page_missing_or_ambiguous",debitVerified:false,purchasePerformed:false},null,2));
  await terminal.question("Lecture seule terminée. Appuyez sur Entrée pour fermer le navigateur. ");
 }else if(process.argv.includes("--credit")){
  stage="credit_dashboard";
  console.log("Connectez-vous manuellement et restez sur Ana Sayfa. Ne remplissez rien et ne cliquez pas sur Gönder.");
  await terminal.question("Lorsque Kredi Bilgileri est visible et le solde chargé, appuyez sur Entrée. ");
  const dashboards=context.pages().filter(p=>!p.isClosed()&&isCreditDashboard(p.url()));
  if(dashboards.length!==1)console.log(JSON.stringify({status:"dashboard_missing_or_ambiguous",balanceCents:null,creditRequestPerformed:false},null,2));
  else console.log(JSON.stringify(await inspectAvailableCredit(dashboards[0]),null,2));
  await terminal.question("Lecture seule terminée. Appuyez sur Entrée pour fermer le navigateur. ");
 }else{
 console.log("Connectez-vous manuellement. Ouvrez Yabancı Sağlık > Yeni Poliçe. Ne remplissez aucun champ.");
 stage="manual_selection";
 for(;;){
  const inspectionPrompt = stagingDossierMode
   ? "Ouvrez Uyruğu sans choisir d’option, puis revenez ici et appuyez sur Entrée. Ne remplissez aucun champ. IF AUTO ne réclamera qu’un dossier de staging confirmé comme payé. "
   : process.argv.includes("--nationality-options")
   ? "Lorsque le formulaire est visible, cliquez sur le champ Uyruk/Uyruğu pour ouvrir la liste sans choisir d’option. Revenez ici et appuyez sur Entrée. Ne remplissez aucun autre champ. "
   : "Lorsque le formulaire est visible, revenez ici et appuyez sur Entrée (Ctrl+C pour arrêter). ";
  await terminal.question(inspectionPrompt);
  if(!browser.isConnected())throw Error("closed");
  const pages=context.pages().filter(p=>!p.isClosed());
  const status=classifyPages(pages.map(p=>p.url()));
  if(status!=="form_ready"){
   console.log("Diagnostic : "+status+" — ouvrez un seul onglet Yeni Poliçe sur Skyline, puis réessayez.");
   continue;
  }
  const target=pages.find(p=>isFormUrl(p.url()));
  stage="form_controls";
  await target.locator("input:visible,select:visible,textarea:visible").first().waitFor({timeout:15000});
  if(!isFormUrl(target.url()))throw Error("navigation");
  const fields=await target.locator("input,select,textarea,[role=combobox]").evaluateAll(describeControls);
  if(!isFormUrl(target.url()))throw Error("navigation");
  if(process.argv.includes("--nationality-options")){
   stage="nationality_options_read_only";
   const interactionShapes=await target.locator("button[aria-haspopup],button[aria-expanded],[role=button][aria-haspopup],[role=button][aria-expanded]").evaluateAll(describeControls);
   const nationalityOptions=await inspectSkylineNationalityOptions(target);
   console.log(JSON.stringify({nationalityOptions,controlShapes:fields,interactionShapes},null,2));
   await terminal.question("Inspection en lecture seule terminée. Aucun champ rempli et aucun formulaire envoyé. Appuyez sur Entrée pour fermer le navigateur. ");
  }else if(process.argv.includes("--prepare")){
   stage="supervised_prepare";
   const ask=async prompt=>(await terminal.question(prompt)).trim();
   let client,report;
   if(stagingDossierMode){
    const staged=await prepareNextStagingDossierOnSkyline(target,stagingDossierConfig,{
     ask,
     progress:(field,status)=>{stage="supervised_prepare/"+field;console.log("[IF AUTO] "+field+" : "+status);},
     widgetReport:(field,info)=>console.log("[WIDGET] "+JSON.stringify({field,...info})),
    });
    console.log(JSON.stringify(staged.report,null,2));
    if(staged.report.status!=="prepared_for_operator_review"){
     stage="staging_dossier/"+staged.report.status;
     await terminal.question("Aucune autre action effectuée. Si une réservation est indiquée, laissez-la en examen manuel. Appuyez sur Entrée pour fermer. ");
     break;
    }
    client=staged.client;
    report=staged.preparation;
   }else{
    client=pilotInputs?.client??JSON.parse(await readFile(new URL("./client.local.json",import.meta.url),"utf8"));
    report=await supervisedPrepare(target,client,ask,(field,status)=>{stage="supervised_prepare/"+field;console.log("[IF AUTO] "+field+" : "+status);},(field,info)=>console.log("[WIDGET] "+JSON.stringify({field,...info})));
   }
   console.log(JSON.stringify(report,null,2));
   if(pilotJournal){if(report.startDateVerified!==true||report.endDateVerified!==true)throw Error("pilot_form_unverified");await pilotJournal.advance("form_verified");}
   if(process.argv.includes("--quote")){
    stage="supervised_prepare/quote_preview";
    if(pilotJournal){
     const checkBeforeQuote=await recheckPreparedDossier(target,client);
     console.log(JSON.stringify({checkBeforeQuote},null,2));
     if(checkBeforeQuote.status!=="dossier_rechecked")throw Error("pilot_dossier_changed");
    }
    const quotes=await requestSupervisedQuote(target,report,async prompt=>(await terminal.question(prompt)).trim());
    console.log(JSON.stringify(quotes,null,2));
    if(pilotJournal){if(quotes.quotePerformed!==true||quotes.purchasePerformed!==false)throw Error("pilot_quote_unverified");await pilotJournal.advance("quote_verified");}
    if(process.argv.includes("--observed-credit")&&quotes.quotePerformed){
     stage="supervised_prepare/observed_credit";
     const limits=pilotInputs?.limits??JSON.parse(await readFile(new URL("./selection.local.json",import.meta.url),"utf8"));
     const dashboard=await context.newPage();
     await dashboard.goto(origin+"/",{waitUntil:"domcontentloaded"});
     if(!isCreditDashboard(dashboard.url()))throw Error("Dashboard navigation changed");
     if(await terminal.question("Dans le nouvel onglet Ana Sayfa, vérifiez que Mevcut krediniz est chargé. Tapez OK sans toucher au formulaire de crédit. ")!=="OK")throw Error("Cancelled");
     const credit=await inspectAvailableCredit(dashboard);
     console.log(JSON.stringify({creditObservation:credit},null,2));
     // Re-read the original quote, without another quote request or purchase click.
     const current=await inspectQuoteStructure(target);
     const unchanged=JSON.stringify(current.tables)===JSON.stringify(quotes.tables)&&JSON.stringify(current.rankedOffers)===JSON.stringify(quotes.rankedOffers)&&JSON.stringify(current.offerStructure)===JSON.stringify(quotes.offerStructure);
     const preview=unchanged?previewWithObservedCredit(report,quotes,limits,credit):{mode:"observed_credit_preview",status:"blocked",reason:"quote_changed",purchasePerformed:false,financialInputsVerified:false,eligibilityVerified:false};
     console.log(JSON.stringify({observedCreditPreview:preview},null,2));
     if(pilotJournal){
      const finalRecheck=await recheckIssuanceCandidate(target,{client,preparation:report,quote:quotes,limits,credit});
      console.log(JSON.stringify({finalRecheck},null,2));
      const safePreview=finalRecheck.status==="candidate_rechecked_not_authorized"?preview:{...preview,status:"blocked",reason:finalRecheck.reason};
      console.log(JSON.stringify(await stopPilotAtPreview(pilotJournal,report,quotes,safePreview),null,2));
     }
    }else if(process.argv.includes("--simulate")&&quotes.quotePerformed){
     stage="supervised_prepare/selection_simulation";
     const limits=JSON.parse(await readFile(new URL("./selection.local.json",import.meta.url),"utf8"));
     console.log(JSON.stringify({selectionSimulation:simulateSelection(report,quotes,limits)},null,2));
    }
    await terminal.question("Ne cliquez sur aucun achat. Appuyez sur Entrée pour fermer le navigateur. ");
   }else await terminal.question("Contrôlez le formulaire sans demander de devis. Appuyez sur Entrée pour fermer le navigateur. ");
  }else if(process.argv.includes("--lookup")){
   const before=await observeLookupShape(target);
   const newClient=process.argv.includes("--new-client");
   console.log(newClient?"Utilisez uniquement le passeport d’un nouveau dossier de test autorisé, non enregistré dans Skyline. Quittez le champ et observez tout message ou indicateur de chargement. Ne demandez aucun devis.":"Dans le navigateur, utilisez un dossier de test autorisé déjà enregistré. Saisissez le passeport puis cliquez dans un autre champ. Ne demandez aucun devis.");
   const monitor=process.argv.includes("--network")?observeLookupNetwork(target):null;
   socketObserver?.start(target);
   try{
    await terminal.question("Une fois la recherche terminée, revenez ici et appuyez sur Entrée. ");
    const after=await observeLookupShape(target);
    const network=monitor?.stop();
    const sockets=socketObserver?.stop();
    console.log(JSON.stringify({mode:"lookup_observation",scenario:newClient?"new_client":"existing_client",classification:classifyLookupTransition(before,after),before,after,...(network?{network,sockets}:{})},null,2));
   }finally{monitor?.stop();socketObserver?.stop();}
  }else console.log(JSON.stringify({mode:"structure_only_v2",fields},null,2));
  break;
 }
 }
}catch(error){
 if(pilotJournal){try{await pilotJournal.advance("blocked");}catch{}}
 console.error("Inspection arrêtée. Étape : "+stage+" ; diagnostic : "+(error?.name==="TimeoutError"?"timeout":"interrupted_or_unavailable")+". Aucun achat tenté.");
 process.exitCode=1;
 if(process.argv.includes("--prepare")&&stage.startsWith("supervised_prepare")&&terminal&&browser?.isConnected()){
  try{await terminal.question("Le traitement est arrêté. Examinez le formulaire sans demander de devis ni acheter. Appuyez sur Entrée pour fermer le navigateur. ");}catch{}
 }
}finally{
 socketObserver?.dispose();
 terminal?.close();
 await browser?.close();
}
