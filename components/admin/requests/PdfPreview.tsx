"use client";
import {useEffect,useRef,useState} from "react";
import type {PDFDocumentProxy,PDFDocumentLoadingTask,RenderTask} from "pdfjs-dist";

export default function PdfPreview({blob}:{blob:Blob}) {
 const container=useRef<HTMLDivElement>(null);
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[zoom,setZoom]=useState(100);
 const [width,setWidth]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState<string|null>(null);
 useEffect(()=>{
  const element=container.current;if(!element)return;
  const observer=new ResizeObserver(()=>setWidth(element.clientWidth));observer.observe(element);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  let cancelled=false,loading:PDFDocumentLoadingTask|undefined;
  void import("pdfjs-dist/legacy/build/pdf.mjs").then(async library=>{
   if(cancelled)return;
   library.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
   const data=new Uint8Array(await blob.arrayBuffer());if(cancelled)return;
   loading=library.getDocument({data,enableXfa:false,useSystemFonts:true});
   const document=await loading.promise;if(!cancelled)setPdf(document);
  }).catch(()=>{if(!cancelled){setBusy(false);setError("Ce PDF ne peut pas être affiché. Utilisez « Télécharger » pour le consulter.");}});
  return()=>{cancelled=true;void loading?.destroy();};
 },[blob]);
 useEffect(()=>{
  if(!pdf||!width||!container.current)return;
  const target=container.current;let cancelled=false,render:RenderTask|undefined;
  const canvas=document.createElement("canvas");
  canvas.setAttribute("role","img");canvas.setAttribute("aria-label",`Page ${page} sur ${pdf.numPages}`);
  canvas.className="mx-auto max-w-none bg-white shadow-sm";
  void pdf.getPage(page).then(async pdfPage=>{
   if(cancelled)return;
   const base=pdfPage.getViewport({scale:1});
   const viewport=pdfPage.getViewport({scale:Math.min((width-24)/base.width,1.8)*zoom/100});
   const ratio=Math.min(window.devicePixelRatio||1,2);
   canvas.width=Math.ceil(viewport.width*ratio);canvas.height=Math.ceil(viewport.height*ratio);
   canvas.style.width=`${viewport.width}px`;canvas.style.height=`${viewport.height}px`;
   target.replaceChildren(canvas);
   render=pdfPage.render({canvas,viewport,transform:ratio===1?undefined:[ratio,0,0,ratio,0,0]});
   await render.promise;if(!cancelled){canvas.dataset.rendered="true";setBusy(false);}
  }).catch(()=>{if(!cancelled){setBusy(false);setError("Cette page ne peut pas être affichée. Utilisez « Télécharger ».");}});
  return()=>{cancelled=true;render?.cancel();canvas.remove();};
 },[pdf,page,zoom,width]);
 function move(next:number){setBusy(true);setError(null);setPage(next);}
 return <div className="min-h-full bg-slate-100">
  {pdf&&<div className="sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 border-b bg-white p-2 text-sm">
   <button aria-label="Page précédente" disabled={page<=1} onClick={()=>move(page-1)} className="min-h-11 rounded-lg border px-3 disabled:opacity-40">Précédente</button>
   <span aria-live="polite">Page {page} / {pdf.numPages}</span>
   <button aria-label="Page suivante" disabled={page>=pdf.numPages} onClick={()=>move(page+1)} className="min-h-11 rounded-lg border px-3 disabled:opacity-40">Suivante</button>
   <button aria-label="Réduire le PDF" disabled={zoom<=50} onClick={()=>{setBusy(true);setZoom(zoom-25);}} className="h-11 w-11 rounded-lg border disabled:opacity-40">−</button>
   <span>{zoom}%</span>
   <button aria-label="Agrandir le PDF" disabled={zoom>=200} onClick={()=>{setBusy(true);setZoom(zoom+25);}} className="h-11 w-11 rounded-lg border disabled:opacity-40">+</button>
  </div>}
  {busy&&<p role="status" className="p-3 text-center text-sm text-slate-600">Chargement du PDF…</p>}
  {error&&<p role="alert" className="p-4 text-sm text-red-700">{error}</p>}
  <div ref={container} className="overflow-auto py-3"/>
 </div>;
}
