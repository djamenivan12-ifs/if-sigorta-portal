import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {createDossierWorkbook} from "../lib/export/dossiers-xlsx.mjs";
const columns=Array.from({length:16},(_,i)=>({header:"Colonne "+i,key:i===12?"price":"k"+i,width:20}));
test("write-only export keeps worksheet structure, text identifiers, numbers and no formula cells",async()=>{
 const bytes=await createDossierWorkbook(columns,[{k0:"=1+1",k1:"000123",k2:"Éléonore & <Test>",k3:"+900000000",price:414.25}]);
 const zip=await JSZip.loadAsync(bytes);
 const xml=await zip.file("xl/worksheets/sheet1.xml").async("string");
 assert.match(xml,/<dimension ref="A1:P2"/);
 assert.match(xml,/<pane ySplit="1"/);
 assert.match(xml,/<autoFilter ref="A1:P2"/);
 assert.match(xml,/<c r="A2" t="inlineStr" s="2"><is><t xml:space="preserve">=1\+1<\/t>/);
 assert.match(xml,/>000123<\/t>/);
 assert.match(xml,/Éléonore &amp; &lt;Test&gt;/);
 assert.match(xml,/<c r="M2" s="3"><v>414.25<\/v>/);
 assert.doesNotMatch(xml,/<f(?:[ >])/);
 assert.equal(zip.file("xl/vbaProject.bin"),null);
});
test("empty workbook valid, malformed values blocked",async()=>{
 assert((await createDossierWorkbook(columns,[])).length>0);
 await assert.rejects(()=>createDossierWorkbook(columns,[{price:NaN}]));
 await assert.rejects(()=>createDossierWorkbook(columns.slice(1),[]));
});
