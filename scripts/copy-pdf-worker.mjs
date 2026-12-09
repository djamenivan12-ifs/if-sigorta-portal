import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

// Keep the browser worker at a stable, versioned public URL on every deployment.
const packagePath = fileURLToPath(import.meta.resolve("pdfjs-dist/package.json"));
const {version} = JSON.parse(fs.readFileSync(packagePath, "utf8"));
const output = fileURLToPath(new URL(`../public/vendor/pdfjs/${version}/`, import.meta.url));
fs.mkdirSync(output, {recursive: true});
fs.copyFileSync(path.join(path.dirname(packagePath), "legacy/build/pdf.worker.min.mjs"), path.join(output, "pdf.worker.min.mjs"));
