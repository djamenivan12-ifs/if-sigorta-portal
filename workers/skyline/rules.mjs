// Amounts are integer kuruş. Never compare formatted money or the official premium.
export function parseTahsilat(value) {
  const line = String(value ?? "").trim().split(/\r?\n/)[0].trim();
  const match = /^([0-9.,]+)\s*(?:₺|TL|TRY)$/i.exec(line);
  if (!match) throw Error("Invalid Skyline amount");
  let n = match[1];
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(n)) n = n.replaceAll(".", "").replace(",", ".");
  else if (/^\d+(?:[.,]\d{1,2})?$/.test(n)) n = n.replace(",", ".");
  else throw Error("Ambiguous Skyline amount");
  const [whole, frac = ""] = n.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0) throw Error("Invalid Skyline amount");
  return cents;
}
const normalized = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replaceAll("ı", "i").trim().replace(/\s+/g, " ");
const cg = new Set(["cg","cog","congo","congo-brazzaville","congo brazzaville","republique du congo","republic of the congo","congolaise (congo-brazzaville)"]);
const cd = new Set(["cd","cod","rdc","congo democratique","republique democratique du congo","democratic republic of the congo","demokratik kongo"]);
export function skylineNationality(original, approvedOptions, congoMappingAuthorized = false) {
  const key = normalized(original);
  if (cg.has(key) || cd.has(key)) {
    if (!congoMappingAuthorized) throw Error("Skyline Congo mapping approval required");
    return { original, selection: "Demokratik Kongo", requiresContractIdentityCheck: cg.has(key) };
  }
  if (!key || !Object.hasOwn(approvedOptions, key) || !approvedOptions[key]) throw Error("Unverified nationality mapping");
  return { original, selection: approvedOptions[key], requiresContractIdentityCheck: false };
}
export function selectQuote(rows, approvedProducts, maxCents, balanceCents) {
  if (!Number.isSafeInteger(maxCents) || maxCents <= 0 || !Number.isSafeInteger(balanceCents) || balanceCents < 0) throw Error("Invalid financial limits");
  if (!Array.isArray(rows) || !Array.isArray(approvedProducts) || !approvedProducts.length) throw Error("No approved products");
  const approved = new Set(approvedProducts);
  const ids = new Set();
  const eligible = [];
  for (const row of rows) {
    if (!row.id || ids.has(row.id)) throw Error("Ambiguous offer identifiers");
    ids.add(row.id);
    if (!approved.has(row.product) || row.available !== true) continue;
    eligible.push({...row, cents: parseTahsilat(row.tahsilat)});
  }
  eligible.sort((a,b)=>a.cents-b.cents || a.id.localeCompare(b.id));
  const best = eligible[0];
  if (!best) throw Error("No eligible offer");
  if (best.cents > maxCents || best.cents > balanceCents) throw Error("Insufficient credit or price limit");
  return best;
}
export function validateConfirmation(message, expected) {
  const fields = new Map();
  for (const line of String(message).split(/\r?\n/)) {
    const split = line.indexOf(":");
    if (split < 0) continue;
    const key = normalized(line.slice(0,split));
    if (fields.has(key)) throw Error("Repeated confirmation field");
    fields.set(key,line.slice(split+1).trim());
  }
  if (!expected || !expected.company || !expected.fullName || !expected.period || !Number.isSafeInteger(expected.cents)) throw Error("Incomplete expected confirmation");
  const equal = (key,value)=>normalized(fields.get(key))===normalized(value);
  if (!equal("sirket",expected.company) || !equal("sigortali",expected.fullName) ||
      !equal("donem",expected.period) || !equal("odeme","Bayi kredisinden") ||
      parseTahsilat(fields.get("tahsilat"))!==expected.cents) throw Error("Skyline confirmation mismatch");
  return true;
}
export function matchPolicies(rows, expected) {
  if (!Array.isArray(rows) || !Array.isArray(expected) || ![1,2].includes(expected.length)) throw Error("Invalid expected policy count");
  if (expected.some(x=>!x?.policyNumber||!x.start||!x.fullName)) throw Error("Incomplete policy identity");
  const periods = new Set(expected.map(x=>JSON.stringify([x.policyNumber,x.start])));
  if (periods.size!==expected.length || new Set(expected.map(x=>x.start)).size!==expected.length || new Set(expected.map(x=>normalized(x.fullName))).size!==1) throw Error("Incomplete policy identity");
  return expected.map((e,i)=>{
    const matches=rows.filter(r=>r.policyNumber===e.policyNumber&&r.start===e.start);
    if(matches.length!==1 || normalized(matches[0].fullName)!==normalized(e.fullName) || normalized(matches[0].status)!=="onaylandi") throw Error("Missing or ambiguous policy");
    return {...matches[0],year:i+1};
  });
}
