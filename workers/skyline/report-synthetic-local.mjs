import {readLocalReport} from "./runtime-report-local.mjs";
try{const [, ,day,file]=process.argv;if(process.argv.length!==4)throw Error("invalid_report_input");console.log(JSON.stringify(await readLocalReport(file,day),null,2));}catch{console.error("Rapport indisponible : vérifier la date et le fichier JSONL synthétique local.");process.exitCode=1;}
