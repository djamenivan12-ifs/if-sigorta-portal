const test = require('node:test');
const assert = require('node:assert/strict');
const {loadTs} = require('./load-ts.cjs');
const {savedFilters,readSavedViews,viewUrl} = loadTs('lib/admin/savedViews.ts');
test('Saved views exclude client searches, pagination and unknown parameters', () => {
 assert.deepEqual(savedFilters('dossiers',{q:'private-passport',page:'9',status:'payment_review',agent:'me',redirect:'https://example.org'}),{status:'payment_review',agent:'me'});
 assert.deepEqual(savedFilters('paiements',{status:'review',agent:'other',q:'private-name'}),{status:'review'});
});
test('Invalid storage is recoverable and saved views are bounded', () => {
 for(const raw of ['broken','null','{}','[null,12,{"filters":[]}]']) assert.deepEqual(readSavedViews('dossiers',raw),[]);
 const raw=JSON.stringify(Array.from({length:12},()=>({name:'x'.repeat(100),filters:{status:'payment_review',q:'private'}})));
 const views=readSavedViews('dossiers',raw);assert.equal(views.length,8);assert.equal(views[0].name.length,40);assert.equal(views[0].filters.q,undefined);
 assert.deepEqual(readSavedViews('dossiers','[{"name":"Search only","filters":{"q":"secret"}}]'),[]);
});
test('Views navigate to the correct listing with escaped filters and no stale page', () => {
 assert.equal(viewUrl('dossiers',{status:'payment_review',nationality:'A&B'}),'/admin/dossiers?status=payment_review&nationality=A%26B');
 assert.equal(viewUrl('paiements',{}),'/admin/paiements');
});
