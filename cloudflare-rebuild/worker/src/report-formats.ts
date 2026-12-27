const encoder=new TextEncoder();
const xml=(v:unknown)=>String(v??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"")
  .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function crc32(data:Uint8Array):number {
  let crc=0xffffffff;
  for(const byte of data){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function join(parts:Uint8Array[]):Uint8Array {
  const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;
  for(const p of parts){result.set(p,pos);pos+=p.length;}return result;
}
// A ZIP file with stored entries is sufficient for a small, bounded XLSX export.
function zip(files:Record<string,string>):Uint8Array {
  const local:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0;
  for(const [name,value] of Object.entries(files)){
    const n=encoder.encode(name),d=encoder.encode(value),crc=crc32(d);
    const h=new Uint8Array(30),v=new DataView(h.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);
    v.setUint32(14,crc,true);v.setUint32(18,d.length,true);v.setUint32(22,d.length,true);v.setUint16(26,n.length,true);
    const c=new Uint8Array(46),w=new DataView(c.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);
    w.setUint32(16,crc,true);w.setUint32(20,d.length,true);w.setUint32(24,d.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);
    local.push(h,n,d);central.push(c,n);offset+=h.length+n.length+d.length;
  }
  const directory=join(central),end=new Uint8Array(22),e=new DataView(end.buffer),count=Object.keys(files).length;
  e.setUint32(0,0x06054b50,true);e.setUint16(8,count,true);e.setUint16(10,count,true);
  e.setUint32(12,directory.length,true);e.setUint32(16,offset,true);return join([...local,directory,end]);
}
export function workbook(rows:unknown[][]):Uint8Array {
  const sheet=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map(v=>typeof v==="number"&&Number.isFinite(v)
    ?"<c><v>"+v+"</v></c>":'<c t="inlineStr"><is><t xml:space="preserve">'+xml(v)+"</t></is></c>").join("")+"</row>").join("");
  return zip({
    "[Content_Types].xml":'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels":'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":'<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Dossiers" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml":'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+sheet+"</sheetData></worksheet>"
  });
}
export function reportPdf(lines:string[]):Uint8Array {
  // Helvetica's built-in encoding is limited to ASCII for portable rendering.
  const safe=(s:string)=>s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g," ").replace(/[\\()]/g,"\\$&");
  const stream="BT /F1 15 Tf 48 785 Td 24 TL "+lines.map((s,i)=>(i?"T* ":"")+"("+safe(s)+") Tj").join(" ")+" ET";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream"];
  let pdf="%PDF-1.4\n";const offsets=[0];
  for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
  const start=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n";
  for(const n of offsets.slice(1))pdf+=String(n).padStart(10,"0")+" 00000 n \n";
  pdf+="trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
  return encoder.encode(pdf);
}
