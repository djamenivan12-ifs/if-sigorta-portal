Object.assign(translations.fr,{operationsTitle:"Administration",operationsCategory:"Opération"});
Object.assign(translations.en,{operationsTitle:"Administration",operationsCategory:"Operation"});
Object.assign(translations.tr,{operationsTitle:"Yönetim",operationsCategory:"İşlem"});
Object.assign(translations.fr,{reportsTitle:"Rapports et export",reportMonth:"Mois du rapport",reportDownload:"Télécharger le rapport PDF",dateFrom:"Depuis",dateTo:"Jusqu’au",exportDownload:"Exporter les dossiers Excel"});
Object.assign(translations.en,{reportsTitle:"Reports and export",reportMonth:"Report month",reportDownload:"Download PDF report",dateFrom:"From",dateTo:"To",exportDownload:"Export requests to Excel"});
Object.assign(translations.tr,{reportsTitle:"Raporlar ve dışa aktarma",reportMonth:"Rapor ayı",reportDownload:"PDF raporunu indir",dateFrom:"Başlangıç",dateTo:"Bitiş",exportDownload:"Başvuruları Excel olarak indir"});
Object.assign(translations.fr,{renewalsTitle:"Renouvellements",notificationsTitle:"Notifications",contacted:"Contacté",interested:"Intéressé"});
Object.assign(translations.en,{renewalsTitle:"Renewals",notificationsTitle:"Notifications",contacted:"Contacted",interested:"Interested"});
Object.assign(translations.tr,{renewalsTitle:"Yenilemeler",notificationsTitle:"Bildirimler",contacted:"İletişime geçildi",interested:"İlgileniyor"});
Object.assign(translations.fr,{archivesTitle:"Archives des dossiers annulés",archivesDescription:"Copies vérifiées en lecture seule. Les dossiers actifs restent conservés.",createArchive:"Créer une copie vérifiée",archiveDownload:"Télécharger la copie"});
Object.assign(translations.en,{archivesTitle:"Cancelled request archives",archivesDescription:"Verified read-only copies. Live records are retained.",createArchive:"Create verified copy",archiveDownload:"Download copy"});
Object.assign(translations.tr,{archivesTitle:"İptal edilen başvuruların arşivi",archivesDescription:"Doğrulanmış salt okunur kopyalar. Canlı kayıtlar korunur.",createArchive:"Doğrulanmış kopya oluştur",archiveDownload:"Kopyayı indir"});
Object.assign(translations.fr,{issueRecovery:"Créer un code de récupération"});
Object.assign(translations.en,{issueRecovery:"Create recovery code"});
Object.assign(translations.tr,{issueRecovery:"Kurtarma kodu oluştur"});
Object.assign(translations.fr,{insightsTitle:"Tableau de bord",clientsTitle:"Clients",agentsTitle:"Performance des agents"});
Object.assign(translations.en,{insightsTitle:"Dashboard",clientsTitle:"Clients",agentsTitle:"Agent performance"});
Object.assign(translations.tr,{insightsTitle:"Gösterge paneli",clientsTitle:"Müşteriler",agentsTitle:"Temsilci performansı"});
(() => {
  const words={
    staff:["Comptes","Accounts","Hesaplar"],bank:["Coordonnées bancaires","Bank details","Banka bilgileri"],
    contact:["Contact WhatsApp","WhatsApp contact","WhatsApp iletişim"],
    deposits:["Dépôts assureurs","Insurer deposits","Sigortacı yatırımları"],
    withdrawals:["Retraits assureurs","Insurer withdrawals","Sigortacı çekimleri"],
    refunds:["Remboursements","Refunds","İadeler"],role:["Rôle","Role","Rol"],name:["Nom","Name","Ad"],
    email:["E-mail","Email","E-posta"],password:["Mot de passe","Password","Şifre"],
    companyName:["Société partenaire","Partner company","Ortak şirket"],countryCode:["Indicatif","Country code","Ülke kodu"],
    phone:["Téléphone","Phone","Telefon"],beneficiary:["Bénéficiaire","Beneficiary","Alıcı"],
    bankName:["Banque","Bank","Banka"],iban:["IBAN","IBAN","IBAN"],
    whatsappCountryCode:["Indicatif WhatsApp","WhatsApp country code","WhatsApp ülke kodu"],
    whatsappNumber:["Numéro WhatsApp","WhatsApp number","WhatsApp numarası"],
    insuranceCompanyId:["Assureur","Insurer","Sigortacı"],
    cancelled:["Annulé","Cancelled","İptal edildi"],
    amount:["Montant en TRY","Amount in TRY","Tutar TRY"],depositDate:["Date du dépôt","Deposit date","Yatırma tarihi"],
    withdrawalDate:["Date du retrait","Withdrawal date","Çekim tarihi"],date:["Date","Date","Tarih"],
    reason:["Motif","Reason","Gerekçe"],reference:["Référence","Reference","Referans"],
    paymentMethod:["Mode de paiement","Payment method","Ödeme yöntemi"],method:["Mode","Method","Yöntem"],
    note:["Note","Note","Not"],paymentId:["Dossier et montant remboursable","Request and refundable amount","Başvuru ve iade edilebilir tutar"],
    refundSearch:["Référence du dossier","Request reference","Başvuru referansı"],
    refundHint:["Sans référence, seuls les dossiers annulés avec un solde à vérifier sont proposés.","Leave blank to see cancelled requests with a balance to check.","Boş bırakıldığında bakiyesi olan iptal edilmiş başvurular gösterilir."],
    choosePayment:["Choisir un paiement…","Select a payment…","Ödeme seçin…"],
    noPayment:["Aucun paiement remboursable","No refundable payment","İade edilebilir ödeme yok"],
    checkRefund:["Vérifier le solde","Check balance","Bakiyeyi kontrol et"],
    tooMuch:["Montant supérieur au solde remboursable.","Amount exceeds the remaining balance.","Tutar iade edilebilir bakiyeyi aşıyor."],
    confirmRefund:["Enregistrer ce remboursement dans la comptabilité de test ?","Record this refund in the test ledger?","Bu iade test muhasebesine kaydedilsin mi?"],
    bank_transfer:["Virement","Bank transfer","Havale"],cash:["Espèces","Cash","Nakit"],card:["Carte","Card","Kart"],other:["Autre","Other","Diğer"],
    proof:["Justificatif","Proof","Belge"],saved:["Enregistré","Saved","Kaydedildi"],
    conflict:["Opération refusée. Vérifiez les valeurs et actualisez.","Operation refused. Check values and refresh.","İşlem reddedildi. Değerleri kontrol edip yenileyin."],
    toggle:["Activer / désactiver","Enable / disable","Etkinleştir / devre dışı bırak"],
    cancel:["Annuler","Cancel","İptal et"],download:["Télécharger","Download","İndir"]
  };
  const defs={staff:["role","name","email","password","companyName","countryCode","phone"],
    bank:["beneficiary","bankName","iban"],contact:["whatsappCountryCode","whatsappNumber"],
    deposits:["insuranceCompanyId","amount","depositDate","reference","paymentMethod","note"],
    withdrawals:["insuranceCompanyId","amount","withdrawalDate","reason","reference","paymentMethod"],
    refunds:["paymentId","amount","date","method","reason","reference","proof"]};
  const paths={staff:"/api/admin/staff",bank:"/api/admin/settings/bank",contact:"/api/admin/settings/contact",
    deposits:"/api/admin/accounting/insurance-deposits",withdrawals:"/api/admin/accounting/insurance-withdrawals",refunds:"/api/admin/accounting/refunds"};
  const by=id=>document.getElementById(id), label=k=>words[k]?.[["fr","en","tr"].indexOf(language)]??k;
  const panel=by("operations-panel"),kind=by("operations-kind"),form=by("operations-form"),fields=by("operations-fields"),list=by("operations-list"),result=by("operations-result");
  let operation=null,version=0,ticket=0,insurers=new Map(),directoryRequest=null;
  let renewalOffset=0,sessionRole=null,sessionEpoch=0;
  let clientOffset=0,clientQuery="",clientTicket=0,dashboardTicket=0;
  async function insights(){
    const ticket=++dashboardTicket,list=by("insights-list");list.replaceChildren();
    try{
      const month=by("insights-month").value;
      const {rows}=await send("/api/admin/insights"+(month?"?month="+encodeURIComponent(month):""),"GET");
      if(ticket!==dashboardTicket)return;
      const total=rows.reduce((sum,row)=>sum+row.total,0),heading=document.createElement("p");
      heading.textContent="Total · "+total;list.append(heading);
      for(const row of rows){const p=document.createElement("p");p.textContent=[t(row.status),row.source,row.total].join(" · ");list.append(p);}
    }catch{if(ticket===dashboardTicket)list.textContent=label("conflict");}
  }
  async function clients(){
    const ticket=++clientTicket,list=by("clients-list"),detail=by("clients-detail");list.replaceChildren();detail.replaceChildren();
    try{
      const params=new URLSearchParams({offset:String(clientOffset),q:clientQuery});
      const data=await send("/api/admin/clients?"+params,"GET");
      if(ticket!==clientTicket)return;
      for(const row of data.rows){
        const button=document.createElement("button");button.type="button";button.textContent=row.last_name+" "+row.first_name;
        button.addEventListener("click",async()=>{
          try{
            const result=await send("/api/admin/clients/"+encodeURIComponent(row.id),"GET");
            if(ticket!==clientTicket)return;
            detail.replaceChildren();const p=document.createElement("p");
            p.textContent=[result.client.first_name,result.client.last_name,result.client.nationality,
              "+"+result.client.whatsapp_country_code+result.client.whatsapp_number].join(" · ");detail.append(p);
            for(const r of result.requests){
              const b=document.createElement("button");b.type="button";b.textContent=r.request_code+" · "+t(r.status);
              b.addEventListener("click",()=>{showRequest(r.id);by("workspace").scrollIntoView();});detail.append(b);
            }
            renderNotes(detail,"/api/admin/clients/"+encodeURIComponent(row.id)+"/notes","clientNotes");
          }catch{detail.textContent=label("conflict");}
        });list.append(button);
      }
      by("clients-prev").disabled=clientOffset===0;by("clients-next").disabled=!data.more;
    }catch{if(ticket===clientTicket)list.textContent=label("conflict");}
  }
  async function agents(){
    const list=by("agents-list");list.replaceChildren();
    try{
      const {rows}=await send("/api/admin/agents/performance","GET");
      if(sessionRole!=="admin")return;
      for(const row of rows){const p=document.createElement("p");
        p.textContent=[row.display_name||row.email||row.id,"Total "+row.total,
          t("policy_available")+" "+row.completed,"Actifs "+row.active,
          row.average_claim_minutes===null?"":Math.round(row.average_claim_minutes)+" min"].filter(Boolean).join(" · ");list.append(p);}
    }catch{if(sessionRole==="admin")list.textContent=label("conflict");}
  }
  async function archives(){
    const list=by("archives-list"),result=by("archives-result");list.replaceChildren();result.textContent="";
    try{
      const {rows,pending}=await send("/api/admin/archives","GET");
      for(const row of pending){
        const item=document.createElement("div"),name=document.createElement("p"),button=document.createElement("button");
        name.textContent=row.request_code;button.type="button";button.textContent=t("createArchive");
        button.addEventListener("click",async()=>{button.disabled=true;try{await send("/api/admin/archives/"+row.id,"POST");await archives();}
          catch{result.textContent=label("conflict");button.disabled=false;}});item.append(name,button);list.append(item);
      }
      for(const row of rows){
        const item=document.createElement("div"),link=document.createElement("a");
        link.href="/api/admin/archives/"+row.id;link.textContent=row.request_code+" · "+t("archiveDownload")+" · "+row.created_at;
        item.append(link);
        for(let i=0;i<row.file_count;i++){
          const file=document.createElement("a");file.href="/api/admin/archives/"+row.id+"/files/"+i;
          file.textContent=" · "+label("download")+" "+(i+1);item.append(file);
        }
        list.append(item);
      }
    }catch{result.textContent=label("conflict");}
  }
  async function renewals(){
    const list=by("renewals-list");list.replaceChildren();
    try{
      const {rows}=await send("/api/admin/renewals?offset="+renewalOffset,"GET");
      for(const row of rows){
        const item=document.createElement("div"),text=document.createElement("p");
        text.textContent=[row.request_code,row.first_name,row.last_name,row.policy_end_date,row.status].join(" · ");item.append(text);
        for(const action of ["contact","interest"]){
          const b=document.createElement("button");b.type="button";b.textContent=t(action==="contact"?"contacted":"interested");
          b.disabled=row.status==="interested"||(action==="contact"&&row.status==="contacted");
          b.addEventListener("click",async()=>{try{await send("/api/admin/renewals/"+row.id+"/"+action,"POST");await renewals();}
            catch{by("renewals-result").textContent=label("conflict");}});item.append(b);
        }
        list.append(item);
      }
      by("renewals-more").hidden=rows.length<100;
    }catch{by("renewals-result").textContent=label("conflict");}
  }
  async function notifications(){
    const list=by("notifications-list");list.replaceChildren();
    try{
      const data=await send("/api/admin/notifications/diagnostics","GET");
      by("notifications-status").textContent=data.deliveryEnabled?t("yes"):t("no");
      for(const row of data.rows){
        const item=document.createElement("div"),p=document.createElement("p");
        p.textContent=[row.request_id,row.template,row.status,row.last_error].filter(Boolean).join(" · ");item.append(p);
        if(row.status==="failed"){
          const b=document.createElement("button");b.type="button";b.textContent=label("toggle");
          b.addEventListener("click",async()=>{
            const reason=window.prompt(label("reason")+" · "+label("conflict"));if(!reason)return;
            if(!window.confirm("Le fournisseur confirme-t-il la non-livraison ? / Provider confirmed non-delivery?"))return;
            try{await send("/api/admin/notifications/retry","POST",{id:row.id,reason,providerConfirmedNotDelivered:true});await notifications();}
            catch{by("notifications-status").textContent=label("conflict");}
          });item.append(b);
        }
        list.append(item);
      }
    }catch{by("notifications-status").textContent=label("conflict");}
  }
  for(const k of Object.keys(defs))kind.append(new Option(label(k),k));
  async function send(path,method,body) {
    const multipart=body instanceof FormData,epoch=sessionEpoch;
    const r=await fetch(path,{method,credentials:"same-origin",...(body?{body:multipart?body:JSON.stringify(body),
      ...(multipart?{}:{headers:{"content-type":"application/json"}})}:{})});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(path.startsWith("/api/admin/")&&epoch!==sessionEpoch)throw Error("session changed");
    return data;
  }
  function makeField(key) {
    const wrap=document.createElement("label"),caption=document.createElement("span");
    caption.textContent=label(key);
    const input=["role","method","insuranceCompanyId","paymentId"].includes(key)?document.createElement("select"):document.createElement("input");
    input.name=key;
    if(key==="role")for(const v of ["agent","partner","admin"])input.append(new Option(v,v));
    if(key==="method")for(const v of ["bank_transfer","cash","card","other"])input.append(new Option(label(v),v));
    if(key==="password"){input.type="password";input.autocomplete="new-password";input.minLength=12;input.maxLength=128;}
    else if(key==="email")input.type="email";
    else if(["date","depositDate","withdrawalDate"].includes(key)){input.type="date";input.value=new Date(Date.now()+10800000).toISOString().slice(0,10);}
    else if(key==="proof"){input.type="file";input.accept="application/pdf,image/jpeg,image/png";}
    else if(key==="amount"){input.inputMode="decimal";input.pattern="[0-9]{1,9}([.,][0-9]{1,2})?";}
    input.required=!["proof","note","paymentMethod"].includes(key);
    wrap.append(caption,input);wrap.dataset.key=key;return wrap;
  }
  function partnerFields() {
    if(kind.value!=="staff")return;
    const partner=form.elements.role.value==="partner";
    for(const el of fields.children)if(["companyName","countryCode","phone"].includes(el.dataset.key)){
      el.hidden=!partner;el.querySelector("input").disabled=!partner;
    }
  }
  function actionButton(text,fn) {
    const b=document.createElement("button");b.type="button";b.textContent=text;
    b.addEventListener("click",async()=>{const current=ticket;b.disabled=true;try{await fn();if(current===ticket)await load();}catch{if(current===ticket)result.textContent=label("conflict");}finally{b.disabled=false;}});
    return b;
  }
  const picker=document.createElement("form");picker.id="refund-picker";picker.hidden=true;
  form.before(picker);
  let selectedPayment=null,paymentTicket=0,translatePickerFields=null;
  const money=minor=>new Intl.NumberFormat(language,{style:"currency",currency:"TRY"}).format(minor/100);
  function refundPicker(){
    const code=document.createElement("input"),wrap=document.createElement("label"),caption=document.createElement("span");
    code.maxLength=64;code.autocomplete="off";
    const hint=document.createElement("small"),search=document.createElement("button"),nav=document.createElement("div");
    const prev=document.createElement("button"),next=document.createElement("button");
    prev.type=next.type="button";prev.hidden=next.hidden=true;nav.className="queue-controls";
    nav.append(prev,next);wrap.append(caption,code,hint);picker.replaceChildren(wrap,search,nav);
    const choose=form.elements.paymentId,amount=form.elements.amount,date=form.elements.date;
    date.max=new Date(Date.now()+10800000).toISOString().slice(0,10);
    let offset=0,rows=[];
    function translatePicker(){
      caption.textContent=label("refundSearch");hint.textContent=label("refundHint");
      search.textContent=label("checkRefund");prev.textContent=t("previous");next.textContent=t("next");
      for(const option of form.elements.method.options)option.textContent=label(option.value);
      const value=choose.value;
      const prompt=new Option(label(rows.length?"choosePayment":"noPayment"),"");prompt.disabled=true;
      choose.replaceChildren(prompt,...rows.map(r=>new Option(r.requestCode+" · "+money(r.remaining),r.paymentId)));
      choose.value=value;
    }
    translatePickerFields=translatePicker;
    function resetPayment(){
      ++paymentTicket;selectedPayment=null;operation=null;rows=[];amount.value="";date.min="";
      prev.hidden=next.hidden=true;choose.replaceChildren();translatePicker();
    }
    async function query(){
      resetPayment();const id=paymentTicket;result.textContent="";
      try{
        const data=await send("/api/admin/accounting/refundable?"+new URLSearchParams({code:code.value.trim(),offset:String(offset)}),"GET");
        if(id!==paymentTicket)return;
        rows=data.rows;translatePicker();prev.hidden=offset===0;next.hidden=!data.more;
        if(code.value.trim()&&rows.length===1){choose.value=rows[0].paymentId;choose.dispatchEvent(new Event("change"));}
      }catch{if(id===paymentTicket)result.textContent=label("conflict");}
    }
    choose.addEventListener("change",()=>{
      selectedPayment=rows.find(r=>r.paymentId===choose.value)??null;
      date.min=selectedPayment?.paidOn??"";amount.value="";operation=null;
    });
    code.addEventListener("input",resetPayment);
    picker.onsubmit=e=>{e.preventDefault();offset=0;query();};
    prev.onclick=()=>{offset=Math.max(0,offset-50);query();};next.onclick=()=>{offset+=50;query();};
    query();
  }
  function clearPicker(){
    ++paymentTicket;selectedPayment=null;picker.hidden=true;picker.replaceChildren();picker.onsubmit=null;translatePickerFields=null;
  }
  async function load() {
    const current=++ticket,k=kind.value; fields.replaceChildren();list.replaceChildren();operation=null;version=0;
    directoryRequest?.abort();insurers=new Map();
    const save=form.querySelector("button");save.disabled=true;
    result.textContent="";
    for(const key of defs[k])fields.append(makeField(key));
    clearPicker();
    if(k==="refunds"){picker.hidden=false;refundPicker();}
    partnerFields();
    try {
      const company=form.elements.insuranceCompanyId;
      directoryRequest=new AbortController();
      const [data,options]=await Promise.all([send(paths[k],"GET"),
        company?pricingDirectory.load("insurer",directoryRequest.signal):null]);
      if(current!==ticket)return;
      if(company){insurers=options;pricingDirectory.populate(company,insurers);}
      if(k==="bank"||k==="contact"){
        version=data.version;
        for(const [key,value] of Object.entries(data.values??{}))if(form.elements[key])form.elements[key].value=value;
      }
      for(const row of data.rows??[]){
        const item=document.createElement("div"),text=document.createElement("p");
        if(company){
          const owner=insurers.get(row.company_id);
          text.textContent=[owner?pricingDirectory.name(owner):row.company_id,row.entry_date,
            new Intl.NumberFormat(language,{style:"currency",currency:"TRY"}).format(row.amount_minor/100),
            row.reference,row.payment_method,row.reason,row.note,row.cancelled_at?label("cancelled"):""].filter(Boolean).join(" · ");
        }else if(k==="refunds"){
          text.textContent=[row.request_code,row.refund_date,money(row.amount_minor),label(row.method),
            row.reference,row.reason,row.voided_at?label("cancelled")+" · "+row.void_reason:""].filter(Boolean).join(" · ");
        }else text.textContent=Object.entries(row).filter(([key])=>!["actor_id","proof_object_id"].includes(key)).map(([key,v])=>key+" "+(v??"")).join(" · ");
        item.append(text);
        if(k==="staff")item.append(actionButton(label("toggle"),()=>send(paths[k],"PATCH",{operationId:crypto.randomUUID(),id:row.id,active:!row.is_active,expectedActive:!!row.is_active})));
        if(k==="staff"&&row.is_active&&row.email)item.append(actionButton(t("issueRecovery"),async()=>{
          const data=await send(paths[k]+"/"+encodeURIComponent(row.id)+"/recovery","POST");
          if(ticket!==current)return;
          by("issued-recovery-code").value=data.code;by("recovery-output").hidden=false;
        }));
        if(k==="withdrawals"&&!row.cancelled_at)item.append(actionButton(label("cancel"),async()=>{
          await send(paths[k],"PATCH",{operationId:crypto.randomUUID(),id:row.id});
          document.dispatchEvent(new CustomEvent("if-accounting-saved"));
        }));
        if(k==="refunds"&&!row.voided_at)item.append(actionButton(label("cancel"),async()=>{
          const reason=window.prompt(label("reason"));if(!reason)throw Error();await send(paths[k],"PATCH",{id:row.id,reason});
          document.dispatchEvent(new CustomEvent("if-accounting-saved"));}));
        if(k==="refunds"&&row.proof_object_id){const a=document.createElement("a");a.href=paths[k]+"/"+encodeURIComponent(row.id)+"/proof";a.textContent=label("download");item.append(a);}
        list.append(item);
      }
      save.disabled=false;
    } catch {if(current===ticket)result.textContent=label("conflict");}
  }
  kind.addEventListener("change",()=>{
    by("issued-recovery-code").value="";by("recovery-output").hidden=true;load();
  });
  form.addEventListener("input",()=>{operation=null;partnerFields();});
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(panel.hidden||form.querySelector("button").disabled)return;
    const current=ticket,k=kind.value,values=new FormData(form);
    if(k==="refunds"){
      const [whole,fraction=""]=String(values.get("amount")).replace(",",".").split(".");
      const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
      if(!selectedPayment||selectedPayment.paymentId!==values.get("paymentId")){result.textContent=label("choosePayment");return;}
      if(cents>selectedPayment.remaining){result.textContent=label("tooMuch");return;}
      if(!window.confirm(label("confirmRefund")+"\n"+selectedPayment.requestCode+" · "+money(cents)))return;
    }
    if(!operation)operation=crypto.randomUUID();
    values.set("operationId",operation);
    const button=form.querySelector("button");button.disabled=true;
    try {
      if(k==="refunds")await send(paths[k],"POST",values);
      else {
        const body=Object.fromEntries(values);
        if(k==="bank"||k==="contact")body.version=version;
        await send(paths[k],k==="bank"||k==="contact"?"PUT":"POST",body);
      }
      if(current!==ticket)return;
      if(["deposits","withdrawals","refunds"].includes(k))document.dispatchEvent(new CustomEvent("if-accounting-saved"));
      await load();if(current+1===ticket&&!result.textContent)result.textContent=label("saved");
    }catch{if(current===ticket)result.textContent=label("conflict");}finally{if(current===ticket)button.disabled=false;}
  });
  document.addEventListener("if-session",e=>{
    ++sessionEpoch;clearPicker();sessionRole=e.detail?.role??null;renewalOffset=0;
    ++clientTicket;++dashboardTicket;clientOffset=0;clientQuery="";
    for(const id of ["insights-list","clients-list","clients-detail","agents-list"])by(id).replaceChildren();
    for(const id of ["insights-panel","clients-panel"])by(id).hidden=!["admin","agent"].includes(sessionRole);
    by("agents-panel").hidden=sessionRole!=="admin";
    if(["admin","agent"].includes(sessionRole)){insights();clients();}
    if(sessionRole==="admin")agents();
    by("issued-recovery-code").value="";by("recovery-output").hidden=true;
    panel.hidden=e.detail?.role!=="admin";++ticket;
    by("reports-panel").hidden=!["admin","agent"].includes(e.detail?.role);
    by("renewals-panel").hidden=!["admin","agent"].includes(sessionRole);
    by("notifications-panel").hidden=sessionRole!=="admin";
    by("archives-panel").hidden=sessionRole!=="admin";
    if(["admin","agent"].includes(sessionRole))renewals();else by("renewals-list").replaceChildren();
    if(sessionRole==="admin")notifications();else by("notifications-list").replaceChildren();
    if(sessionRole==="admin")archives();else by("archives-list").replaceChildren();
    if(!panel.hidden)load();else{directoryRequest?.abort();insurers=new Map();fields.replaceChildren();list.replaceChildren();operation=null;result.textContent="";}
  });
  by("renewals-more").addEventListener("click",()=>{renewalOffset+=100;renewals();});
  by("insights-refresh").addEventListener("click",insights);
  by("clients-search").addEventListener("submit",e=>{e.preventDefault();clientQuery=e.target.elements.q.value.trim();clientOffset=0;clients();});
  by("clients-prev").addEventListener("click",()=>{clientOffset=Math.max(0,clientOffset-50);clients();});
  by("clients-next").addEventListener("click",()=>{clientOffset+=50;clients();});
  by("reports-form").elements.month.value=new Date(Date.now()+10800000).toISOString().slice(0,7);
  for(const [id,endpoint] of [["reports-form","/api/admin/reports/monthly"],["export-form","/api/admin/exports/dossiers"]]){
    by(id).addEventListener("submit",async e=>{
      e.preventDefault();const epoch=sessionEpoch,data=Object.fromEntries(new FormData(e.target)),params=new URLSearchParams();
      if(id==="reports-form"){const [year,month]=String(data.month).split("-");params.set("year",year);params.set("month",month);}
      else for(const [key,value] of Object.entries(data))if(value)params.set(key,value);
      try{
        const r=await fetch(endpoint+"?"+params,{credentials:"same-origin"});if(!r.ok)throw Error();
        const blob=await r.blob();if(epoch!==sessionEpoch)return;
        const url=URL.createObjectURL(blob),a=document.createElement("a");
        a.href=url;a.download=id==="reports-form"?"rapport-"+data.month+".pdf":"dossiers.xlsx";a.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);by("reports-result").textContent="";
      }catch{by("reports-result").textContent=label("conflict");}
    });
  }
  by("language").addEventListener("change",()=>{
    for(const option of kind.options)option.textContent=label(option.value);
    for(const el of fields.children)el.firstElementChild.textContent=label(el.dataset.key);
    const company=form.elements.insuranceCompanyId;
    if(company)pricingDirectory.populate(company,insurers,company.value);
    translatePickerFields?.();
  });
  let bankRequest=0;
  document.addEventListener("if-tracking",async e=>{
    const ticket=++bankRequest;
    const target=by("bank-details");target.textContent="";
    if(!["waiting_payment","payment_rejected"].includes(e.detail))return;
    try{
      const data=await send("/api/bank-settings","GET");
      if(ticket===bankRequest)target.textContent=[data.beneficiary,data.bankName,data.iban].join(" · ");
    }catch{if(ticket===bankRequest)target.textContent=t("bankUnavailable");}
  });
  send("/api/contact-settings","GET").then(data=>{
    if(/^\d{5,25}$/.test(data.whatsappNumber)){
      const link=by("contact-link");link.href="https://wa.me/"+data.whatsappNumber;link.rel="noopener noreferrer";link.hidden=false;
    }
  }).catch(()=>{});
})();
