const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {loadTs,root}=require('./load-ts.cjs');
const dates=loadTs('lib/validation/date.ts');
for(const invalid of ['2026-02-31','2025-02-29','2000-invalid','2026-1-01','',null])test('Reject invalid calendar date '+invalid,()=>assert.equal(dates.isValidDate(invalid),false));
test('Leap day remains valid',()=>assert.equal(dates.isValidDate('2024-02-29'),true));
test('Insurer year-based age is preserved before birthday',()=>assert.equal(dates.calculateInsuranceAge('2000-12-31',new Date(2026,8,13)),26));
test('Future birth in current year is rejected',()=>assert.equal(dates.calculateInsuranceAge('2026-12-31',new Date(2026,8,13)),null));
test('Age outside supported range is rejected',()=>assert.equal(dates.calculateInsuranceAge('1900-01-01',new Date(2026,8,13)),null));
const {hasOverlappingRanges}=loadTs('lib/insurance/priceRanges.ts');
test('Adjacent inclusive age boundaries cannot overlap',()=>assert.equal(hasOverlappingRanges([{minimumAge:0,maximumAge:18,isActive:true},{minimumAge:18,maximumAge:25,isActive:true}]),true));
test('Inactive historical ranges do not block current prices',()=>assert.equal(hasOverlappingRanges([{minimumAge:0,maximumAge:99,isActive:false},{minimumAge:0,maximumAge:17,isActive:true},{minimumAge:18,maximumAge:25,isActive:true}]),false));
const {verifyWebhookSignature}=loadTs('lib/security/webhookSignature.ts');
const body='{"object":"whatsapp_business_account"}',secret='test-only-secret',signature='sha256='+crypto.createHmac('sha256',secret).update(body).digest('hex');
test('Accept authentic webhook',()=>assert.equal(verifyWebhookSignature(body,signature,secret),true));
test('Reject tampered webhook',()=>assert.equal(verifyWebhookSignature(body+' ',signature,secret),false));
test('Reject absent or malformed webhook signatures without throwing',()=>{for(const s of [null,'sha256=ff','x'.repeat(71)])assert.equal(verifyWebhookSignature(body,s,secret),false);});
const {detectDocumentType}=loadTs('lib/security/fileSignature.ts');
test('PDF, PNG and JPEG content signatures accepted',()=>{assert.equal(detectDocumentType(Buffer.from('%PDF-1.7')),'application/pdf');assert.equal(detectDocumentType(Uint8Array.from([137,80,78,71,13,10,26,10])),'image/png');assert.equal(detectDocumentType(Uint8Array.from([255,216,255])),'image/jpeg');});
test('HTML renamed as PDF is rejected',()=>assert.equal(detectDocumentType(Buffer.from('<html>')) ,null));
const {collectRows}=loadTs('lib/supabase/collectRows.ts');
test('Pagination does not silently truncate at a server cap smaller than requested',async()=>{const source=Array.from({length:501},(_,i)=>i);const result=await collectRows((from)=>Promise.resolve({data:source.slice(from,from+100),error:null}));assert.deepEqual(result.data,source);});
test('A failed page does not return a misleading partial total',async()=>{let page=0;const result=await collectRows(()=>Promise.resolve(page++?{data:null,error:{message:'offline'}}:{data:[1,2],error:null}));assert.equal(result.error.message,'offline');assert.deepEqual(result.data,[]);});
const {normalizeActivityAction}=loadTs('lib/activity/normalizeAction.ts');
test('Current and legacy WhatsApp event names match',()=>{assert.equal(normalizeActivityAction('partner_policy_whatsapp_sent'),'whatsapp_sent');assert.equal(normalizeActivityAction('policy_whatsapp_failed'),'whatsapp_failed');assert.equal(normalizeActivityAction('request_created'),'request_created');});
const {NextResponse}=require('next/server');
function renewalRoute(kind,{role='agent',assigned='agent-a',status='pending',concurrent=false}={}){
 const writes=[];const db={rpc:async(name,args)=>{assert.equal(name,'update_renewal');assert.equal(args.p_actor,'agent-a');assert.equal(args.p_action,kind);const code=role==='agent'&&assigned&&assigned!=='agent-a'?'42501':concurrent||!['pending','contacted','interested'].includes(status)?'40001':null;if(code)return {data:null,error:{code}};if(status!=='interested')writes.push(args);return {data:{success:true,status},error:null};}};
 const route=loadTs('app/api/admin/renewals/[id]/'+kind+'/route.ts',{'@/lib/auth/requireApiRole':{requireApiRole:async()=>({success:true,role,user:{id:'agent-a'}})},'@/lib/supabase/service':{createServiceClient:()=>db}});return {run:()=>route.POST(new Request('http://localhost'),{params:Promise.resolve({id:'renewal'})}),writes};
}
test('Agent cannot change another agent renewal',async()=>{const r=renewalRoute('contact',{assigned:'agent-b'});assert.equal((await r.run()).status,403);assert.equal(r.writes.length,0);});
test('Unassigned renewal workflow remains available',async()=>assert.equal((await renewalRoute('contact',{assigned:null}).run()).status,200));
test('Admin retains access to assigned renewals',async()=>assert.equal((await renewalRoute('interest',{role:'admin',assigned:'agent-b'}).run()).status,200));
test('Contact cannot reset an interested renewal',async()=>{const r=renewalRoute('contact',{status:'interested'});assert.equal((await r.run()).status,200);assert.equal(r.writes.length,0);});
test('Terminal renewal cannot regress',async()=>{const r=renewalRoute('interest',{status:'completed'});assert.equal((await r.run()).status,409);assert.equal(r.writes.length,0);});
test('Concurrent renewal change is reported instead of logged as success',async()=>assert.equal((await renewalRoute('interest',{concurrent:true}).run()).status,409));
test('Notes creation rejects empty content before database access',async()=>{const route=loadTs('app/api/admin/clients/[id]/notes/route.ts',{'@/lib/auth/requireApiRole':{requireApiRole:async()=>({success:true,role:'agent',user:{id:'a'}})},'@/lib/supabase/service':{createServiceClient:()=>{throw Error('must not query');}}});assert.equal((await route.POST(new Request('http://localhost',{method:'POST',body:'{"content":"  "}'}),{params:Promise.resolve({id:'c'})})).status,400);});
test('Anonymous notes creation returns auth response',async()=>{const route=loadTs('app/api/admin/clients/[id]/notes/route.ts',{'@/lib/auth/requireApiRole':{requireApiRole:async()=>({success:false,response:NextResponse.json({error:'auth'},{status:401})})},'@/lib/supabase/service':{createServiceClient:()=>{throw Error('must not query');}}});assert.equal((await route.POST(new Request('http://localhost'),{params:Promise.resolve({id:'c'})})).status,401);});
// Exercise the actual pure request transition without mounting React or accessing storage.
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
const source=fs.readFileSync(root+'/context/InsuranceRequestContext.tsx','utf8'),sf=ts.createSourceFile('context.tsx',source,99,true);let pieces=[];
for(const node of sf.statements){if((ts.isFunctionDeclaration(node)&&['valueHasChanged','sessionReducer'].includes(node.name?.text))||(ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>d.name.getText(sf)==='initialRequestData')))pieces.push(node.getText(sf));}
const stateTools=vm.runInThisContext('(function(){'+ts.transpileModule(pieces.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';return {sessionReducer,initialRequestData};})()');
test('Canonical quote and new dossier id are adopted together',()=>{const {sessionReducer:r,initialRequestData:d}=stateTools;const next=r({requestData:d,pendingCancellation:null},{type:'update',values:{requestId:'new',requestCode:'CODE',calculatedPrice:750,calculatedAge:26}});assert.equal(next.requestData.requestId,'new');assert.equal(next.requestData.calculatedPrice,750);assert.equal(next.pendingCancellation,null);});
test('Editing an existing request preserves its cancellation credentials',()=>{const {sessionReducer:r,initialRequestData:d}=stateTools;const old={requestData:{...d,requestId:'old',requestCode:'OLD',whatsappNumber:'123'},pendingCancellation:null};const next=r(old,{type:'update',values:{duration:2}});assert.equal(next.requestData.requestId,'');assert.equal(next.pendingCancellation.requestId,'old');assert.equal(next.pendingCancellation.whatsappNumber,'123');assert.equal(old.requestData.requestId,'old');});
test('Receipt selection does not invalidate an existing dossier',()=>{const {sessionReducer:r,initialRequestData:d}=stateTools;const next=r({requestData:{...d,requestId:'old',requestCode:'OLD'},pendingCancellation:null},{type:'update',values:{paymentReceiptFile:{name:'receipt.pdf'}}});assert.equal(next.requestData.requestId,'old');});

const {verifyStoredDocument}=loadTs('lib/security/verifyStoredDocument.ts',{'@/lib/supabase/service':{createServiceClient:()=>{throw Error('unused');}}});
function storageMock(size,bytes){let downloads=0;return {db:{storage:{from(){return {list:async()=>({data:[{name:'document.pdf',metadata:{size}}],error:null}),download:async()=>{downloads++;return {data:new Blob([bytes]),error:null};}};}}},downloads:()=>downloads};}
test('Oversized storage metadata is rejected before download',async()=>{const m=storageMock(11*1024*1024,'%PDF-1.7');await assert.rejects(()=>verifyStoredDocument(m.db,'documents','pending/document.pdf'));assert.equal(m.downloads(),0);});
test('Stored document size must match metadata',async()=>{const m=storageMock(20,'%PDF-1.7');await assert.rejects(()=>verifyStoredDocument(m.db,'documents','pending/document.pdf'));});
test('PDF policy rejects image content even with a PDF filename',async()=>{const bytes=Uint8Array.from([255,216,255]);const m=storageMock(bytes.length,bytes);await assert.rejects(()=>verifyStoredDocument(m.db,'documents','pending/document.pdf',true));});
test('Valid stored PDF returns its actual type and size',async()=>{const m=storageMock(8,'%PDF-1.7');assert.deepEqual(await verifyStoredDocument(m.db,'documents','pending/document.pdf',true),{mimeType:'application/pdf',fileSize:8});});
function documentRoute({role='agent',assigned='agent-a',document=true}={}){
 let signed=0;
 const db={from(table){const q={select(){return q;},eq(){return q;},maybeSingle:async()=>({data:table==='insurance_requests'?{assigned_agent_id:assigned}:document?{storage_path:'request/policy.pdf'}:null,error:null})};return q;},storage:{from(){return {createSignedUrl:async()=>{signed++;return {data:{signedUrl:'https://example.test/document'},error:null};}};}}};
 const route=loadTs('app/api/admin/requests/[id]/documents/[documentId]/route.ts',{'@/lib/auth/requireApiRole':{requireApiRole:async()=>({success:true,role,user:{id:'agent-a'}})},'@/lib/supabase/service':{createServiceClient:()=>db}});
 return {run:()=>route.GET(new Request('http://localhost'),{params:Promise.resolve({id:'request',documentId:'doc'})}),signed:()=>signed};
}
test('Document download refuses another agent before signing',async()=>{const r=documentRoute({assigned:'agent-b'});assert.equal((await r.run()).status,404);assert.equal(r.signed(),0);});
test('Missing dossier document is not signed',async()=>{const r=documentRoute({document:false});assert.equal((await r.run()).status,404);assert.equal(r.signed(),0);});
test('Authorized document redirect is never cacheable',async()=>{const r=documentRoute();const response=await r.run();assert.equal(response.status,302);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(r.signed(),1);});
test('Administrator can download document assigned to another agent',async()=>assert.equal((await documentRoute({role:'admin',assigned:'agent-b'}).run()).status,302));

require('./price-payments.test.cjs');

require('./accounting.test.cjs');

require('./dashboard.test.cjs');

require('./navigation.test.cjs');

require('./nationality-rates.test.cjs');

require('./migration-compatibility.test.cjs');

require("./admin-audit.test.cjs");

require("./payment-decisions.test.cjs");

require("./remaining-functional.test.cjs");

require('./refunds.test.cjs');

require("./request-resume.test.cjs");

require("./direct-request-api.test.cjs");

require('./rpc-conflicts.test.cjs');

require("./admin-overview.test.cjs");
require('./admin-performance.test.cjs');

require('./admin-productivity.test.cjs');

require("./saved-views.test.cjs");

require("./notification-delivery.test.cjs");
require("./manual-policy-notification.test.cjs");

// Smart Mail links are scoped to an immutable receipt operation, never a generic redirect.
const smartMail=loadTs('lib/insurance/smartMail.ts');
const smartMailId='12345678-1234-4234-8234-123456789abc';
test('Smart Mail return is restricted to the exact admin payment review path',()=>{
 const path=smartMail.paymentReviewPath(smartMailId);
 assert.equal(smartMail.safePaymentReturn(path),path);
 for(const bad of [null,'https://evil.test','//evil.test','/admin/dashboard',path+'/extra',path+'?next=//evil.test',path+'%2F']) assert.equal(smartMail.safePaymentReturn(bad),null);
});
test('Smart Mail resolves the receipt operation only for the matching request',()=>{
 assert.equal(smartMail.receiptOperationKey(smartMailId,smartMailId+':receipt:pending/direct/payment/test'), 'receipt:pending/direct/payment/test');
 assert.equal(smartMail.receiptOperationKey(smartMailId,'other:receipt:pending'),null);
 assert.equal(smartMail.receiptOperationKey(smartMailId,smartMailId+':policy_available'),null);
});

const ifAutoControl=loadTs('lib/automation/control.ts');
test('IF AUTO owner is explicit and fail-closed; worker is not yet connected',()=>{
 const owner='12345678-1234-4234-8234-123456789abc';
 assert.equal(ifAutoControl.isIfAutoOwner(owner,owner),true);
 assert.equal(ifAutoControl.isIfAutoOwner(owner,undefined),false);
 assert.equal(ifAutoControl.isIfAutoOwner(owner,'invalid'),false);
 assert.equal(ifAutoControl.isIfAutoOwner(owner,crypto.randomUUID()),false);
 assert.equal(ifAutoControl.IF_AUTO_WORKER_READY,false);
 for(const bad of [null,{enabled:'true',revision:0},{enabled:true,revision:-1},{enabled:true,revision:1.5}])assert.equal(ifAutoControl.validIfAutoChange(bad),false);
 assert.equal(ifAutoControl.validIfAutoChange({enabled:false,revision:0}),true);
});
test('IF AUTO rejects non-admin access before database use',async()=>{
 const route=loadTs('app/api/admin/settings/if-auto/route.ts',{'@/lib/auth/requireApiRole':{requireApiRole:async()=>({success:false,response:NextResponse.json({error:'auth'},{status:403})})},'@/lib/supabase/service':{createServiceClient:()=>{throw Error('must not query');}}});
 assert.equal((await route.GET()).status,403);
 assert.equal((await route.PUT(new Request('https://ifsigorta.com',{method:'PUT'}))).status,403);
});

// IF AUTO Skyline rules: synthetic fixtures only, no network or real policies.
test('Skyline quotes compare Tahsilat in integer kurus and refuse ambiguity',async()=>{
 const m=await import('../workers/skyline/rules.mjs');
 for(const [s,v] of [['414 ₺',41400],['414,00 ₺',41400],['813.4 ₺',81340],['1.797,00 TL',179700]])assert.equal(m.parseTahsilat(s),v);
 for(const s of ['1.797 ₺','0 ₺','NaN','414 USD','414 ₺ / 690 ₺'])assert.throws(()=>m.parseTahsilat(s));
 const rows=[{id:'a',product:'GIG ECO',available:true,tahsilat:'414 ₺'},{id:'b',product:'Demir ECO',available:true,tahsilat:'498 ₺'},{id:'c',product:'unknown',available:true,tahsilat:'100 ₺'}];
 assert.equal(m.selectQuote(rows,['GIG ECO','Demir ECO'],50000,100000).id,'a');
 assert.throws(()=>m.selectQuote(rows,['GIG ECO'],40000,100000));
 assert.throws(()=>m.selectQuote(rows,['GIG ECO'],50000,10000));
 assert.throws(()=>m.selectQuote([...rows,rows[0]],['GIG ECO'],50000,100000));
});
test('Skyline Congo selection is scoped and approval gated',async()=>{
 const m=await import('../workers/skyline/rules.mjs');
 assert.throws(()=>m.skylineNationality('CG',{},false));
 const cg=m.skylineNationality('CG',{},true),cd=m.skylineNationality('CD',{},true);
 assert.equal(cg.selection,'Demokratik Kongo');assert.equal(cg.original,'CG');assert.equal(cg.requiresContractIdentityCheck,true);
 assert.equal(cd.selection,'Demokratik Kongo');assert.equal(cd.original,'CD');
 assert.equal(m.skylineNationality('CM',{cm:'Kamerun'}).selection,'Kamerun');
 assert.throws(()=>m.skylineNationality('unknown',{}));
});
test('Skyline confirmation and two-year reconciliation fail closed',async()=>{
 const m=await import('../workers/skyline/rules.mjs');
 const expected={company:'GULF SİGORTA ECO',fullName:'TEST EXEMPLE',period:'22.10.2027 – 22.10.2028',cents:41400};
 const message='Şirket : GULF SİGORTA ECO\nSigortalı : TEST EXEMPLE\nDönem : 22.10.2027 – 22.10.2028\nPrim : 690,00 ₺\nTAHSİLAT : 414,00 ₺\nÖdeme : Bayi kredisinden';
 assert.equal(m.validateConfirmation(message,expected),true);
 assert.throws(()=>m.validateConfirmation(message.replace('414,00','415,00'),expected));
 assert.throws(()=>m.validateConfirmation(message.replace('TEST EXEMPLE','OTHER'),expected));
 const a={policyNumber:'TEST-1',fullName:'TEST EXEMPLE',start:'22-10-2027',status:'Onaylandı'};
 const b={...a,policyNumber:'TEST-2',start:'22-10-2028'};
 assert.deepEqual(m.matchPolicies([b,a],[a,b]).map(x=>[x.policyNumber,x.year]),[['TEST-1',1],['TEST-2',2]]);
 assert.throws(()=>m.matchPolicies([a],[a,b]));assert.throws(()=>m.matchPolicies([a,a,b],[a,b]));
 const shared={...b,policyNumber:a.policyNumber};
 assert.deepEqual(m.matchPolicies([shared,a],[a,shared]).map(x=>[x.start,x.year]),[[a.start,1],[shared.start,2]]);
 assert.throws(()=>m.matchPolicies([a,{...a,fullName:'OTHER NAME'},shared],[a,shared]));
 assert.throws(()=>m.matchPolicies([a,shared],[a,a]));
});

require("./if-auto-adapter.test.cjs");
