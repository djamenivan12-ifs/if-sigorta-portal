import {readFile} from "node:fs/promises";
import {diagnosePolicyPair} from "./policy-pair.mjs";
try{
 const config=JSON.parse(await readFile(new URL("./policy-pair.local.json",import.meta.url),"utf8"));
 const result=diagnosePolicyPair(config);
 console.log(JSON.stringify(result,null,2));
 if(!result.valid)process.exitCode=1;
}catch{
 console.log(JSON.stringify({mode:"local_pair_diagnostics",status:"blocked",reason:"missing_or_invalid_json",downloadPerformed:false,purchasePerformed:false},null,2));
 process.exitCode=1;
}
