import {createHmac,randomUUID,timingSafeEqual} from "node:crypto";
// Isolated contract candidate; no deployed route, DB or provider access.
// Signing key belongs only to the server, never the worker. A grant is a
// single-use capability for reading one already-reserved dossier, not buying.
const audience="if-auto-isolated-dossier-v1";
const scope="reserved_dossier:read";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(v);
const keyOk=v=>typeof v==="string"&&/^[a-f0-9]{64}$/u.test(v);
const validBinding=b=>b&&typeof b==="object"&&Object.keys(b).sort().join(",")==="jobId,leaseToken,requestId,revision"&&[b.jobId,b.requestId,b.leaseToken].every(uuid)&&Number.isSafeInteger(b.revision)&&b.revision>=0;
const nowOk=n=>Number.isSafeInteger(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER-60000;
const encode=v=>Buffer.from(JSON.stringify(v),"utf8").toString("base64url");
const mac=(key,payload)=>createHmac("sha256",Buffer.from(key,"hex")).update("if-auto-dossier-grant-v1."+payload).digest();
const deny=()=>({status:"denied",canPurchase:false,canUpload:false,retryAllowed:false});
// Caller MUST authenticate the worker and obtain a current reservation from
// server-owned storage. Never mint using an unchecked request body.
export function mintReservedDossierGrant(binding,{key,now=Date.now(),ttlMs=30000,nonce=randomUUID()}={}){
 if(!keyOk(key)||!validBinding(binding)||!nowOk(now)||!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>60000||!uuid(nonce))throw Error("invalid_grant_input");
 const claims={aud:audience,scope,nonce,issuedAt:now,expiresAt:now+ttlMs,jobId:binding.jobId,requestId:binding.requestId,leaseToken:binding.leaseToken,revision:binding.revision};
 const payload=encode(claims);
 return payload+"."+mac(key,payload).toString("base64url");
}
// consumeOnce must durably and atomically insert the nonce exactly once.
// readCurrentReservation must independently recheck current gate, revision,
// payment/refund and exclusive lease on the server. No fallback or replay
// on callback failure; a consumed grant cannot be reused.
export async function redeemReservedDossierGrant(token,binding,{key,now=Date.now(),consumeOnce,readCurrentReservation}={}){
 if(!keyOk(key)||!validBinding(binding)||!nowOk(now)||typeof consumeOnce!=="function"||typeof readCurrentReservation!=="function"||typeof token!=="string"||token.length>2048)return deny();
 try{
  const parts=token.split(".");
  if(parts.length!==2||!/^[A-Za-z0-9_-]+$/u.test(parts[0])||!/^[A-Za-z0-9_-]{43}$/u.test(parts[1]))return deny();
  const sig=Buffer.from(parts[1],"base64url");
  if(sig.length!==32||sig.toString("base64url")!==parts[1]||!timingSafeEqual(sig,mac(key,parts[0])))return deny();
  const claims=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));
  if(!claims||Object.keys(claims).sort().join(",")!=="aud,expiresAt,issuedAt,jobId,leaseToken,nonce,requestId,revision,scope"||encode(claims)!==parts[0]||claims.aud!==audience||claims.scope!==scope||!uuid(claims.nonce)||!nowOk(claims.issuedAt)||!Number.isSafeInteger(claims.expiresAt)||claims.expiresAt-claims.issuedAt<1000||claims.expiresAt-claims.issuedAt>60000||now<claims.issuedAt||now>=claims.expiresAt)return deny();
  if(Object.keys(binding).some(k=>binding[k]!==claims[k]))return deny();
  if(await consumeOnce({nonce:claims.nonce,issuedAt:claims.issuedAt,expiresAt:claims.expiresAt,jobId:claims.jobId,requestId:claims.requestId,leaseToken:claims.leaseToken,revision:claims.revision})!==true)return deny();
  if(await readCurrentReservation(binding)!==true)return deny();
  return {status:"reserved_read_granted",canPurchase:false,canUpload:false,retryAllowed:false};
 }catch{return deny();}
}
