const test=require('node:test'),assert=require('node:assert/strict'),{loadTs}=require('./load-ts.cjs');
test('Acceptance is never displayed as proof of delivery',()=>{
 const {deliveryLabel}=loadTs('lib/notifications/deliveryLabel.ts');assert.match(deliveryLabel('sent',null),/non confirmée/);assert.equal(deliveryLabel('sent','delivered'),'Livraison confirmée');
});
test('Outbox records provider IDs and refuses success without one',async()=>{
 const ends=[];let result={messages:[{id:'wamid'}]};const db={rpc:async(name,args)=>name==='claim_notifications'?{data:[{id:'event',lease_token:'lease',template:'policy_available',payload:{phoneNumber:'905551234567',matricule:'TEST'}}]}:(ends.push(args),{data:true})};
 const {processOutbox}=loadTs('lib/notifications/processOutbox.ts',{'@/lib/supabase/service':{createServiceClient:()=>db},'@/lib/whatsapp/sendWhatsAppMessage':{sendWhatsAppMessage:async p=>{assert.equal(p.eventId,'lease');return result;}}});
 assert.deepEqual(await processOutbox(),{sent:1,failed:0});assert.equal(ends[0].p_provider_id,'wamid');result={};assert.deepEqual(await processOutbox(),{sent:0,failed:1});assert(ends[1].p_error);
});
test('Webhook rejects missing/invalid signature and retries unrecorded delivery callbacks',async()=>{
 const previous=process.env.WHATSAPP_APP_SECRET;process.env.WHATSAPP_APP_SECRET='test';let calls=0,fail=false;
 const {POST}=loadTs('app/api/webhooks/whatsapp/route.ts',{'@/lib/security/webhookSignature':{verifyWebhookSignature:(_body,signature)=>signature==='valid'},'@/lib/notifications/whatsappStatus':{recordWhatsAppStatuses:async()=>{calls++;if(fail)throw Error('db offline');}}});
 const run=signature=>POST(new Request('https://site.test',{method:'POST',headers:{'x-hub-signature-256':signature},body:'{}'}));
 assert.equal((await run('wrong')).status,403);assert.equal(calls,0);assert.equal((await run('valid')).status,200);fail=true;assert.equal((await run('valid')).status,503);
 if(previous===undefined)delete process.env.WHATSAPP_APP_SECRET;else process.env.WHATSAPP_APP_SECRET=previous;
});
test('Expiring maintenance diagnostics never expose data without its token',async()=>{
 const old={secret:process.env.NOTIFICATION_DIAGNOSTICS_SECRET,until:process.env.NOTIFICATION_DIAGNOSTICS_UNTIL};let calls=0;
 const {GET}=loadTs('app/api/maintenance/notification-diagnostics/route.ts',{'@/lib/notifications/diagnostics':{notificationDiagnostics:async()=>{calls++;return {ok:true};}}});
 process.env.NOTIFICATION_DIAGNOSTICS_SECRET='test-only';process.env.NOTIFICATION_DIAGNOSTICS_UNTIL=new Date(Date.now()+60000).toISOString();
 assert.equal((await GET(new Request('https://site.test'))).status,401);assert.equal(calls,0);
 assert.equal((await GET(new Request('https://site.test',{headers:{authorization:'Bearer test-only'}}))).status,200);
 process.env.NOTIFICATION_DIAGNOSTICS_UNTIL='2000-01-01';assert.equal((await GET(new Request('https://site.test',{headers:{authorization:'Bearer test-only'}}))).status,404);assert.equal(calls,1);
 for(const [key,value] of [['NOTIFICATION_DIAGNOSTICS_SECRET',old.secret],['NOTIFICATION_DIAGNOSTICS_UNTIL',old.until]])if(value===undefined)delete process.env[key];else process.env[key]=value;
});
test('Notification action is shown only to an authorized dossier operator',async()=>{
 const db={from:()=>({select:()=>({eq:()=>({in:()=>({order:()=>({limit:()=>({maybeSingle:async()=>({data:{status:'sent',delivery_status:null}})})})})})})})};
 const React=require('react');
 const Component=loadTs('components/admin/requests/PolicyNotification.tsx',{'@/lib/supabase/service':{createServiceClient:()=>db},'@/components/admin/requests/SendPolicyNotificationButton':{__esModule:true,default:()=>React.createElement('button',null,'Envoyer la notification WhatsApp')}}).default;
 const {renderToStaticMarkup}=require('react-dom/server');const props={requestId:'test',phone:'+905551234567',partner:false,canSend:true};
 const html=renderToStaticMarkup(await Component(props));assert.match(html,/Envoyer la notification WhatsApp/);assert.doesNotMatch(html,/wa.me/);assert.match(html,/livraison non confirmée/);
 assert.doesNotMatch(renderToStaticMarkup(await Component({...props,canSend:false})),/Envoyer la notification WhatsApp/);
});

