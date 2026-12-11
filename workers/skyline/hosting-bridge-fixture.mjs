// CI-only fixture mounted from checkout; not included in the image.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {workerStatusResponse} from "/app/worker-status-contract.mjs";
const secret=(await readFile("/run/if-auto/bridge.key","utf8")).trim();
const s=createServer(async(req,res)=>{
 const r=await workerStatusResponse(new Request("http://127.0.0.1"+req.url,{method:req.method,headers:req.headers}),{secret,readStatus:async()=>({enabled:false,workerReady:false,revision:0})});
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());
});
s.listen(8790,"127.0.0.1");
