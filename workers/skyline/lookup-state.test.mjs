import test from "node:test";
import assert from "node:assert/strict";
import { classifyLookupTransition } from "./lookup-state.mjs";
const keys=["birthDate","firstName","lastName","gender","nationality"];
const shape=(nonempty,disabled)=>Object.fromEntries(keys.map(k=>[k,{nonempty,disabled}]));
test("Skyline recognized customer matches observed locked identity signature",()=>{
 assert.equal(classifyLookupTransition(shape(false,false),{...shape(true,true),address:{nonempty:false,disabled:false}}),"found_signature");
});
test("empty or partial results never imply an unknown customer",()=>{
 assert.equal(classifyLookupTransition(shape(false,false),shape(false,false)),"unresolved_empty");
 assert.equal(classifyLookupTransition(shape(false,false),{...shape(true,true),nationality:{nonempty:true,disabled:false}}),"unresolved_partial");
 assert.equal(classifyLookupTransition(shape(false,false),{...shape(true,true),firstName:{status:"ambiguous"}}),"unresolved_partial");
});
test("existing or incomplete baseline cannot be reused for another identity",()=>{
 assert.equal(classifyLookupTransition(shape(true,true),shape(true,true)),"invalid_baseline");
 assert.equal(classifyLookupTransition({},shape(true,true)),"invalid_baseline");
});
