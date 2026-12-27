// The directory belongs to the open form. Do not cache staff data across sessions.
const pricingDirectory = (() => {
  const labels = {
    select:["Choisir…","Select…","Seçin…"],
    inactive:["Inactif","Inactive","Etkin değil"],
    emptyInsurer:["Ajoutez d’abord un assureur actif.","Add an active insurer first.","Önce etkin bir sigortacı ekleyin."],
    emptyPartner:["Ajoutez d’abord un partenaire actif.","Add an active partner first.","Önce etkin bir ortak ekleyin."]
  };
  function label(key) { return labels[key][["fr","en","tr"].indexOf(language)]; }
  function name(row) { return row.code ? row.name+" · "+row.code : row.name; }
  async function load(type,signal) {
    const rows=new Map();
    for(let offset=0;offset<=999999;offset+=200){
      const response=await fetch("/api/admin/pricing/"+type+"-options?offset="+offset,{credentials:"same-origin",signal});
      if(!response.ok)throw Error("directory unavailable");
      const page=await response.json();
      for(const row of page.rows)rows.set(row.id,row);
      if(!page.hasMore)return rows;
    }
    throw Error("directory incomplete");
  }
  function populate(select,rows,current="") {
    // Preserve a disabled company's historical rate when viewing it.
    const choices=[];
    for(const row of rows.values()){
      if(row.is_active || row.id===current){
        const title=name(row)+(row.is_active?"":" ("+label("inactive")+")");
        choices.push(new Option(title,row.id));
      }
    }
    const empty=select.name==="partner_id"?"emptyPartner":"emptyInsurer";
    const prompt=new Option(label(choices.length?"select":empty),"");
    prompt.disabled=true;
    select.replaceChildren(prompt,...choices);
    select.required=true;
    select.value=rows.has(current)?current:"";
  }
  return {load,populate,name};
})();