test('IF AUTO completion and alert mail use administrator, stable idempotency and escaped content; no duplicate WhatsApp',async t=>{
 const keys=['RESEND_API_KEY','ADMIN_NOTIFICATION_EMAIL','RESEND_FROM_EMAIL'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 t.after(()=>{for(const k of keys)if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];});
 process.env.RESEND_API_KEY='fixture-not-a-real-key';process.env.ADMIN_NOTIFICATION_EMAIL='admin@example.invalid';process.env.RESEND_FROM_EMAIL='test@example.invalid';
 const sent=[],finished=[];let mode='success',finishOk=true;
 const db={rpc:async(name,args)=>{assert.equal(name,'finish_notification_result');finished.push(args);return {data:finishOk};}};
 class FakeResend{constructor(key){assert.equal(key,'fixture-not-a-real-key');this.emails={send:async(message,options)=>{sent.push({message,options});if(mode==='throw')throw Error('PRIVATE_TRANSPORT_ERROR');if(mode==='refuse')return {error:{name:'rate_limit_exceeded'}};if(mode==='missing')return {data:{}};return {data:{id:'TEST-EMAIL-'+sent.length}};}};}}
 const {processClaimedNotification}=loadTs('lib/notifications/processOutbox.ts',{
  resend:{Resend:FakeResend},
  '@/lib/supabase/service':{createServiceClient:()=>db},
  '@/lib/whatsapp/sendWhatsAppMessage':{sendWhatsAppMessage:async()=>{throw Error('unexpected client notification');},sendPartnerWhatsAppMessage:async()=>{throw Error('unexpected partner notification');}}
 });
 const completed={id:'test-completion',lease_token:'lease-a',template:'if_auto_completed',payload:{requestCode:'TEST<script>',product:'GULF <ECO>',duration:'2',amount:'1200',cost:'828',margin:'372'}};
 const alert={id:'test-alert',lease_token:'lease-b',template:'if_auto_alert',payload:{requestCode:'TEST',code:'uncertain_purchase',phoneNumber:'DO_NOT_SEND'}};
 assert.equal((await processClaimedNotification(completed)).sent,1);
 assert.equal((await processClaimedNotification(alert)).sent,1);
 assert.equal(sent[0].message.to,'admin@example.invalid');assert.equal(sent[0].options.idempotencyKey,completed.id);
 assert.match(sent[0].message.html,/GULF &lt;ECO&gt;/);assert.doesNotMatch(sent[0].message.html,/<script>/);
 assert.match(sent[1].message.html,/ne pas relancer/);assert(!sent[1].message.html.includes('DO_NOT_SEND'));
 assert.deepEqual(finished.map(x=>x.p_provider_id),['TEST-EMAIL-1','TEST-EMAIL-2']);
 for(const fault of ['missing','throw','refuse']){
  mode=fault;
  const result=await processClaimedNotification(alert);assert.equal(result.failed,1);assert.equal(finished.at(-1).p_provider_id,null);assert(!result.error.includes('PRIVATE_TRANSPORT_ERROR'));
 }
 mode='success';finishOk=false;
 const count=sent.length;await assert.rejects(()=>processClaimedNotification(completed),/Vérifier avant relance/);assert.equal(sent.length,count+1);
});
