const test=require('node:test'),assert=require('node:assert/strict');const {loadTs}=require('./load-ts.cjs');
const {archiveCancelledBatch,sha256}=loadTs('lib/archives/worker.ts');
const {mergeArchivedRows}=loadTs('lib/archives/read.ts');
test('Archive transfer preserves financial rows without double counting during a concurrent read',()=>{const live=[{id:'p1',amount:50}];mergeArchivedRows(live,[{id:'p1',amount:50},{id:'p2',amount:20}]);assert.equal(live.length,2);assert.equal(live[1].archived,true);assert.equal(live.reduce((n,p)=>n+p.amount,0),70);});
function worker({missing=false,corrupt=false,conflict=false,uploadError=false,existing=false}={}) {
 let finalized=0,stored;
 const snapshot={request:{id:'request',status:'cancelled'},uploaded_documents:[{storage_path:'request/passport/file'}]};
 const db={
  rpc:async(name,args)=>{
   if(name==='claim_cancelled_archives')return {data:[{request_id:'request'}]};
   if(name==='cancelled_request_snapshot')return {data:snapshot};
   if(name==='finalize_cancelled_archive'){
    assert.deepEqual(args.p_snapshot,snapshot);
    if(conflict)return {error:{code:'PT409'}};
    finalized++;return {data:true};
   }
   throw Error(name);
  },
  storage:{from(bucket){return {
   upload:async(path,text)=>{stored=text;return uploadError||existing?{error:{statusCode:existing?'400':'500'}}:{error:null};},
   download:async()=>{
    if(bucket!=='insurance-documents'&&uploadError)return {error:{}};
    if(bucket==='insurance-documents')return missing?{error:{}}:{data:new Blob(['attachment'])};
    return {data:new Blob([corrupt?'corrupted':stored])};
   },
  };}},
  from(){return {update(){return {eq:async()=>({})};}};},
 };
 return {db,finalized:()=>finalized};
}
test('Missing files, failed upload, changed snapshot or corrupt archive never permit deletion',async()=>{for(const opts of [{missing:true},{corrupt:true},{conflict:true},{uploadError:true}]){const w=worker(opts);assert.deepEqual(await archiveCancelledBatch(w.db),{archived:0,failed:1});assert.equal(w.finalized(),0);}});
test('Deletion follows successful upload and independent download/hash verification',async()=>{const w=worker();assert.deepEqual(await archiveCancelledBatch(w.db),{archived:1,failed:0});assert.equal(w.finalized(),1);assert.equal((await sha256(new TextEncoder().encode('test').buffer)).length,64);});
test('Archive downloads require admin before reading files',async()=>{const {GET}=loadTs('app/api/admin/archives/[id]/route.ts',{'@/lib/auth/requireApiRole':{requireApiRole:async roles=>{assert.deepEqual(roles,['admin']);return {success:false,response:new Response(null,{status:403})};}},'@/lib/supabase/service':{createServiceClient(){throw Error('must not read')}}});assert.equal((await GET(new Request('https://example.test'),{params:Promise.resolve({id:'any'})})).status,403);});

test('Production preview verifies archive without deleting any dossier',async()=>{const w=worker();const result=await archiveCancelledBatch(w.db,'request');assert.equal(result.archived,0);assert.equal(result.failed,0);assert.equal(result.previews.length,1);assert.equal(w.finalized(),0);});

test('Archived payments and refunds preserve accounting totals and references',async()=>{
 const snapshot={request:{id:'r',request_code:'REF',status:'cancelled',partner_id:null,insurance_company_id:'sky',actual_insurance_cost:100},payments:[{id:'p',request_id:'r',expected_amount:525,status:'confirmed',verified_at:'2026-09-01'}],client_refunds:[{id:'f',payment_id:'p',request_id:'r',amount:200,refund_date:'2026-09-24',created_at:'2026-09-24',created_by:'admin',reason:'TEST',reference:'TEST'}],insurance_policies:[]};
 const db={from(){const q={select(){return q},order(){return q},range:async()=>({data:[],error:null})};return q;},auth:{admin:{getUserById:async()=>({data:{user:{id:'admin',user_metadata:{}}}})}}};
 const {loadAccounting}=loadTs('lib/accounting/load.ts',{'@/lib/supabase/service':{createServiceClient:()=>db},'@/lib/archives/read':{financialArchives:async()=>[{snapshot}],mergeArchivedRows}});
 const result=await loadAccounting();const {accounting}=loadTs('lib/accounting/model.ts');const report=accounting(result,{from:'',to:'',company:''});
 assert.equal(report.collected,52500);assert.equal(report.refunded,20000);assert.equal(report.netCollected,32500);assert.equal(result.payments[0].archived,true);assert.equal(result.refunds[0].archived,true);assert.equal(result.history.find(h=>h.type==='payment').request_code,'REF');
});

test('A previously uploaded matching archive can be retried after a duplicate upload error',async()=>{const w=worker({existing:true});assert.deepEqual(await archiveCancelledBatch(w.db),{archived:1,failed:0});assert.equal(w.finalized(),1);});
