// Internal server-to-server read grant prototype. Not imported by production.
// A grant is issued ONLY after the application independently authorizes the exact document.
// Never expose the signing key or accept an untrusted object id as an authorization decision.
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const audience="if-sigorta-storage-staging",prefix="if-storage-auth-smoke/";
const keyPattern=/^if-storage-auth-smoke\/[a-f0-9]{32}\.bin$/;
const toHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
function fromHex(s){if(typeof s!=="string"||!s.length||s.length%2||!/^[a-f0-9]+$/.test(s))throw Error("bad_encoding");return Uint8Array.from(s.match(/../g),v=>parseInt(v,16));}
async function importKey(secret,cryptoProvider){if(!(secret instanceof Uint8Array)||secret.length!==32)throw Error("invalid_key");return cryptoProvider.subtle.importKey("raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
export async function issueReadGrant({authorizedObjectKey,secret,now=Math.floor(Date.now()/1000),ttl=60,cryptoProvider=crypto}){
 if(!keyPattern.test(authorizedObjectKey??"")||!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(ttl)||ttl<1||ttl>60)throw Error("invalid_grant");
 const payload=enc.encode(JSON.stringify({v:1,aud:audience,op:"read",key:authorizedObjectKey,iat:now,exp:now+ttl}));
 const key=await importKey(secret,cryptoProvider);
 return toHex(payload)+"."+toHex(await cryptoProvider.subtle.sign("HMAC",key,payload));
}
export async function verifyReadGrant({grant,requestedKey,method="GET",secret,now=Math.floor(Date.now()/1000),cryptoProvider=crypto}){
 try{
  if(method!=="GET"||!keyPattern.test(requestedKey??"")||typeof grant!=="string"||grant.length>1500||!Number.isSafeInteger(now))return false;
  const parts=grant.split(".");if(parts.length!==2||parts[1].length!==64)return false;
  const payload=fromHex(parts[0]),signature=fromHex(parts[1]),key=await importKey(secret,cryptoProvider);
  if(!await cryptoProvider.subtle.verify("HMAC",key,signature,payload))return false;
  const p=JSON.parse(dec.decode(payload));
  return p.v===1&&p.aud===audience&&p.op==="read"&&p.key===requestedKey&&Object.keys(p).length===6&&Number.isSafeInteger(p.iat)&&Number.isSafeInteger(p.exp)&&p.iat>=0&&p.iat<=now&&p.exp>now&&p.exp-p.iat>=1&&p.exp-p.iat<=60;
 }catch{return false;}
}
export async function readAuthorizedFixture({bucket,grant,requestedKey,method,secret,now,cryptoProvider=crypto}){
 if(!await verifyReadGrant({grant,requestedKey,method,secret,now,cryptoProvider}))return {status:404};
 try{
  const obj=await bucket.get(requestedKey);if(!obj||!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>512)return {status:404};
  const bytes=new Uint8Array(await obj.arrayBuffer());if(bytes.length!==obj.size)return {status:503};
  return {status:200,bytes};
 }catch{return {status:503};}
}
export const stagingFixturePrefix=prefix;
