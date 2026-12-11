import JSZip from "jszip";

const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRel="http://schemas.openxmlformats.org/package/2006/relationships";
const cellText=(v)=>{
 const s=String(v??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu,"");
 if(s.length>32767)throw Error("Cellule Excel trop longue.");
 return s.replace(/_x[0-9a-fA-F]{4}_/gu,m=>"_x005F_"+m.slice(1)).replace(/&/gu,"&amp;").replace(/</gu,"&lt;").replace(/>/gu,"&gt;").replace(/"/gu,"&quot;").replace(/'/gu,"&apos;");
};
const columnName=i=>String.fromCharCode(65+i);
const inline=(address,value,style)=>'<c r="'+address+'" t="inlineStr" s="'+style+'"><is><t xml:space="preserve">'+cellText(value)+'</t></is></c>';
/**
 * Write-only XLSX, no parsing of uploads, external links, formulas or macros.
 * @param {{header:string,key:string,width:number}[]} columns
 * @param {Record<string,string|number>[]} rows
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export async function createDossierWorkbook(columns,rows){
 if(columns.length!==16||rows.length>1048575||columns.some(c=>!Number.isFinite(c.width)||c.width<=0||c.width>255)||new Set(columns.map(c=>c.key)).size!==16)throw Error("Structure Excel invalide.");
 const cols=columns.map((c,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+c.width+'" customWidth="1"/>').join("");
 const header='<row r="1" ht="24" customHeight="1">'+columns.map((c,i)=>inline(columnName(i)+"1",c.header,1)).join("")+'</row>';
 const data=rows.map((row,i)=>{
  const n=i+2;
  const cells=columns.map((c,j)=>{
   const address=columnName(j)+n,v=row[c.key]??"";
   if(typeof v==="number"){
    if(!Number.isFinite(v))throw Error("Valeur numérique Excel invalide.");
    return '<c r="'+address+'" s="'+(c.key==="price"?3:2)+'"><v>'+v+'</v></c>';
   }
   return inline(address,v,2);
  }).join("");
  return '<row r="'+n+'" ht="20" customHeight="1">'+cells+'</row>';
 }).join("");
 const z=new JSZip();
 z.file("[Content_Types].xml",xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
 z.file("_rels/.rels",xmlHeader+'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 z.file("xl/workbook.xml",xmlHeader+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Dossiers" sheetId="1" r:id="rId1"/></sheets></workbook>');
 z.file("xl/_rels/workbook.xml.rels",xmlHeader+'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>');
 z.file("xl/styles.xml",xmlHeader+'<styleSheet xmlns="'+ns+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;TL&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2F2963"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
 z.file("xl/worksheets/sheet1.xml",xmlHeader+'<worksheet xmlns="'+ns+'"><dimension ref="A1:P'+(rows.length+1)+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'+cols+'</cols><sheetData>'+header+data+'</sheetData><autoFilter ref="A1:P'+(rows.length+1)+'"/></worksheet>');
 const bytes=await z.generateAsync({type:"uint8array",compression:"DEFLATE"});
 return new Uint8Array(bytes);
}
