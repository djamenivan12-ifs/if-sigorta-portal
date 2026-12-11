import test from "node:test";
import assert from "node:assert/strict";
import {proposeCompression} from "./compression-preview.mjs";
const file={size:1000000,type:"image/jpeg"};
const options={kind:"passport",retentionApproved:true};
function codec(size=400000,dimensions=[2000,1500]){
 return {decode:async()=>({width:dimensions[0],height:dimensions[1],close(){}}),encode:async()=>({size,type:"image/jpeg"})};
}
test("candidate requires review and preserves original",async()=>{const r=await proposeCompression(file,{...options,codec:codec()});assert.equal(r.status,"review_required");assert.equal(r.original,file);assert.equal(r.candidateBytes,400000)});
test("retention not approved, receipts, PDFs and PNGs remain unchanged",async()=>{for(const [f,o] of [[file,{...options,retentionApproved:false}],[file,{...options,kind:"payment_receipt"}],[{...file,type:"application/pdf"},options],[{...file,type:"image/png"},options]]){const r=await proposeCompression(f,{...o,codec:codec()});assert.equal(r.status,"keep_original");assert.equal(r.original,f);assert.equal(r.candidate,null)}});
test("small, invalid, oversize and low savings retain originals",async()=>{for(const [f,c] of [[{...file,size:400000},codec()],[{...file,size:0},codec()],[{...file,size:11000000},codec()],[file,codec(900000)],[file,codec(400000,[10000,10000])]])assert.equal((await proposeCompression(f,{...options,codec:c})).status,"keep_original")});
test("codec failure retains original",async()=>{assert.equal((await proposeCompression(file,{...options,codec:{decode:async()=>{throw Error()}}})).reason,"compression_failed")});
test("dimension mismatch retains original",async()=>{let n=0;const c=codec();c.decode=async()=>({width:++n===1?2000:1000,height:1500,close(){}});assert.equal((await proposeCompression(file,{...options,codec:c})).reason,"dimension_mismatch")});
