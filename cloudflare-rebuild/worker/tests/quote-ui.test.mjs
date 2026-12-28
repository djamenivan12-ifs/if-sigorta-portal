import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const client = readFileSync(new URL("../public/app.js",import.meta.url),"utf8");
const amount = (locale,n) => new Intl.NumberFormat(locale,{style:"currency",currency:"TRY"}).format(n);

// Exercise the actual client event handlers without a browser session or live data.
function quoteClient(reply) {
  const fields = new Map(), calls = [];
  const element = () => ({
    events:{}, dataset:{}, children:[],
    elements:{namedItem:field,get file(){return field("file")},get q(){return field("q")}},
    addEventListener(key,callback){this.events[key]=callback},
    querySelector(){return field("button")},
    append(...nodes){this.children.push(...nodes)},
    replaceChildren(...nodes){this.children=nodes},
    set textContent(value){this.children=[];this.value=value},
    get textContent(){return this.children.length?this.children.map(c=>c.textContent).join(""):this.value||""},
    reset(){},remove(){}
  });
  function field(key) {
    if(!fields.has(key))fields.set(key,element());
    return fields.get(key);
  }
  const result = field("quote-result"), form = field("quote-form");
  const document = {
    documentElement:{},getElementById:field,createElement:element,addEventListener(){},dispatchEvent(){},
    querySelectorAll(q){
      if(q==="[data-try-minor]")return result.children.filter(n=>n.dataset.tryMinor);
      if(q==="[data-i18n]")return result.children.filter(n=>n.dataset.i18n);
      return [];
    }
  };
  const context={URLSearchParams,location:{search:""},document,CustomEvent:class{},Option:class{},
    FormData:class extends Map {constructor(){super([["duration","2"],["birthDate","1998-01-01"]])}},
    async fetch(path,init){
      if(path==="/api/catalog/provinces")return Response.json({data:[]});
      calls.push([path,JSON.parse(init.body)]);
      return reply();
    }};
  runInNewContext(client,context);
  return {
    result,calls,submit:()=>form.events.submit({preventDefault(){}}),
    edit:name=>form.events[name](),
    lang:value=>field("language").events.change({target:{value}}),
    partner:()=>runInNewContext('currentUser = {role:"partner"}',context),
    logout:()=>runInNewContext("showSession(null)",context)
  };
}
test("a calculated quote follows the selected locale without another API call",async()=>{
  const ui=quoteClient(()=>Response.json({price:1280.45,available:true}));
  await ui.submit();
  for(const lang of ["fr","en","tr","fr"]){
    ui.lang(lang);
    assert.equal(ui.result.textContent,amount(lang,1280.45));
  }
  assert.deepEqual(ui.calls,[["/api/insurance/price",{duration:2,birthDate:"1998-01-01"}]]);
  ui.edit("change");
  ui.lang("en");
  assert.equal(ui.result.textContent,"");
});
test("changing quote inputs cancels both successful and failed late results",async()=>{
  for(const event of ["input","change","reset"]){
    for(const status of [200,429]){
      const pending=Promise.withResolvers();
      const ui=quoteClient(()=>pending.promise);
      const submit=ui.submit();
      ui.edit(event);
      pending.resolve(Response.json({price:120,available:true},{status}));
      await submit;
      ui.lang("tr");
      assert.equal(ui.result.textContent,"");
    }
  }
});
test("partner prices do not return after logout or a language change",async()=>{
  const ui=quoteClient(()=>Response.json({price:102.50,available:true}));
  ui.partner();
  await ui.submit();
  assert.equal(ui.calls[0][0],"/api/partner/insurance/price");
  assert.equal(ui.result.textContent,amount("fr",102.50));
  ui.logout();
  ui.lang("en");
  assert.equal(ui.result.textContent,"");
});
test("unavailable quotes and errors translate and never show a zero or malformed amount",async()=>{
  for(const response of [Response.json({available:false}),Response.json({price:null,available:true}),
    Response.json({available:true,price:0}),Response.json({},{status:429})]){
    const ui=quoteClient(()=>response);
    await ui.submit();
    const fr=ui.result.textContent;
    assert.ok(fr && !/TRY|NaN/.test(fr));
    ui.lang("tr");
    assert.ok(ui.result.textContent && ui.result.textContent!==fr);
  }
});
