import { readFile } from "node:fs/promises";
import { preferredIdentity } from "./client-profile.mjs";
import { resolveCoverageStart } from "./coverage-start.mjs";
import { selectQuote, matchPolicies, skylineNationality } from "./rules.mjs";

// Playwright Page is supplied by a separately hosted, authorized test harness.
// This adapter has NO purchase action and always dismisses browser dialogs.
const ORIGIN = "https://skylinegroupsigorta.com";
const fields = ["passport","kimlik","birthDate","firstName","lastName","gender","nationality","startDate","duration","province","district","address"];
async function unique(locator) {
  await locator.waitFor({state:"visible",timeout:10000});
  if (await locator.count() !== 1) throw Error("Ambiguous Skyline locator");
  return locator;
}
function checkOrigin(page) {
  if (new URL(page.url()).origin !== ORIGIN) throw Error("Unexpected Skyline origin");
}
async function fillField(page, config, value) {
  if (!config?.selector || !["fill","select","autocomplete"].includes(config.kind)) throw Error("Unverified field locator");
  checkOrigin(page);
  const input = await unique(page.locator(config.selector));
  checkOrigin(page);
  if (config.kind==="select") await input.selectOption({label:value});
  else {
    await input.fill(value);
    if (config.kind==="autocomplete") {
      if (!config.optionSelector) throw Error("Unverified autocomplete locator");
      const option=await unique(page.locator(config.optionSelector).getByText(value,{exact:true}));
      checkOrigin(page);
      await option.click();
    }
  }
}
export function attachSkylineSafety(page) {
  page.on("dialog", dialog => { void dialog.dismiss().catch(()=>{}); });
  page.setDefaultTimeout(10000);
}
export async function loginForAuthorizedTest(page, selectors, credentials) {
  if (!credentials?.username || !credentials?.password) throw Error("Missing Skyline credentials");
  attachSkylineSafety(page);
  await page.goto(ORIGIN+"/login");
  checkOrigin(page);
  await fillField(page,{selector:selectors.username,kind:"fill"},credentials.username);
  await fillField(page,{selector:selectors.password,kind:"fill"},credentials.password);
  const loginButton=await unique(page.getByRole("button",{name:"Giriş Yap",exact:true}));
  checkOrigin(page);
  await loginButton.click();
  await unique(page.locator(selectors.authenticatedMarker));
  checkOrigin(page);
}
export async function previewQuote(page, selectors, client, rules) {
  if (!client || ![1,2].includes(client.durationYears) || !client.birthDate || !client.firstName || !client.lastName ||
      !(client.passport || client.kimlik) || !client.province || !client.district || !client.address || !client.gender) throw Error("Incomplete client dossier");
  const chosen=preferredIdentity(client);
  const startDate=resolveCoverageStart(client);
  const mapped = skylineNationality(client.nationality,rules.nationalityOptions,rules.congoMappingAuthorized);
  // A Congo-Brazzaville mapping may only be used in a quote preview with documented approval;
  // issuance will require contract identity verification and a separate implementation.
  const data={...client,startDate,nationality:mapped.selection,duration:client.durationYears+" yıl",passport:chosen.field==="passport"?chosen.value:"",kimlik:chosen.field==="kimlik"?chosen.value:""};
  await page.goto(ORIGIN+"/app/ysSatinAlma");
  checkOrigin(page);
  for(const field of fields) {
    // Only one identity input is active; do not touch an inactive/hidden alternative.
    if ((field==="passport"||field==="kimlik")&&!data[field]) continue;
    await fillField(page,selectors.fields[field],data[field]);
  }
  const quoteButton=await unique(page.getByRole("button",{name:"Fiyatları gör",exact:true}));
  checkOrigin(page);
  await quoteButton.click();
  await unique(page.locator(selectors.quoteTable));
  checkOrigin(page);
  const rows = await page.locator(selectors.quoteRows).evaluateAll((elements,s)=>elements.map(el=>{
    const cell=k=>el.querySelector(s[k]);
    return {id:cell("product")?.getAttribute(s.productIdAttribute)||"",
      product:cell("product")?.getAttribute(s.productNameAttribute)||cell("product")?.textContent?.trim()||"",
      tahsilat:cell("tahsilat")?.innerText||"",available:!!cell("available")};
  }),selectors.quoteCells);
  const offer=selectQuote(rows,rules.approvedProducts,rules.maxCents,rules.balanceCents);
  return {mode:"preview_only",offer,nationality:mapped,purchasePerformed:false};
}
export async function recoverExistingPolicies(page, selectors, expected) {
  await page.goto(ORIGIN+"/app/policeIslemleri");
  checkOrigin(page);
  await unique(page.locator(selectors.historyTable));
  checkOrigin(page);
  const rows=await page.locator(selectors.historyRows).evaluateAll((elements,s)=>elements.map((el,index)=>{
    const cell=k=>el.querySelector(s[k])?.innerText?.trim()||"";
    return {index,policyNumber:cell("policyNumber"),fullName:cell("fullName"),start:cell("start"),status:cell("status")};
  }),selectors.historyCells);
  const matched=matchPolicies(rows,expected);
  const files=[];
  for (const item of matched) {
    // Recheck the row immediately before the click; history can reorder.
    const row=page.locator(selectors.historyRows).nth(item.index);
    for(const key of ["policyNumber","fullName","start","status"]) {
      if ((await row.locator(selectors.historyCells[key]).innerText()).trim()!==item[key]) throw Error("History changed");
    }
    const button=await unique(row.locator(selectors.downloadButton));
    checkOrigin(page);
    const [download]=await Promise.all([page.waitForEvent("download",{timeout:15000}),button.click()]);
    const path=await download.path();
    if(!path) throw Error("Download failed");
    const pdf=await readFile(path);
    if(pdf.length>10485760||pdf.subarray(0,5).toString()!=="%PDF-") throw Error("Invalid policy PDF");
    files.push({year:item.year,policyNumber:item.policyNumber,pdf});
  }
  return files;
}
