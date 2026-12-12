import {loadPilotInputs} from "./pilot-preflight.mjs";
const {report}=await loadPilotInputs();
console.log(JSON.stringify(report,null,2));
if(report.status!=="inputs_valid")process.exitCode=1;
