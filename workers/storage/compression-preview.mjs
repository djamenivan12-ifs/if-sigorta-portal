// Standalone browser-side compression experiment; not imported by the live application.
// A candidate never replaces the original automatically.
const LIMIT=10*1024*1024, TARGET=500*1024, MAX_PIXELS=24000000;
const qualities=[0.92,0.85,0.78];
const identityTypes=new Set(["passport","kimlik_front","kimlik_back"]);
export async function proposeCompression(file,{kind,retentionApproved=false,codec}={}){
 const keep=reason=>({status:"keep_original",reason,original:file,candidate:null});
 if(!file||!Number.isSafeInteger(file.size)||file.size<=0||file.size>LIMIT)return keep("invalid_size");
 if(!identityTypes.has(kind)||retentionApproved!==true)return keep("retention_or_type_not_approved");
 // PNG transparency, signed PDF and payment evidence remain unchanged.
 if(file.type!=="image/jpeg")return keep("unsupported_for_lossy_compression");
 if(file.size<=TARGET)return keep("already_small");
 if(!codec)return keep("codec_unavailable");
 let image;
 try{
  image=await codec.decode(file);
  const {width,height}=image;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>MAX_PIXELS)return keep("unsafe_dimensions");
  // No downscaling or crop; preserve oriented pixel dimensions and avoid recompressing candidates.
  let best=null;
  for(const quality of qualities){
   const candidate=await codec.encode(image,quality);
   if(!candidate||candidate.type!=="image/jpeg"||!Number.isSafeInteger(candidate.size)||candidate.size<=0||candidate.size>=file.size*0.8)continue;
   if(!best||candidate.size<best.size)best=candidate;
   if(candidate.size<=TARGET)break;
  }
  if(!best)return keep("insufficient_savings");
  const check=await codec.decode(best);
  try{if(check.width!==width||check.height!==height)return keep("dimension_mismatch");}
  finally{check.close?.();}
  return {status:"review_required",original:file,candidate:best,originalBytes:file.size,candidateBytes:best.size,width,height};
 }catch{return keep("compression_failed");}
 finally{try{image?.close?.();}catch{}}
}
export const browserJpegCodec={
 async decode(blob){return createImageBitmap(blob,{imageOrientation:"from-image"});},
 async encode(image,quality){
  const canvas=new OffscreenCanvas(image.width,image.height);
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw Error("canvas_unavailable");
  ctx.drawImage(image,0,0);
  return canvas.convertToBlob({type:"image/jpeg",quality});
 }
};
