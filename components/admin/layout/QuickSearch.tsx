"use client";
import {useEffect,useId,useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {Search,LoaderCircle,ArrowUpRight} from "lucide-react";
import {statusLabels} from "@/lib/dashboard/model";
type Result={id:string;code:string;status:string;clientName:string;partnerName:string|null};
export default function QuickSearch() {
 const router=useRouter(),id=useId(),input=useRef<HTMLInputElement>(null);
 const [query,setQuery]=useState(""),[open,setOpen]=useState(false),[rows,setRows]=useState<Result[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState(""),[active,setActive]=useState(-1);
 const [navigating,startNavigation]=useTransition();
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"&&input.current?.getClientRects().length){event.preventDefault();input.current.focus();}};
  document.addEventListener("keydown",key);return()=>document.removeEventListener("keydown",key);
 },[]);
 useEffect(()=>{
  if(!open||query.trim().length<2)return;
  const controller=new AbortController();
  const timer=window.setTimeout(async()=>{
   setLoading(true);setError("");
   try {
    const response=await fetch(`/api/admin/search?q=${encodeURIComponent(query.trim())}`,{signal:controller.signal,cache:"no-store"});
    const body=await response.json();if(!response.ok)throw Error(body.error||"Recherche indisponible.");
    if(!controller.signal.aborted){setRows(body.rows);setTotal(body.total);setActive(-1);}
   }catch(e){if(!controller.signal.aborted){setRows([]);setError(e instanceof Error?e.message:"Recherche indisponible.");}}
   finally{if(!controller.signal.aborted)setLoading(false);}
  },350);
  return()=>{controller.abort();window.clearTimeout(timer);};
 },[query,open]);
 const navigate=(href:string)=>{setOpen(false);startNavigation(()=>router.push(href));};
 const all=()=>navigate(`/admin/recherche${query.trim()?`?q=${encodeURIComponent(query.trim())}`:""}`);
 const visible=open&&query.trim().length>=2;
 return <form role="search" className="relative w-full max-w-2xl" onSubmit={event=>{event.preventDefault();all();}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
 <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
 <input ref={input} type="search" role="combobox" aria-label="Rechercher un dossier, client ou partenaire" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible?id:undefined} aria-activedescendant={active>=0?`${id}-${active}`:undefined} autoComplete="off" maxLength={100} value={query}
 onFocus={()=>setOpen(true)} onChange={event=>{setQuery(event.target.value);setRows([]);setTotal(0);setError("");setActive(-1);setLoading(event.target.value.trim().length>=2);setOpen(true);}}
 onKeyDown={event=>{if(event.key==="Escape"){setOpen(false);setActive(-1);}if(event.key==="ArrowDown"&&rows.length){event.preventDefault();setActive((active+1)%rows.length);}if(event.key==="ArrowUp"&&rows.length){event.preventDefault();setActive((active-1+rows.length)%rows.length);}if(event.key==="Enter"&&active>=0&&rows[active]&&visible){event.preventDefault();navigate(`/admin/dossiers/${rows[active].id}`);}}}
 placeholder="Matricule, nom, passeport, partenaire…" className="h-11 w-full rounded-xl border border-slate-200 bg-brand-ice pl-10 pr-20 text-sm outline-none focus:border-brand-navy focus:bg-white focus:ring-2 focus:ring-brand-navy/10"/>
 <button type="submit" aria-label="Afficher tous les résultats" className="absolute right-1.5 top-1.5 flex h-8 items-center gap-2 rounded-lg bg-brand-lime px-3 text-brand-navy">{loading||navigating?<LoaderCircle size={16} className="animate-spin"/>:<Search size={16}/>}<kbd className="hidden text-[10px] xl:block">⌘/Ctrl K</kbd></button>
 {visible&&<div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
 <p role="status" className="border-b px-4 py-3 text-xs text-slate-500">{loading?"Recherche…":error||`${total} résultat${total!==1?"s":""}`}</p>
 <ul role="listbox" id={id} aria-label="Dossiers correspondants" className="max-h-[45dvh] overflow-auto">{rows.map((row,index)=><li key={row.id} role="presentation"><button id={`${id}-${index}`} role="option" aria-selected={index===active} type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>navigate(`/admin/dossiers/${row.id}`)} className={`flex min-h-16 w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-brand-ice ${active===index?"bg-brand-ice":""}`}><span className="min-w-0"><strong className="block truncate text-sm">{row.clientName}</strong><span className="block truncate text-xs text-slate-500">{row.code}{row.partnerName?` · ${row.partnerName}`:""}</span><span className="mt-1 block text-[11px] text-brand-navy">{statusLabels[row.status]??row.status}</span></span><ArrowUpRight size={16} className="shrink-0"/></button></li>)}</ul>
 <button type="submit" className="min-h-11 w-full bg-slate-50 px-4 text-left text-xs font-semibold text-brand-navy">Afficher tous les résultats →</button>
 </div>}
 </form>;
}
