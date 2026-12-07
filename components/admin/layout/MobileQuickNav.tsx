"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {LayoutDashboard,FolderOpen,Search,Bell} from "lucide-react";
export default function MobileQuickNav({role}:{role:"admin"|"agent"}) {
 const pathname=usePathname();
 const items=[{href:"/admin/dashboard",label:"Accueil",Icon:LayoutDashboard},{href:"/admin/dossiers",label:"Dossiers",Icon:FolderOpen},{href:"/admin/recherche",label:"Recherche",Icon:Search},{href:role==="admin"?"/admin/dashboard?focus=stalled":"/admin/notifications",label:"Priorités",Icon:Bell}];
 return <nav aria-label="Accès rapides sur mobile" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_#011a2e08] lg:hidden">
 {items.map(({href,label,Icon})=><Link key={label} href={href} aria-current={pathname===href?"page":undefined} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${pathname===href?"bg-brand-ice text-brand-navy":"text-slate-500"}`}><Icon size={20}/>{label}</Link>)}
 </nav>;
}
