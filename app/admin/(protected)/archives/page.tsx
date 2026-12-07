import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createServiceClient } from "@/lib/supabase/service";
import PageFrame from "@/components/admin/pages/PageFrame";
export default async function ArchivesPage({searchParams}:{searchParams:Promise<{page?:string}>}) {
 await requireRole(["admin"]);
 const params=await searchParams;
 const page=Math.max(1,Number.parseInt(params.page??"1",10)||1);
 const db=createServiceClient();
 const pending=await db.from("cancelled_archive_queue").select("request_id",{count:"exact",head:true});
 const {data,error,count}=await db.from("cancelled_request_archives").select("id,request_code,archived_at,has_financial",{count:"exact"}).order("archived_at",{ascending:false}).order("id").range((page-1)*50,page*50-1);
 if(error)throw Error("Les archives sont temporairement indisponibles.");
 return <PageFrame section="Archives" href="/admin/archives"><div className="space-y-6 rounded-2xl bg-white p-6">
 <h1 className="text-3xl font-bold">Dossiers annulés archivés</h1>
 <p>Chaque lundi à 03 h (heure d’Istanbul), les dossiers annulés sont archivés dans des fichiers privés, puis supprimés des tables actives. Une archive non vérifiée bloque la suppression.</p>
 <p className="text-sm text-slate-600">Les pièces jointes restent privées. Les données comptables archivées sont consultables en lecture seule.</p>
 {(pending.count??0)>0&&<p role="status" className="rounded-lg bg-amber-50 p-3">{pending.count} dossier(s) en attente de vérification ou de reprise. Ils restent conservés jusqu’à la réussite de l’archivage.</p>}
 <Link href="/admin/dossiers" className="underline">Retour aux dossiers</Link>
 <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-3">Matricule</th><th className="p-3">Archivage</th><th className="p-3">Comptabilité</th><th className="p-3">Archive</th></tr></thead><tbody>{(data??[]).map(row=><tr key={row.id} className="border-t"><td className="p-3 font-semibold">{row.request_code}</td><td className="p-3">{new Date(row.archived_at).toLocaleString("fr-FR",{timeZone:"Europe/Istanbul"})}</td><td className="p-3">{row.has_financial?"Conservée":"—"}</td><td className="p-3"><Link href={`/admin/archives/${row.id}`} className="underline">Consulter</Link></td></tr>)}</tbody></table></div>
 {!data?.length&&<p>Aucun dossier archivé pour le moment.</p>}
 <nav className="flex gap-4">{page>1&&<Link href={`/admin/archives?page=${page-1}`}>Précédent</Link>}{page*50<(count??0)&&<Link href={`/admin/archives?page=${page+1}`}>Suivant</Link>}</nav>
 </div></PageFrame>;
}
