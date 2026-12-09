const test=require('node:test'),assert=require('node:assert/strict'),{loadTs}=require('./load-ts.cjs');
const requestId='10000000-0000-4000-8000-000000000001',operationId='10000000-0000-4000-8000-000000000002';
test('Dossier WhatsApp button authenticates, uses the server-selected event and never sends a replay twice',async()=>{
 let allowed=false,claimed=true,sends=0,fail=false,rpcError=null;const calls=[];
 const event={id:'event',lease_token:'lease',status:'sent',template:'policy_available',payload:{phoneNumber:'905551234567',matricule:'TEST'}};
 const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{claimed,event},error:rpcError};}};
 const {POST}=loadTs('app/api/admin/requests/[id]/whatsapp/route.ts',{
  '@/lib/auth/requireApiRole':{requireApiRole:async roles=>{assert.deepEqual(roles,['admin','agent']);return allowed?{success:true,role:'agent',user:{id:'authenticated-actor'}}:{success:false,response:new Response(null,{status:401})};}},
  '@/lib/supabase/service':{createServiceClient:()=>db},
  '@/lib/notifications/processOutbox':{processClaimedNotification:async received=>{sends++;assert.equal(received,event);return fail?{sent:0,failed:1,error:'Meta a refusé l’envoi (code 131026).'}:{sent:1,failed:0,error:null};}},
 });
 const run=(extra={},origin='https://site.test')=>POST(new Request('https://site.test/api',{method:'POST',headers:{origin},body:JSON.stringify({operationId,...extra})}),{params:Promise.resolve({id:requestId})});
 assert.equal((await run()).status,401);assert.equal(calls.length,0);allowed=true;
 assert.equal((await run({},'https://evil.test')).status,403);assert.equal(calls.length,0);
 assert.equal((await run({operationId:'invalid'})).status,400);assert.equal(calls.length,0);
 const response=await run({actorId:'attacker',phoneNumber:'WRONG'});assert.equal(response.status,200);assert.match((await response.json()).message,/réception reste à confirmer/);
 assert.deepEqual(calls[0],{name:'claim_policy_notification',args:{p_request_id:requestId,p_actor_id:'authenticated-actor',p_operation_id:operationId}});assert.equal(sends,1);
 claimed=false;assert.equal((await run()).status,200);assert.equal(sends,1);event.status='processing';assert.equal((await run()).status,202);assert.equal(sends,1);
 claimed=true;fail=true;const failure=await run();assert.equal(failure.status,502);assert.match((await failure.json()).error,/131026/);
 rpcError={code:'42501',message:'Accès refusé.'};assert.equal((await run()).status,403);assert.equal(sends,2);
 rpcError={code:'P0001',message:'Attendez une minute.'};const cooldown=await run();assert.equal(cooldown.status,409);assert.equal((await cooldown.json()).retryAfter,60);assert.equal(sends,2);
});

test('Manual and automatic sends share the same client/partner templates and provider recording',async()=>{
 const finished=[],sent=[];
 const db={rpc:async(name,args)=>{assert.equal(name,'finish_notification_result');finished.push(args);return {data:true};}};
 const {processClaimedNotification}=loadTs('lib/notifications/processOutbox.ts',{
  '@/lib/supabase/service':{createServiceClient:()=>db},
  '@/lib/whatsapp/sendWhatsAppMessage':{sendWhatsAppMessage:async p=>{sent.push(['client',p]);return {messages:[{id:'client-id'}]};},sendPartnerWhatsAppMessage:async p=>{sent.push(['partner',p]);return {messages:[{id:'partner-id'}]};}},
 });
 for(const template of ['policy_available','partner_policy_available'])assert.equal((await processClaimedNotification({id:template,lease_token:'lease',template,payload:{phoneNumber:'905551234567',matricule:'TEST',firstName:'Client',preferredLanguage:'tr',partnerName:'Partner',clientName:'Client'}})).sent,1);
 assert.equal(sent[0][1].preferredLanguage,'tr');assert.equal(sent[1][1].partnerName,'Partner');assert.equal(sent[0][1].eventId,'lease');assert.deepEqual(finished.map(row=>row.p_provider_id),['client-id','partner-id']);
});

test('Preview accepts PDF/images but rejects HTML, expired access and active formats',async()=>{
 const {loadDocumentPreview}=loadTs('lib/browser/loadDocumentPreview.ts'),original=global.fetch;
 try{
  global.fetch=async()=>new Response('%PDF-1.7 test',{headers:{'content-type':'application/octet-stream'}});
  assert.equal((await loadDocumentPreview('/authorized',new AbortController().signal)).type,'application/pdf');
  global.fetch=async()=>new Response(new Uint8Array([0x89,0x50,0x4e,0x47,13,10,26,10]));
  assert.equal((await loadDocumentPreview('/authorized',new AbortController().signal)).type,'image/png');
  global.fetch=async()=>new Response('<html>Sign in</html>');await assert.rejects(()=>loadDocumentPreview('/expired',new AbortController().signal),/format/);
  global.fetch=async()=>new Response(null,{status:403});await assert.rejects(()=>loadDocumentPreview('/private',new AbortController().signal),/session/);
 }finally{global.fetch=original;}
});

test('Partner document links check current ownership before issuing a fresh signed URL',async()=>{
 let allowed=false,dossier=true,document=true,signs=0;const filters=[];
 const db={from:table=>{const q={select:()=>q,eq:(key,value)=>{filters.push([table,key,value]);return q;},maybeSingle:async()=>({data:table==='insurance_requests'?(dossier?{id:requestId}:null):(document?{storage_path:'private/file.pdf'}:null)})};return q;},storage:{from:()=>({createSignedUrl:async(path,seconds)=>{signs++;assert.equal(path,'private/file.pdf');assert.equal(seconds,300);return {data:{signedUrl:'https://storage.test/private?token=example'}};}})}};
 const {GET}=loadTs('app/api/partner/requests/[id]/documents/[documentId]/route.ts',{
  '@/lib/auth/requireApiPartner':{requireApiPartner:async()=>allowed?{success:true,partner:{id:'own-partner'}}:{success:false,response:new Response(null,{status:401})}},
  '@/lib/supabase/service':{createServiceClient:()=>db},
 });
 const run=()=>GET(new Request('https://site.test'),{params:Promise.resolve({id:requestId,documentId:'document'})});
 assert.equal((await run()).status,401);assert.equal(signs,0);allowed=true;dossier=false;assert.equal((await run()).status,404);assert.equal(signs,0);
 dossier=true;document=false;assert.equal((await run()).status,404);assert.equal(signs,0);
 document=true;const response=await run();assert.equal(response.status,302);assert.match(response.headers.get('Cache-Control'),/no-store/);assert.equal(signs,1);
 assert(filters.some(([table,key,value])=>table==='insurance_requests'&&key==='partner_id'&&value==='own-partner'));
 assert(filters.some(([table,key,value])=>table==='uploaded_documents'&&key==='request_id'&&value===requestId));
});
