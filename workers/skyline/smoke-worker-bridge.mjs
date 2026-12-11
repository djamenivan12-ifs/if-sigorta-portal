import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {workerStatusResponse} from "./worker-status-contract.mjs";
import {probeWorkerStatus} from "./worker-status-client.mjs";
import assert from "node:assert/strict";
const secret=randomBytes(32).toString("hex");
const server=createServer(async(req,res)=>{
 const response=await workerStatusResponse(new Request("http://127.0.0.1"+req.url,{method:req.method,headers:req.headers}),{secret,readStatus:async()=>({enabled:false,workerReady:false,revision:0})});
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
});
try{
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const baseUrl="http://127.0.0.1:"+server.address().port;
 const result=await probeWorkerStatus({baseUrl,secret,allowLoopback:true});
 assert.equal(result.status,"connected_status_only");
 assert.equal((await probeWorkerStatus({baseUrl,secret:"0".repeat(64),allowLoopback:true})).reason,"http_401");
 console.log(JSON.stringify({environment:"local_synthetic_http",...result,invalidCredentialRejected:true,realIfSigortaConnected:false,realCustomerDataUsed:false},null,2));
}catch{console.error("Local worker handshake failed.");process.exitCode=1;}
finally{server.close();}
