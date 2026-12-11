import {readFile} from "node:fs/promises";
import {reviewDownloadedPdf} from "./policy-text-review.mjs";
try{
 const target=JSON.parse(await readFile(new URL("./policy.local.json",import.meta.url),"utf8"));
 const result=await reviewDownloadedPdf(process.argv[2],target,{fields:process.argv.includes("--fields")});
 console.log(JSON.stringify(result,null,2));
 if(!["expected_values_present","field_diagnostics_only"].includes(result.status))process.exitCode=1;
}catch{
 console.error("Lecture locale impossible. Vérifiez policy.local.json et le nom du fichier PDF. Aucune donnée envoyée.");
 process.exitCode=1;
}
