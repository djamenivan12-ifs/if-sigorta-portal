import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const config = JSON.parse(readFileSync("wrangler.release.jsonc","utf8"));
const migration = JSON.parse(readFileSync("wrangler.migration.jsonc","utf8"));
assert.equal(config.name,"if-sigorta-api");
assert.equal(config.main,"src/release.ts");
assert.equal(config.account_id,"0df3e42981e9643906980d94796acba3");
assert.equal(config.workers_dev,false);
assert.equal(config.preview_urls,false);
assert.ok(!config.routes && !config.route && !config.env && !config.vars);
assert.deepEqual(config.assets,{directory:"./.wrangler/release-public",binding:"ASSETS",run_worker_first:true});
assert.deepEqual(config.d1_databases,[{...migration.d1_databases[0],binding:"RELEASE_DB"}]);
assert.deepEqual(config.r2_buckets,[{...migration.r2_buckets[0],binding:"RELEASE_DOCUMENTS"}]);
assert.equal(config.d1_databases[0].database_name,"if-sigorta-production");
assert.equal(config.d1_databases[0].database_id,"97b613e6-a03f-4551-9c1d-98d5fec4ba61");
assert.equal(config.r2_buckets[0].bucket_name,"if-sigorta-production-documents");
assert.equal(config.r2_buckets[0].jurisdiction,"eu");
const labels = {
  preview:["IF Sigorta · Türkiye","IF Sigorta · Türkiye","IF Sigorta · Türkiye"],
  intro:["Calculez votre tarif, déposez vos documents et suivez votre demande en ligne.",
    "Get a quote, upload your documents and track your application online.",
    "Fiyat alın, belgelerinizi yükleyin ve başvurunuzu çevrimiçi takip edin."],
  staffText:["Accès réservé aux équipes et partenaires IF Sigorta.","Sign in as an IF Sigorta team member or partner.","IF Sigorta ekibi ve iş ortakları için giriş."],
  footer:["Assurance santé en Turquie","Health insurance in Türkiye","Türkiye’de sağlık sigortası"],
  requestWarning:["Préparez votre passeport et vérifiez votre numéro WhatsApp. Conservez la référence reçue après l’envoi.",
    "Have your passport ready and check your WhatsApp number. Save the reference shown after you submit.",
    "Pasaportunuzu hazırlayın ve WhatsApp numaranızı kontrol edin. Başvurudan sonra gösterilen referans numarasını saklayın."],
  testBank:["Utilisez la référence de la demande pour le virement.","Include the application reference in your transfer.","Havale açıklamasına başvuru referansını yazın."],
  bankUnavailable:["Coordonnées bancaires indisponibles. Contactez IF Sigorta.","Bank details unavailable. Contact IF Sigorta.","Banka bilgilerine ulaşılamıyor. IF Sigorta ile iletişime geçin."],
  submitRequest:["Envoyer la demande","Submit application","Başvuruyu gönder"],
  sendReceipt:["Envoyer le justificatif","Send payment receipt","Dekontu gönder"]
};
let app=readFileSync("public/app.js","utf8");
let html=readFileSync("public/index.html","utf8").replace("IF Sigorta | Préproduction","IF Sigorta | Assurance santé en Turquie");
for (const [key,values] of Object.entries(labels)) {
  let i=0;
  app=app.replace(new RegExp("\\b"+key+': "[^"]*"',"g"),()=>key+": "+JSON.stringify(values[i++]));
  assert.equal(i,3,"Missing translation for "+key);
  html=html.replace(new RegExp('(data-i18n="'+key+'">)[^<]*', "g"),(_,start)=>start+values[0]);
}
const operations=readFileSync("public/operations.js","utf8").replace(/confirmRefund:\[[^\]]+\]/,
  'confirmRefund:["Enregistrer ce remboursement dans la comptabilité ?","Record this refund in the ledger?","Bu iade muhasebeye kaydedilsin mi?"]');
const generated = {"index.html":html, "app.js":app, "operations.js":operations};
for (const source of Object.values(generated)) assert.doesNotMatch(source,/préproduction|testing only|fictional data|de test\b|test ledger|preview environment|test receipt|test request|önizleme|test muhasebesine/i);
const assets=["_headers","accounting-summary.js","hero.jpeg","price-grids.css","price-grids.js","pricing-directory.js",
  "pricing.js","setup-status.js","styles.css","wordmark.png"];
const expected=[...assets,...Object.keys(generated)];
const out=config.assets.directory;
mkdirSync(out,{recursive:true});
for(const entry of readdirSync(out,{withFileTypes:true})) assert.ok(entry.isFile()&&expected.includes(entry.name),"Unexpected release asset");
for(const name of assets) copyFileSync(join("public",name),join(out,name));
for(const [name,content] of Object.entries(generated)) writeFileSync(join(out,name),content);
console.log("Verified release bindings and built customer assets in French, English and Turkish. No routes configured.");
