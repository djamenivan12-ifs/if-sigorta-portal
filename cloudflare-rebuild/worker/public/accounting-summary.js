(() => {
  const panel=document.getElementById("accounting-panel");
  const texts={
    title:["Comptabilité","Accounting","Muhasebe"],
    all:["Tous les assureurs","All insurers","Tüm sigortacılar"],
    refresh:["Actualiser","Refresh","Yenile"],
    period:["Encaissements de la période","Period receipts","Dönem tahsilatları"],
    current:["Soldes au","Balances on","Bakiye tarihi"],
    collected:["Paiements confirmés","Confirmed payments","Onaylanmış ödemeler"],
    refunds:["Remboursements","Refunds","İadeler"],
    net:["Encaissements nets","Net receipts","Net tahsilatlar"],
    policyRevenue:["Polices émises, recettes nettes","Issued policies, net receipts","Düzenlenen poliçeler, net tahsilat"],
    policyCost:["Coût des polices émises","Issued policy costs","Düzenlenen poliçelerin maliyeti"],
    margin:["Marge sur les polices","Policy margin","Poliçe marjı"],
    deposits:["Dépôts cumulés","Total deposits","Toplam yatırılan"],
    withdrawals:["Retraits non annulés","Active withdrawals","Geçerli çekimler"],
    consumed:["Coûts déduits","Costs charged","Düşülen maliyetler"],
    available:["Solde assureur","Insurer balance","Sigortacı bakiyesi"],
    committed:["En préparation, hors solde","In preparation, excluded from balance","Hazırlanıyor, bakiyeye dahil değil"],
    check:["À vérifier","Check required","Kontrol gerekli"],
    incompleteCosts:["Polices sans coût, assureur ou date","Missing policy cost, insurer or date","Maliyet, sigortacı veya tarih eksik"],
    incompleteCommitments:["Coûts en préparation incomplets","Missing pending costs","Bekleyen maliyetler eksik"],
    unpaidPolicies:["Polices sans paiement confirmé","Policies without confirmed payment","Ödemesi onaylanmamış poliçeler"],
    undatedPayments:["Paiements sans date","Payments without dates","Tarihsiz ödemeler"],
    cancelledWithBalance:["Dossiers annulés avec un solde à vérifier","Cancelled requests with a balance to check","Bakiyesi kontrol edilecek iptal edilmiş başvurular"],
    explain:["Les dates filtrent les paiements et remboursements à l’heure d’Istanbul. Le solde assureur cumule les mouvements jusqu’à aujourd’hui.",
      "Dates filter payments and refunds in Istanbul time. Insurer balances include all entries through today.",
      "Tarihler ödemeleri ve iadeleri İstanbul saatine göre filtreler. Sigortacı bakiyesi bugüne kadarki tüm hareketleri içerir."],
    go:["Vérifier les remboursements","Review refunds","İadeleri kontrol et"],
    failed:["Impossible de charger les montants. Vérifiez la période et réessayez.","Unable to load totals. Check the dates and try again.","Toplamlar yüklenemedi. Tarihleri kontrol edin ve tekrar deneyin."]
  };
  const word=k=>texts[k]?.[["fr","en","tr"].indexOf(language)]??t(k);
  function el(tag,text,cls){
    const n=document.createElement(tag);
    if(text)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  const details=el("details"),heading=el("summary"),hint=el("p"),form=el("form",null,"summary-form");
  const display=el("div"),result=el("p");
  result.setAttribute("role","status");
  details.append(heading,hint,form,result,display);panel.append(details);
  const fields={};
  for(const [key,type] of [["from","date"],["to","date"],["company","select"]]){
    const label=el("label"),caption=el("span"),input=el(type==="date"?"input":"select");
    if(type==="date"){input.type=type;input.required=true;}
    input.name=key;fields[key]=input;label.append(caption,input);form.append(label);
  }
  const submit=el("button");form.append(submit);
  let generation=0,data=null,controller=null,failed=false;
  function render(){
    heading.textContent=word("title");hint.textContent=word("explain");
    submit.textContent=word("refresh");
    fields.from.previousSibling.textContent=word("dateFrom");
    fields.to.previousSibling.textContent=word("dateTo");
    fields.company.previousSibling.textContent=word("insurer");
    if(fields.company.options.length)fields.company.options[0].textContent=word("all");
    display.replaceChildren();result.textContent=failed?word("failed"):"";
    if(!data)return;
    const format=new Intl.NumberFormat(language,{style:"currency",currency:"TRY"});
    for(const group of ["period","current"]){
      const title=word(group)+(group==="current"?" "+data.today:"");
      const list=el("dl",null,"summary-totals");
      for(const [k,v] of Object.entries(data[group])){
        const tile=el("div",null,["net","margin","available"].includes(k)?"summary-key":"");
        const value=el("dd",v===null?word("check"):format.format(v/100));
        if(v===null||v<0)value.className="summary-warning";
        tile.append(el("dt",word(k)),value);list.append(tile);
      }
      display.append(el("h3",title),list);
    }
    for(const [key,count] of Object.entries(data.checks)){
      if(count)display.append(el("p",word(key)+" · "+count,"summary-warning"));
    }
    if(data.checks.cancelledWithBalance){
      const refunds=el("button",word("go"));refunds.type="button";
      refunds.addEventListener("click",()=>{
        const kind=document.getElementById("operations-kind");
        if(kind.value!=="refunds"){kind.value="refunds";kind.dispatchEvent(new Event("change"));}
        document.getElementById("operations-panel").scrollIntoView();kind.focus({preventScroll:true});
      });
      display.append(refunds);
    }
  }
  function invalidate(){
    generation++;controller?.abort();data=null;failed=false;
    submit.disabled=false;display.replaceChildren();result.textContent="";
  }
  async function refresh(){
    if(panel.hidden||!details.open)return;
    invalidate();const ticket=generation;
    controller=new AbortController();const {signal}=controller;
    const company=fields.company.value;
    const params=new URLSearchParams(new FormData(form));submit.disabled=true;
    try{
      const [response,options]=await Promise.all([
        fetch("/api/admin/accounting/summary?"+params,{credentials:"same-origin",cache:"no-store",signal}),
        pricingDirectory.load("insurer",signal)
      ]);
      if(!response.ok)throw Error();
      const totals=await response.json();if(ticket!==generation)return;
      fields.company.replaceChildren(new Option(word("all"),""));
      for(const company of options.values())fields.company.append(new Option(pricingDirectory.name(company),company.id));
      if(company&&!options.has(company))throw Error();
      fields.company.value=company;data=totals;
    }catch{if(ticket===generation)failed=true;}
    finally{if(ticket===generation){submit.disabled=false;render();}}
  }
  form.addEventListener("submit",event=>{event.preventDefault();refresh();});
  form.addEventListener("input",invalidate);
  details.addEventListener("toggle",()=>details.open?refresh():invalidate());
  document.getElementById("language").addEventListener("change",render);
  document.addEventListener("if-accounting-saved",refresh);
  document.addEventListener("if-session",event=>{
    invalidate();details.open=false;panel.hidden=event.detail?.role!=="admin";
    fields.company.replaceChildren(new Option(word("all"),""));
    const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
    fields.from.max=fields.to.max=fields.to.value=today;fields.from.value=today.slice(0,8)+"01";render();
  });
})();
