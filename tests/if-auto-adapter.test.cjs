const test=require('node:test'),assert=require('node:assert/strict');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os'),path=require('node:path');
const origin='https://skylinegroupsigorta.com';
const client={passport:'SYNTHETIC',firstName:'TEST',lastName:'EXEMPLE',birthDate:'2000-01-01',gender:'Male',nationality:'CM',startDate:'2027-01-01',durationYears:2,province:'TEST',district:'TEST',address:'TEST'};
const fieldNames=['passport','birthDate','firstName','lastName','gender','nationality','startDate','duration','province','district','address'];
const selectors={username:'username',password:'password',authenticatedMarker:'logged-in',fields:Object.fromEntries(fieldNames.map(k=>[k,{selector:k,kind:'fill'}])),quoteTable:'quote-table',quoteRows:'quote-rows',quoteCells:{},historyTable:'history-table',historyRows:'history-rows',historyCells:Object.fromEntries(['policyNumber','fullName','start','status'].map(k=>[k,k])),downloadButton:'download'};
const rules={nationalityOptions:{cm:'Kamerun'},approvedProducts:['GIG ECO','Demir ECO'],maxCents:100000,balanceCents:150000};
const annual=[{policyNumber:'TEST-1',fullName:'TEST EXEMPLE',start:'2027-01-01',status:'Onaylandı'},{policyNumber:'TEST-2',fullName:'TEST EXEMPLE',start:'2028-01-01',status:'Onaylandı'}];
function fakePage({redirect=false,redirectOnFill=false,duplicate='',history=[...annual].reverse(),changed=false,filePath}={}){
 let url='',dialogHandler,downloadIndex=0;
 const actions=[];
 const quotes=[{id:'a',product:'GIG ECO',available:true,tahsilat:'828 ₺'},{id:'b',product:'Demir ECO',available:true,tahsilat:'996 ₺'}];
 const locator=(selector,row=null)=>({
  waitFor:async()=>{},count:async()=>selector===duplicate?2:1,
  fill:async value=>{actions.push(['fill',selector,value]);if(redirectOnFill)url='https://example.invalid/';},
  click:async()=>{actions.push(['click',selector,row]);},
  selectOption:async value=>actions.push(['select',selector,value]),
  evaluateAll:async()=>selector==='quote-rows'?quotes:history.map((r,index)=>({...r,index})),
  nth:index=>locator(selector,index),
  locator:child=>locator(child,row),
  innerText:async()=>changed&&selector==='policyNumber'?'OTHER':history[row]?.[selector]
 });
 return {actions,page:{goto:async target=>{url=redirect?'https://example.invalid/':target;},url:()=>url,locator,getByRole:(_role,opts)=>locator(opts.name),on:(name,fn)=>{if(name==='dialog')dialogHandler=fn;},setDefaultTimeout:()=>{},waitForEvent:async name=>{assert.equal(name,'download');downloadIndex++;return {path:async()=>filePath};}},dialog:()=>dialogHandler,downloads:()=>downloadIndex};
}
test('Skyline adapter previews two-year quote without touching purchase or inactive kimlik input',async()=>{
 const {previewQuote,loginForAuthorizedTest}=await import('../workers/skyline/adapter.mjs');
 const f=fakePage();await loginForAuthorizedTest(f.page,selectors,{username:'TEST',password:'TEST'});
 let dismissed=0;f.dialog()({dismiss:async()=>{dismissed++;},accept:async()=>{throw Error('purchase not permitted');}});assert.equal(dismissed,1);
 const result=await previewQuote(f.page,selectors,client,rules);
 assert.equal(result.purchasePerformed,false);assert.equal(result.offer.cents,82800);
 assert.deepEqual(f.actions.filter(x=>x[0]==='click').map(x=>x[1]),['Giriş Yap','Fiyatları gör']);
 assert(f.actions.some(x=>x[1]==='duration'&&x[2]==='2 yıl'));
 assert(!f.actions.some(x=>x[1]==='kimlik'));
});
test('Skyline adapter stops on wrong origin, duplicate selector, or redirect mid-form',async()=>{
 const {previewQuote}=await import('../workers/skyline/adapter.mjs');
 for(const opts of [{redirect:true},{duplicate:'passport'},{redirectOnFill:true}]){
  const f=fakePage(opts);await assert.rejects(()=>previewQuote(f.page,selectors,client,rules));
  assert(!f.actions.some(x=>x[0]==='click'));
 }
});
test('Skyline history adapter returns two PDFs in coverage order and blocks changed or missing rows',async()=>{
 const {recoverExistingPolicies}=await import('../workers/skyline/adapter.mjs');
 const dir=await mkdtemp(path.join(tmpdir(),'if-auto-test-'));
 try {
  const filePath=path.join(dir,'synthetic.pdf');await writeFile(filePath,'%PDF-1.7\nsynthetic header only');
  const f=fakePage({filePath});const result=await recoverExistingPolicies(f.page,selectors,annual);
  assert.deepEqual(result.map(x=>[x.year,x.policyNumber]),[[1,'TEST-1'],[2,'TEST-2']]);assert.equal(f.downloads(),2);
  for(const opts of [{history:[annual[0]]},{changed:true}]){
   const bad=fakePage({...opts,filePath});await assert.rejects(()=>recoverExistingPolicies(bad.page,selectors,annual));assert.equal(bad.downloads(),0);
  }
  await writeFile(filePath,'<html>not a PDF</html>');
  await assert.rejects(()=>recoverExistingPolicies(fakePage({filePath}).page,selectors,annual),/Invalid policy PDF/);
 } finally {await rm(dir,{recursive:true,force:true});}
});
