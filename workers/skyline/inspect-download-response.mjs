import {chromium} from "playwright-core";
import {createInterface} from "node:readline/promises";
import {open} from "node:fs/promises";
import {isHistoryUrl} from "./inspect-history.mjs";
import {attachSkylineSafety} from "./adapter.mjs";
import {observePdfTransfer} from "./download-response-comparison.mjs";
if(process.env.IF_AUTO_AUTHORIZED_PREVIEW!=="1"){console.error("Autorisation de consultation requise. Aucune connexion.");process.exit(1);}
let browser,context,terminal;
async function readFileBytes(download,max){
 const path=await download.path();
 if(!path)throw Error("missing");
 const f=await open(path,"r");
 try{
  const s=await f.stat();
  if(!s.isFile()||s.size<16||s.size>max)throw Error("size");
  const buf=Buffer.alloc(s.size+1);
  let pos=0;while(pos<buf.length){const {bytesRead}=await f.read(buf,pos,buf.length-pos,pos);if(!bytesRead)break;pos+=bytesRead;}
  if(pos!==s.size)throw Error("size_changed");return buf.subarray(0,pos);
 }finally{await f.close();}
}
try{
 browser=await chromium.launch({headless:false,chromiumSandbox:true});
 context=await browser.newContext({acceptDownloads:true,serviceWorkers:"block"});
 context.on("page",attachSkylineSafety);
 const page=await context.newPage();
 await page.goto("https://skylinegroupsigorta.com/login",{waitUntil:"domcontentloaded"});
 if(new URL(page.url()).origin!=="https://skylinegroupsigorta.com")throw Error("origin");
 terminal=createInterface({input:process.stdin,output:process.stdout});
 console.log("Connectez-vous manuellement. Ouvrez Poliçe İşlemleri. Choisissez une police déjà émise, dont la lecture locale du contenu est autorisée. Aucun achat, renouvellement ni modification.");
 if((await terminal.question("Avant de télécharger, tapez COMPARER : ")).trim()!=="COMPARER")throw Error("cancelled");
 const pages=context.pages().filter(p=>!p.isClosed()&&isHistoryUrl(p.url()));
 if(pages.length!==1)throw Error("history_not_unique");
 const observation=observePdfTransfer(pages[0]);
 console.log("Cliquez UNE fois sur İndir. Lorsque le téléchargement est terminé, revenez ici.");
 await terminal.question("Appuyez sur Entrée pour comparer localement, sans transfert externe : ");
 if(!isHistoryUrl(pages[0].url()))throw Error("history_changed");
 console.log(JSON.stringify(await observation.stop(readFileBytes),null,2));
}catch{console.log(JSON.stringify({status:"stopped_or_failed",purchasePerformedByProbe:false,cloudflareContacted:false}));process.exitCode=1;}
finally{terminal?.close();await context?.close().catch(()=>{});await browser?.close().catch(()=>{});}
