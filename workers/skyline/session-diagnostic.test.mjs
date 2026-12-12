import test from "node:test";
import assert from "node:assert/strict";
import {diagnoseSession,summarizeStorageCounts} from "./session-diagnostic.mjs";
const active={url:"https://skylinegroupsigorta.com/",loginVisible:false,challengeVisible:false,authenticatedMarkerVisible:true};
const expired={...active,url:"https://skylinegroupsigorta.com/login",loginVisible:true,authenticatedMarkerVisible:false};
const counts={secureCookies:2,nonSecureCookies:1,localStorageEntries:1,sessionStorageEntries:3,indexedDbDatabases:0,raw:"secret"};
function fixture(reload=active,newTab=active){const calls=[];return {calls,observeInitial:async()=>{calls.push("initial");return active;},readCounts:async()=>{calls.push("counts");return counts;},reloadAndObserve:async()=>{calls.push("reload");return reload;},newTabAndObserve:async()=>{calls.push("tab");return newTab;}};}
test("only counts are reported and context test is ordered",async()=>{const f=fixture();const r=await diagnoseSession(f);assert.equal(r.reloadState,"authenticated");assert.equal(r.newTabState,"authenticated");assert.equal(r.sessionCopied,false);assert.deepEqual(f.calls,["initial","counts","reload","tab"]);assert.doesNotMatch(JSON.stringify(r),/secret|raw/);});
test("reload failure or challenge blocks the new tab",async()=>{for(const o of [expired,{...active,challengeVisible:true}]){const f=fixture(o);const r=await diagnoseSession(f);assert.equal(r.newTabState,"not_tested");assert.deepEqual(f.calls,["initial","counts","reload"]);}});
test("tab expiry is reported without retries",async()=>{const f=fixture(active,expired);assert.equal((await diagnoseSession(f)).newTabState,"expired");assert.deepEqual(f.calls,["initial","counts","reload","tab"]);});
test("invalid counts are omitted as null",()=>{assert.deepEqual(summarizeStorageCounts({secureCookies:"secret",sessionStorageEntries:-1}),{secureCookies:null,nonSecureCookies:null,localStorageEntries:null,sessionStorageEntries:null,indexedDbDatabases:null});});

test("reports a reload exception without losing counts or leaking error text",async()=>{const f=fixture();f.reloadAndObserve=async()=>{throw Error("sensitive error detail");};const r=await diagnoseSession(f);assert.equal(r.phase,"same_tab_reload");assert.equal(r.reloadState,"not_verified");assert.equal(r.newTabState,"not_tested");assert.equal(r.storage.sessionStorageEntries,3);assert.doesNotMatch(JSON.stringify(r),/sensitive error detail/);});
test("reports a new tab exception without losing verified reload",async()=>{const f=fixture();f.newTabAndObserve=async()=>{throw Error("sensitive error detail");};const r=await diagnoseSession(f);assert.equal(r.phase,"new_tab_observation");assert.equal(r.reloadState,"authenticated");assert.equal(r.newTabState,"not_tested");});
