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
    insurance_company_id:["Assureur","Insurer","Sigortacı"],
    partner_id:["Partenaire","Partner","Ortak"],
    inactive:["Inactif","Inactive","Etkin değil"],
    ages:["ans","years old","yaş"],
    oneYear:["1 an","1 year","1 yıl"],twoYears:["2 ans","2 years","2 yıl"],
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
  const save=form.querySelector("button"), directories={"insurance-cost-rates":"insurer","partner-prices":"partner"};
  let selected=null, offset=0, pending=null, requestVersion=0, controller=null;
  let directory=new Map(), page=[];
  for (const key of Object.keys(definitions)) resource.append(new Option(label(key),key));
  function editor(row=null) {
    selected=row; pending=null; fields.replaceChildren();
    for (const key of definitions[resource.value]) {
      const choice=key==="insurance_company_id"||key==="partner_id";
      const wrap=document.createElement("label"), caption=document.createElement("span"), input=document.createElement(choice?"select":"input");
      caption.textContent=label(key); input.name=key;
      if(choice){
        pricingDirectory.populate(input,directory,row?.[key]);
        wrap.append(caption,input); fields.append(wrap); continue;
      }
      const money=key.endsWith("_minor"), textKey=key==="name";
      if(textKey)input.maxLength=120;
      input.type=key==="is_active"?"checkbox":key==="effective_from"?"date":textKey||money?"text":"number";
      if (key==="is_active") input.checked=row?row[key]===1:true;
      else {
        input.required=true;
        if (money) { input.inputMode="decimal"; input.pattern="[0-9]{1,9}([.,][0-9]{1,2})?"; }
        if (input.type==="number") { input.min=key==="duration_years"?"1":"0"; input.max=key==="duration_years"?"2":"120"; input.step="1"; }
        input.value=row?(money?(row[key]/100).toFixed(2):row[key]):key==="duration_years"?"1":"";
      }
      wrap.append(caption,input); fields.append(wrap);
    }
  }
  function renderList(){
    by("pricing-list").replaceChildren();
    const format=new Intl.NumberFormat(language,{style:"currency",currency:"TRY"});
    for(const row of page){
      const button=document.createElement("button");button.type="button";
      const owner=directory.get(row.partner_id??row.insurance_company_id);
      const parts=owner?[pricingDirectory.name(owner)]:[];
      if(row.name)parts.push(row.name);
      else {
        parts.push((row.min_age??row.minimum_age)+"–"+(row.max_age??row.maximum_age)+" "+label("ages"));
        if(row.duration_years){
          parts.push(label(row.duration_years===1?"oneYear":"twoYears")+" "+format.format(row.real_cost_minor/100),
            label("effective_from")+" "+row.effective_from);
        }else parts.push(label("oneYear")+" "+format.format(row.one_year_price_minor/100),
          label("twoYears")+" "+format.format(row.two_year_price_minor/100));
      }
      parts.push(label(row.is_active?"is_active":"inactive"));
      button.textContent=parts.join(" · ");
      button.addEventListener("click",()=>editor(row));by("pricing-list").append(button);
    }
  }
  function clear(){
    ++requestVersion; controller?.abort(); directory=new Map(); page=[];
    selected=null;pending=null;fields.replaceChildren();by("pricing-list").replaceChildren();
    by("pricing-more").hidden=by("pricing-prev").hidden=true;
    save.disabled=by("pricing-new").disabled=true;
  }
  async function list() {
    clear(); const ticket=requestVersion, type=directories[resource.value];
    controller=new AbortController();const {signal}=controller;
    try {
      const [response,options]=await Promise.all([
        fetch("/api/admin/pricing/"+resource.value+"?offset="+offset,{credentials:"same-origin",signal}),
        type?pricingDirectory.load(type,signal):new Map()
      ]);
      if (!response.ok)throw Error();
      const {rows,hasMore}=await response.json();if(ticket!==requestVersion)return;
      directory=options;page=rows;editor();renderList();
      by("pricing-prev").hidden=offset===0;by("pricing-more").hidden=!hasMore;
      save.disabled=by("pricing-new").disabled=false;
    } catch { if(ticket===requestVersion){by("pricing-result").textContent=t("failed");by("pricing-prev").hidden=offset===0;} }
  }
  function reset() { offset=0; by("pricing-result").textContent=""; list(); }
  resource.addEventListener("change",reset);
  by("pricing-new").addEventListener("click",()=>editor());
  by("pricing-prev").addEventListener("click",()=>{offset=Math.max(0,offset-200);list();});
  by("pricing-more").addEventListener("click",()=>{offset+=200;list();});
  form.addEventListener("submit",async event=>{
    event.preventDefault(); if(save.disabled||panel.hidden)return;
    const ticket=requestVersion, values=new FormData(form), data={};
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
    save.disabled=by("pricing-new").disabled=true;
    for(const control of panel.querySelectorAll("input, select, button"))control.disabled=true;
    try {
      const response=await fetch("/api/admin/pricing/"+resource.value,{method:selected?"PATCH":"POST",credentials:"same-origin",
        headers:{"content-type":"application/json"},body:JSON.stringify({...payload,operationId:pending.id})});
      if(!response.ok)throw Error();
      if(ticket===requestVersion){by("pricing-result").textContent=label("saved");offset=0;list();}
    } catch { if(ticket===requestVersion)by("pricing-result").textContent=label("conflict"); }
    finally {
      if(ticket===requestVersion)for(const control of panel.querySelectorAll("input, select, button"))control.disabled=false;
      resource.disabled=by("pricing-more").disabled=by("pricing-prev").disabled=false;
    }
  });
  document.addEventListener("if-session",event=>{
    panel.hidden=event.detail?.role!=="admin";
    if (!panel.hidden) reset(); else {clear();by("pricing-result").textContent="";}
  });
  document.addEventListener("if-price-grids-saved",()=>{
    if(panel.hidden||resource.value!=="partner-prices")return;
    if(!selected && !form.elements.partner_id?.value){reset();return;}
    by("pricing-result").textContent=[
      "La grille a changé. Rechargez la catégorie avant d’enregistrer.",
      "The grid changed. Reload the category before saving.",
      "Tarife değişti. Kaydetmeden önce kategoriyi yenileyin."
    ][["fr","en","tr"].indexOf(language)];
    save.disabled=true;
    const refresh=document.createElement("button");
    refresh.type="button";refresh.textContent=["Recharger","Reload","Yenile"][["fr","en","tr"].indexOf(language)];
    refresh.addEventListener("click",reset);by("pricing-result").append(" ",refresh);
  });
  by("language").addEventListener("change",()=>{
    for (const option of resource.options) option.textContent=label(option.value);
    for (const caption of fields.querySelectorAll("label span")) caption.textContent=label(caption.nextElementSibling.name);
    for (const select of fields.querySelectorAll("select"))pricingDirectory.populate(select,directory,select.value);
    renderList();
  });
})();
