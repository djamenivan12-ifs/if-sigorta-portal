import {runHostedSynthetic} from "./hosted-synthetic-runner.mjs";
if(process.env.IF_AUTO_HOSTED_SYNTHETIC!=="1"){console.log(JSON.stringify({status:"blocked",reason:"explicit_test_opt_in_required"}));process.exitCode=1;}else{
 const token=process.env.IF_AUTO_TEST_TOKEN;
 const result=await runHostedSynthetic({token});
 console.log(JSON.stringify(result,null,2));
 process.exitCode=result.status==="passed"?0:1;
}
