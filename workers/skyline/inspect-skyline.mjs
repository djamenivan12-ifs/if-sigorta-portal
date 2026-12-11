import { chromium } from "playwright-core";
import { attachSkylineSafety } from "./adapter.mjs";

if(process.env.IF_AUTO_AUTHORIZED_PREVIEW!=="1"){
 console.error("Authorized manual preview required. No connection attempted.");
 process.exit(1);
}
const origin="https://skylinegroupsigorta.com";
const browser=await chromium.launch({headless:false,chromiumSandbox:true});
try{
 const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
 const page=await context.newPage();
 attachSkylineSafety(page);
 await page.goto(origin+"/login");
 if(new URL(page.url()).origin!==origin)throw Error("Unexpected login origin");
 console.log("Sign in manually in the browser; never enter credentials into chat or the terminal. No session is saved.");
 await page.waitForURL(url=>url.origin===origin&&url.pathname.startsWith("/app/"),{timeout:180000});
 await page.goto(origin+"/app/ysSatinAlma");
 if(new URL(page.url()).origin!==origin||new URL(page.url()).pathname!=="/app/ysSatinAlma")throw Error("Unexpected form page");
 // Static control structure only. Never capture values, full page content, cookies, screenshots or history.
 const fields=await page.locator("input,select,textarea").evaluateAll(elements=>elements.map(e=>{
  const safe=v=>typeof v==="string"&&/^[A-Za-z_][A-Za-z0-9_.:[\]-]{0,100}$/.test(v)?v:null;
  return {tag:e.tagName.toLowerCase(),type:safe(e.getAttribute("type")),id:safe(e.id),name:safe(e.getAttribute("name")),visible:!!e.getClientRects().length};
 }));
 console.log(JSON.stringify({mode:"structure_only",fields},null,2));
} catch {
 console.error("Preview stopped. No automated submission or purchase was attempted.");
 process.exitCode=1;
} finally {await browser.close();}
