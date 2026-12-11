// Browser-side inspection: only fixed vocabulary and structural metadata leave the page.
// Never return input values, arbitrary DOM text, raw HTML, URLs, or session state.
export function describeControls(elements){
 const vocabulary=["Pasaport No","Pasaport Numarası","Pasaport","Passport No","Kimlik No","Kimlik Numarası","TC Kimlik No","T.C. Kimlik No","Yabancı Kimlik No","Kimlik","Doğum Tarihi","Adı","Ad","İsim","Soyadı","Soyad","Ad Soyad","Cinsiyet","Uyruk","Uyruğu","Ülke","Milliyet","Sigorta Başlangıç Tarihi","Poliçe Başlangıç Tarihi","Başlangıç Tarihi","Başlama Tarihi","Poliçe Başlama Tarihi","Sigorta Başlama Tarihi","Başlangıç","Poliçe Başlangıcı","Sigorta Bitiş Tarihi","Poliçe Bitiş Tarihi","Bitiş Tarihi","Bitiş","Poliçe Bitişi","Bitiş Tarih","Sigorta Süresi","Poliçe Süresi","Süre","Sigorta Ettiren","Sigortalı","İl","İlçe","Adres","Açık Adres","Mahalle","Erkek","Kadın","1 Yıl","2 Yıl","1 Yıllık","2 Yıllık","Seçiniz","Fiyatları gör","Fiyatları Gör","Belge yükle","Belge Yükle","Belgeden Doldur","Yeni Poliçe","Giriş Yap","Telefon","Telefon Numarası","E-posta","E-mail"];
 const normalize=v=>String(v??"").normalize("NFC").trim().replace(/^[*\s]+|[*:\s]+$/g,"").replace(/\s+/g," ").toLocaleLowerCase("tr");
 const known=new Map(vocabulary.map(v=>[normalize(v),v]));
 const safeLabel=v=>known.get(normalize(v))??null;
 const unique=values=>[...new Set(values.filter(Boolean))];
 const segment=e=>e.localName+":nth-of-type("+ (Array.from(e.parentElement?.children??[]).filter(x=>x.localName===e.localName).indexOf(e)+1)+")";
 const nearby=e=>{
  const result=[];
  let current=e;
  for(let depth=0;depth<4&&current.parentElement;depth++,current=current.parentElement){
   const parent=current.parentElement;
   if(parent.querySelectorAll("input:not([type=hidden]),select,textarea,[role=combobox]").length>2)break;
   for(const child of parent.children){
    if(child===current||child.contains(e)||child.matches("input,select,textarea,button,[role=combobox]")||child.querySelector("input,select,textarea,button,[role=combobox]"))continue;
    const label=safeLabel(child.textContent);
    if(label)result.push(label);
   }
   for(const node of parent.childNodes)if(node.nodeType===3)result.push(safeLabel(node.textContent));
  }
  return unique(result);
 };
 return elements.map((e,index)=>{
  const ariaIds=(e.getAttribute("aria-labelledby")??"").split(/\s+/).filter(Boolean);
  const labels=unique([...(Array.from(e.labels??[]).map(l=>safeLabel(l.textContent))),...ariaIds.map(id=>safeLabel(e.ownerDocument.getElementById(id)?.textContent)),safeLabel(e.getAttribute("aria-label"))]);
  const path=[];let p=e;
  while(p&&p.localName!=="body"&&path.length<12){path.unshift(segment(p));p=p.parentElement;}
  const visible=e.getClientRects().length>0&&getComputedStyle(e).visibility!=="hidden";
  const type=e.getAttribute("type");
  const allowedType=["text","date","radio","file","checkbox","number","email","tel","password","hidden","button","submit","search"];
  return {index,tag:e.localName,type:allowedType.includes(type)?type:null,visible,disabled:e.matches(":disabled,[aria-disabled=true]"),required:e.matches(":required,[aria-required=true]"),
    role:["combobox","textbox","radio","checkbox","button","listbox"].includes(e.getAttribute("role"))?e.getAttribute("role"):null,
    labels,placeholder:safeLabel(e.getAttribute("placeholder")),nearbyLabels:nearby(e),
    knownOptions:e.localName==="select"?unique(Array.from(e.options).map(o=>safeLabel(o.textContent))):[],
    optionCount:e.localName==="select"?e.options.length:null,
    structuralPath:p?.localName==="body"?"body > "+path.join(" > "):null};
 });
}
