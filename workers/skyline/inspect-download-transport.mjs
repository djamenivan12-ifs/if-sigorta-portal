import {chromium} from "playwright-core";
import {createInterface} from "node:readline/promises";
import {isHistoryUrl} from "./inspect-history.mjs";
import {attachSkylineSafety} from "./adapter.mjs";
import {createDownloadObservation} from "./download-transport-observer.mjs";
if(process.env.IF_AUTO_AUTHORIZED_PREVIEW!=="1"){console.error("Autorisation de consultation requise. Aucune connexion.");process.exit(1);}
let browser,terminal,context,observer;
try{
 browser=await chromium.launch({headless:false,chromiumSandbox:true});
 context=await browser.newContext({acceptDownloads:true,serviceWorkers:"block"});
 context.on("page",attachSkylineSafety);
 const page=await context.newPage();
 await page.goto("https://skylinegroupsigorta.com/login",{waitUntil:"domcontentloaded"});
 if(new URL(page.url()).origin!=="https://skylinegroupsigorta.com")throw Error("unexpected_origin");
 terminal=createInterface({input:process.stdin,output:process.stdout});
 console.log("Connectez-vous manuellement. Ouvrez Poliçe İşlemleri et choisissez une police DÉJÀ ÉMISE que vous êtes autorisé à télécharger. Ne cliquez pas encore.");
 if((await terminal.question("Quand le tableau est prêt, tapez OBSERVER : ")).trim()!=="OBSERVER")throw Error("cancelled");
 if(context.pages().filter(p=>!p.isClosed()&&isHistoryUrl(p.url())).length!==1)throw Error("history_not_unique");
 observer=createDownloadObservation(context);
 console.log("Cliquez UNE SEULE FOIS sur İndir pour cette police existante. Aucun achat, renouvellement ni modification.");
 await terminal.question("Quand le téléchargement est terminé, revenez ici et appuyez sur Entrée. ");
 const report=await observer.stop();observer=null;
 console.log(JSON.stringify(report,null,2));
}catch{console.log(JSON.stringify({status:"stopped_or_failed",purchasePerformedByProbe:false}));process.exitCode=1;}
finally{if(observer)await observer.stop().catch(()=>{});terminal?.close();await context?.close().catch(()=>{});await browser?.close().catch(()=>{});}
