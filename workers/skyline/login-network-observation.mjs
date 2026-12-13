// Observe normal, operator-driven login. Only HTTPS origins and fixed
// request categories are retained; never read headers, bodies or URL paths.
const main="https://skylinegroupsigorta.com";
export function createLoginNetworkObservation(){
 const rows=new Map();let overflow=false,armed=false;
 function record(url,method,kind,status){
  if(!armed||!["xhr","fetch","document"].includes(kind)||!["GET","POST","OPTIONS","PUT","PATCH","DELETE","HEAD"].includes(method))return;
  let origin;
  try{const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hostname.length>253||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/i.test(u.hostname))return;origin=u.origin;}catch{return;}
  const key=JSON.stringify([origin,method,kind]);
  if(!rows.has(key)&&rows.size>=32){overflow=true;return;}
  const row=rows.get(key)??{origin,method,kind,requests:0,responses:0,successResponses:0,authErrors:0,otherErrors:0,failedRequests:0};
  if(status==="request")row.requests++;
  else if(status==="failed")row.failedRequests++;
  else if(Number.isInteger(status)&&status>=100&&status<=599){row.responses++;if(status>=200&&status<300)row.successResponses++;else if([401,403].includes(status))row.authErrors++;else if(status>=400)row.otherErrors++;}
  rows.set(key,row);
 }
 return {arm(){armed=true;},stop(){armed=false;},record,report(){return {observations:[...rows.values()].map(r=>({...r,external:r.origin!==main})),overflow};}};
}
