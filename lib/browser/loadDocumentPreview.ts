// Fetch through the authenticated route, then preview only inert file types.
export async function loadDocumentPreview(url:string,signal:AbortSignal) {
 const response=await fetch(url,{cache:"no-store",signal});
 if(!response.ok)throw Error(response.status===401||response.status===403?"Votre session a expiré ou vous n’avez pas accès à cette pièce. Reconnectez-vous puis réessayez.":"Cette pièce est indisponible. Fermez l’aperçu puis réessayez.");
 const blob=await response.blob();
 if(blob.size>20*1024*1024)throw Error("Ce document est trop volumineux pour l’aperçu. Utilisez le téléchargement.");
 const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const ascii=(start:number,end:number)=>String.fromCharCode(...bytes.slice(start,end));
 const type=ascii(0,5)==="%PDF-"?"application/pdf":
  bytes[0]===0x89&&ascii(1,4)==="PNG"?"image/png":
  bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff?"image/jpeg":
  ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP"?"image/webp":null;
 if(!type)throw Error("Ce format ne peut pas être affiché dans l’aperçu. Utilisez le téléchargement.");
 return new Blob([blob],{type});
}
