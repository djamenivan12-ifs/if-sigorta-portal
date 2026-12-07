"use client";
import {useRef,useState} from "react";
import Image from "next/image";
import {useModalFocus} from "@/lib/browser/useModalFocus";
export default function DocumentPreview({url,name,mimeType}:{url:string;name:string;mimeType:string}) {
 const [open,setOpen]=useState(false),[zoom,setZoom]=useState(100);const ref=useRef<HTMLDivElement>(null);
 useModalFocus(open,ref,()=>setOpen(false));
 return <><button type="button" onClick={()=>{setZoom(100);setOpen(true);}} className="min-h-11 rounded-lg border border-brand-border bg-brand-ice px-4 text-sm font-semibold">Aperçu</button>
 {open&&<div ref={ref} role="dialog" aria-modal="true" aria-label={`Aperçu : ${name}`} tabIndex={-1} className="fixed inset-0 z-[90] flex flex-col bg-slate-950/95 p-3 sm:p-6">
 <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3"><h2 className="min-w-0 flex-1 break-all text-sm font-semibold">{name}</h2><div className="flex items-center gap-2">{mimeType.startsWith("image/")&&<><button aria-label="Réduire" onClick={()=>setZoom(Math.max(50,zoom-25))} className="h-11 w-11 rounded-lg border">−</button><span className="text-xs">{zoom}%</span><button aria-label="Agrandir" onClick={()=>setZoom(Math.min(250,zoom+25))} className="h-11 w-11 rounded-lg border">+</button></>}<a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-2 text-xs underline">Nouvel onglet</a><button onClick={()=>setOpen(false)} className="min-h-11 rounded-lg bg-brand-navy px-4 text-sm font-semibold text-white">Fermer</button></div></header>
 <div className="mt-3 min-h-0 flex-1 overflow-auto rounded-xl bg-white">{mimeType.startsWith("image/")?<Image src={url} alt={name} unoptimized width={1400} height={1800} style={{width:`${zoom}%`,maxWidth:"none",height:"auto"}}/>:<iframe title={name} src={url} className="h-full min-h-96 w-full border-0"/>}</div>
 <p className="mt-2 text-xs text-white/80">Si l’aperçu ne s’affiche pas, utilisez « Nouvel onglet ».</p>
 </div>}</>;
}
