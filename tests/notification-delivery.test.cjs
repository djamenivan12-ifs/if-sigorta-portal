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
