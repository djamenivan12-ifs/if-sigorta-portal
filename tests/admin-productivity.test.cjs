const test=require('node:test'),assert=require('node:assert/strict');
const {loadTs}=require('./load-ts.cjs');
const {nextRequestAction,missingRequestDocuments}=loadTs('lib/admin/requestGuidance.ts');
test('Dossier guidance respects claim-first workflow and identity document requirements',()=>{
 assert.match(nextRequestAction('payment_review',true).title,/Prendre en charge/);
 assert.equal(nextRequestAction('payment_review').href,'#section-4');
 assert.equal(nextRequestAction('policy_preparation').href,'#section-5');
 assert.deepEqual(missingRequestDocuments(['passport'],true),['kimlik_front','kimlik_back']);
 assert.deepEqual(missingRequestDocuments(['passport'],false),[]);
 assert.match(nextRequestAction('cancelled').description,/n’est plus à traiter/);
});
test('Stalled queues use actual progress, exclude client waiting and preserve agent scope',()=>{
 const {adminOverview}=loadTs('lib/dashboard/adminOverview.ts');
 const row=(id,status,agent='agent')=>({id,status,assigned_agent_id:agent,assigned_at:null,created_at:'2026-12-07T10:00:00Z',client:null});
 const data={role:'admin',userId:'admin',loadedAt:'2026-12-07T11:00:00Z',requests:[row('old','payment_review'),row('fresh','policy_preparation'),row('waiting','waiting_payment'),row('cancel','cancelled'),row('other','payment_review','other')],activities:[{request_id:'fresh',action:'policy_preparation_started',created_at:'2026-12-07T10:55:00Z'}],queue:[],payments:[],renewals:[]};
 assert.deepEqual(adminOverview(data,'today',[]).stalled.map(r=>r.id),['old','other']);
 assert.equal(adminOverview(data,'today',[],1440).stalled.length,0);
 assert.equal(adminOverview({...data,activities:null},'today',[]).stalled.length,0);
 assert.deepEqual(adminOverview({...data,role:'agent',userId:'agent'},'today',[]).stalled.map(r=>r.id),['old']);
});
test('Quick search enforces authentication, scope, bounded results, minimal fields and no caching',async()=>{
 let allowed=false,calls=0,actor,rate=true;
 const {GET}=loadTs('app/api/admin/search/route.ts',{
  '@/lib/auth/requireApiRole':{requireApiRole:async roles=>{assert.deepEqual(roles,['admin','agent']);return allowed?{success:true,user:{id:'agent-self'},role:'agent'}:{success:false,response:new Response(null,{status:403})};}},
  '@/lib/security/rateLimit':{consumeRateLimit:async()=>({allowed:rate,retryAfterSeconds:10})},
  '@/lib/admin/loadRequestPage':{loadRequestPage:async(id,filters,page,mode)=>{calls++;actor=id;assert.equal(page,1);assert.equal(mode,true);return {total:20,rows:Array.from({length:20},(_,i)=>({id:String(i),request_code:'IF-'+i,status:'payment_review',passport_number:'SECRET',client:{first_name:'Test',last_name:'Client'},partner:{company_name:'Test Partner'}}))};}},
 });
 const run=q=>GET(new Request('https://example.test/api/admin/search?q='+encodeURIComponent(q)+'&actor=other'));
 assert.equal((await run('client')).status,403);assert.equal(calls,0);
 allowed=true;assert.equal((await run('x')).status,200);assert.equal(calls,0);
 assert.equal((await run('x'.repeat(101))).status,400);assert.equal(calls,0);
 const response=await run('client');const body=await response.json();assert.equal(actor,'agent-self');assert.equal(body.rows.length,6);assert.equal(body.total,20);assert.equal(body.rows[0].passport_number,undefined);assert.equal(body.rows[0].partnerName,'Test Partner');assert.match(response.headers.get('Cache-Control'),/no-store/);
 rate=false;assert.equal((await run('client')).status,429);assert.equal(calls,1);
});
