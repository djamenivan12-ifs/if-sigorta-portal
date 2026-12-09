"use client";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import Image from "next/image";
import {useModalFocus} from "@/lib/browser/useModalFocus";
import {loadDocumentPreview} from "@/lib/browser/loadDocumentPreview";
import PdfPreview from "@/components/admin/requests/PdfPreview";

export default function DocumentPreview({url,name}:{url:string;name:string;mimeType?:string}) {
 const [open,setOpen]=useState(false),[zoom,setZoom]=useState(100);
 const [preview,setPreview]=useState<{url:string;type:string;blob:Blob}|null>(null),[error,setError]=useState<string|null>(null);
 const ref=useRef<HTMLDivElement>(null);
 useModalFocus(open,ref,()=>setOpen(false));
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();let objectUrl:string|undefined;
  void loadDocumentPreview(url,controller.signal).then(blob=>{
   if(controller.signal.aborted)return;
   objectUrl=URL.createObjectURL(blob);setPreview({url:objectUrl,type:blob.type,blob});
  }).catch(error=>{if(!controller.signal.aborted)setError(error instanceof Error?error.message:"L’aperçu est indisponible.");});
  return()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[open,url]);
 const image=preview?.type.startsWith("image/");
 return <><button type="button" onClick={()=>{setZoom(100);setPreview(null);setError(null);setOpen(true);}} className="min-h-11 rounded-lg border border-brand-border bg-brand-ice px-4 text-sm font-semibold">Ouvrir</button>
 {open&&createPortal(<div ref={ref} role="dialog" aria-modal="true" aria-label={`Aperçu : ${name}`} tabIndex={-1} className="fixed inset-0 z-[90] flex flex-col bg-slate-950/95 p-3 sm:p-6">
  <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3">
   <h2 className="min-w-0 flex-1 break-all text-sm font-semibold">{name}</h2>
   <div className="flex flex-wrap items-center gap-2">
    {image&&<><button aria-label="Réduire" onClick={()=>setZoom(Math.max(50,zoom-25))} className="h-11 w-11 rounded-lg border">−</button><span className="text-xs">{zoom}%</span><button aria-label="Agrandir" onClick={()=>setZoom(Math.min(250,zoom+25))} className="h-11 w-11 rounded-lg border">+</button></>}
    {preview&&<a href={preview.url} download={name} className="inline-flex min-h-11 items-center px-2 text-xs underline">Télécharger</a>}
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-2 text-xs underline">Nouvel onglet</a>
    <button onClick={()=>setOpen(false)} className="min-h-11 rounded-lg bg-brand-navy px-4 text-sm font-semibold text-white">Fermer</button>
   </div>
  </header>
  <div className="mt-3 min-h-0 flex-1 overflow-auto rounded-xl bg-white">
   {error?<p role="alert" className="p-6 text-sm text-red-700">{error}</p>:!preview?<p role="status" className="p-6 text-sm text-slate-600">Chargement de la pièce…</p>:image?
    <Image src={preview.url} alt={name} unoptimized width={1400} height={1800} style={{width:`${zoom}%`,maxWidth:"none",height:"auto"}}/>:
    <PdfPreview blob={preview.blob}/>}
  </div>
  <p className="mt-2 text-xs text-white/80">Vous pouvez télécharger la pièce ou l’ouvrir dans un nouvel onglet.</p>
 </div>,document.body)}</>;
}
