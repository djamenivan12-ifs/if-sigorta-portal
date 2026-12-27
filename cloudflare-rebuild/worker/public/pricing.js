Object.assign(translations.fr, {pricingTitle:"Assureurs et tarifs",pricingResource:"Catégorie",save:"Enregistrer",newItem:"Nouvel élément"});
Object.assign(translations.en, {pricingTitle:"Insurers and prices",pricingResource:"Category",save:"Save",newItem:"New item"});
Object.assign(translations.tr, {pricingTitle:"Sigortacılar ve fiyatlar",pricingResource:"Kategori",save:"Kaydet",newItem:"Yeni kayıt"});

(() => {
  const labels = {
    "insurance-companies":["Assureurs","Insurers","Sigortacılar"],
    "insurance-cost-rates":["Coûts assureurs","Insurer costs","Sigortacı maliyetleri"],
    "public-prices":["Tarifs publics","Public prices","Genel fiyatlar"],
    "partner-prices":["Tarifs partenaires","Partner prices","Ortak fiyatları"],
    name:["Nom","Name","Ad"], is_active:["Actif","Active","Aktif"],
    insurance_company_id:["Identifiant assureur","Insurer ID","Sigortacı kimliği"],
    partner_id:["Identifiant partenaire","Partner ID","Ortak kimliği"],
    min_age:["Âge minimum","Minimum age","En düşük yaş"], max_age:["Âge maximum","Maximum age","En yüksek yaş"],
    minimum_age:["Âge minimum","Minimum age","En düşük yaş"], maximum_age:["Âge maximum","Maximum age","En yüksek yaş"],
    duration_years:["Durée en années","Duration in years","Yıl olarak süre"],
    real_cost_minor:["Coût en TRY","Cost in TRY","TRY maliyeti"], effective_from:["Date d’effet","Effective date","Başlangıç tarihi"],
    one_year_price_minor:["Prix 1 an en TRY","1-year price in TRY","1 yıllık fiyat TRY"],
    two_year_price_minor:["Prix 2 ans en TRY","2-year price in TRY","2 yıllık fiyat TRY"],
    saved:["Enregistré","Saved","Kaydedildi"], conflict:["Modification refusée. Rechargez la liste et vérifiez les valeurs.","Change refused. Reload the list and check the values.","Değişiklik reddedildi. Listeyi yenileyip değerleri kontrol edin."]
  };
  const definitions = {
    "insurance-companies":["name","is_active"],
    "insurance-cost-rates":["insurance_company_id","min_age","max_age","duration_years","real_cost_minor","effective_from","is_active"],
    "public-prices":["minimum_age","maximum_age","one_year_price_minor","two_year_price_minor","is_active"],
    "partner-prices":["partner_id","minimum_age","maximum_age","one_year_price_minor","two_year_price_minor","is_active"]
  };
  const by = id => document.getElementById(id);
  const label = key => labels[key]?.[["fr","en","tr"].indexOf(language)] ?? key;
  const panel=by("pricing-panel"), resource=by("pricing-resource"), form=by("pricing-form"), fields=by("pricing-fields");
  let selected=null, offset=0, pending=null, requestVersion=0;
  for (const key of Object.keys(definitions)) resource.append(new Option(label(key),key));
  function editor(row=null) {
    selected=row; pending=null; fields.replaceChildren();
    for (const key of definitions[resource.value]) {
      const wrap=document.createElement("label"), caption=document.createElement("span"), input=document.createElement("input");
      caption.textContent=label(key); input.name=key;
      const money=key.endsWith("_minor"), textKey=["name","insurance_company_id","partner_id"].includes(key);
      input.type=key==="is_active"?"checkbox":key==="effective_from"?"date":textKey||money?"text":"number";
      if (key==="is_active") input.checked=row?row[key]===1:true;
      else {
        input.required=true;
        if (money) { input.inputMode="decimal"; input.pattern="[0-9]{1,9}([.,][0-9]{1,2})?"; }
        if (input.type==="number") { input.min="0"; input.max="120"; input.step="1"; }
        input.value=row?(money?(row[key]/100).toFixed(2):row[key]):key==="duration_years"?"1":"";
      }
      wrap.append(caption,input); fields.append(wrap);
    }
  }
  async function list() {
    const ticket=++requestVersion; by("pricing-list").replaceChildren();
    try {
      const response=await fetch("/api/admin/pricing/"+resource.value+"?offset="+offset,{credentials:"same-origin"});
      if (!response.ok) throw Error();
      const {rows}=await response.json(); if (ticket!==requestVersion) return;
      for (const row of rows) {
        const button=document.createElement("button"); button.type="button";
        button.textContent=[row.id,...definitions[resource.value].map(k=>k.endsWith("_minor")?(row[k]/100).toFixed(2):row[k])].join(" · ");
        button.addEventListener("click",()=>editor(row)); by("pricing-list").append(button);
      }
      by("pricing-more").hidden=rows.length<200;
    } catch { if(ticket===requestVersion) by("pricing-result").textContent=t("failed"); }
  }
  function reset() { offset=0; by("pricing-result").textContent=""; editor(); list(); }
  resource.addEventListener("change",reset);
  by("pricing-new").addEventListener("click",()=>editor());
  by("pricing-more").addEventListener("click",()=>{offset+=200;list();});
  form.addEventListener("submit",async event=>{
    event.preventDefault(); const values=new FormData(form), data={};
    for (const key of definitions[resource.value]) {
      const value=String(values.get(key)??"");
      if (key==="is_active") data[key]=form.elements[key].checked?1:0;
      else if (key.endsWith("_minor")) {
        const [whole,fraction=""]=value.replace(",",".").split(".");
        data[key]=Number(whole)*100+Number(fraction.padEnd(2,"0"));
      } else if (["name","insurance_company_id","partner_id","effective_from"].includes(key)) data[key]=value.trim();
      else data[key]=Number(value);
    }
    const payload={fields:data,...(selected?{id:selected.id,version:selected.version}:{})}, signature=JSON.stringify(payload);
    if (!pending||pending.signature!==signature) pending={signature,id:crypto.randomUUID()};
    const button=form.querySelector("button");button.disabled=true;
    try {
      const response=await fetch("/api/admin/pricing/"+resource.value,{method:selected?"PATCH":"POST",credentials:"same-origin",
        headers:{"content-type":"application/json"},body:JSON.stringify({...payload,operationId:pending.id})});
      if (!response.ok) throw Error();
      by("pricing-result").textContent=label("saved"); editor(); offset=0; await list();
    } catch { by("pricing-result").textContent=label("conflict"); }
    finally {button.disabled=false;}
  });
  document.addEventListener("if-session",event=>{
    panel.hidden=event.detail?.role!=="admin"; ++requestVersion;
    if (!panel.hidden) reset(); else {fields.replaceChildren();by("pricing-list").replaceChildren();selected=null;pending=null;}
  });
  by("language").addEventListener("change",()=>{
    for (const option of resource.options) option.textContent=label(option.value);
    for (const caption of fields.querySelectorAll("label span")) caption.textContent=label(caption.nextElementSibling.name);
  });
})();
