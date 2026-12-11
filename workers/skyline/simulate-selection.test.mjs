import test from "node:test";
import assert from "node:assert/strict";
import {simulateSelection} from "./simulate-selection.mjs";
const prep={startDateVerified:true,endDateVerified:true};
const limits={mode:"simulation",approvedProducts:[{company:"GULF",product:"ECO"}],maxCents:50000,balanceCents:50000};
const offer=(row,cents,company,product,n=1)=>({row,cents,company,product,recognizedPurchaseControls:n});
const quote=(rows)=>({quotePerformed:true,purchasePerformed:false,lowestObservedCents:Math.min(...rows.map(r=>r.cents)),tables:[{rowCount:rows.length,rows:rows.map(r=>({row:r.row,cents:r.cents,valid:true}))}],offerStructure:[{truncated:false}],rankedOffers:rows});
const base=quote([offer(1,41400,"GULF","ECO"),offer(2,49800,"DEMİR","ECO"),offer(3,58100,"SOMPO",null)]);
test("candidate only, no purchase or verified funds",()=>{
 const out=simulateSelection(prep,base,limits);
 assert.equal(out.status,"candidate_identified");assert.equal(out.candidate.cents,41400);assert.equal(out.financialInputsVerified,false);assert.equal(out.purchasePerformed,false);
});
test("financial limit and balance failures",()=>{
 assert.equal(simulateSelection(prep,base,{...limits,maxCents:40000}).reason,"simulated_cost_limit");
 assert.equal(simulateSelection(prep,base,{...limits,balanceCents:40000}).reason,"simulated_insufficient_credit");
});
test("unknown cheaper row and duplicate product block",()=>{
 assert.equal(simulateSelection(prep,quote([offer(1,41400,"GULF","ECO"),offer(2,40000,"SOMPO",null)]),limits).reason,"unresolved_competitive_offer");
 assert.equal(simulateSelection(prep,quote([offer(1,41400,"GULF","ECO"),offer(2,45000,"GULF","ECO")]),limits).reason,"ambiguous_product_rows");
});
test("missing period, ambiguous controls and incomplete rows fail closed",()=>{
 assert.equal(simulateSelection({...prep,endDateVerified:false},base,limits).status,"blocked");
 assert.equal(simulateSelection(prep,quote([offer(1,41400,"GULF","ECO",2)]),limits).status,"blocked");
 assert.equal(simulateSelection(prep,{...base,rankedOffers:base.rankedOffers.slice(1)},limits).reason,"incomplete_quote");
});
