import {notFound} from "next/navigation";
import {requireRole} from "@/lib/auth/requireRole";
import {createServiceClient} from "@/lib/supabase/service";
import {readArchive} from "@/lib/archives/read";
import PageFrame from "@/components/admin/pages/PageFrame";
export default async function ArchivePage({params}:{params:Promise<{id:string}>}) {
 await requireRole(["admin"]);
 const {id}=await params, db=createServiceClient();
 const {data,error}=await db.from("cancelled_request_archives").select("*").eq("id",id).maybeSingle();
 if(error)throw Error("Archive indisponible.");if(!data)notFound();
 const archive=await readArchive(db,data),c=archive.snapshot.client,r=archive.snapshot.request;
 return <PageFrame section="Archives" href="/admin/archives" detail><div className="space-y-5 rounded-2xl bg-white p-6">
 <h1 className="text-3xl font-bold">{data.request_code}</h1><p>Dossier annulé · Archive en lecture seule</p>
 <dl className="grid gap-3 sm:grid-cols-2"><div><dt className="text-slate-500">Client</dt><dd>{String(c.first_name??"")} {String(c.last_name??"")}</dd></div><div><dt className="text-slate-500">Durée</dt><dd>{String(r.insurance_duration_years)} an(s)</dd></div><div><dt className="text-slate-500">Tarif enregistré</dt><dd>{String(r.calculated_price)} TL</dd></div><div><dt className="text-slate-500">Date d’archivage</dt><dd>{new Date(data.archived_at).toLocaleString("fr-FR",{timeZone:"Europe/Istanbul"})}</dd></div></dl>
 <a className="inline-block rounded-lg bg-brand-navy px-4 py-3 text-white" href={`/api/admin/archives/${id}`}>Télécharger l’archive complète (JSON)</a>
 <h2 className="text-xl font-semibold">Pièces jointes</h2><ul className="space-y-2">{archive.files.map((file,i)=><li key={i}><a className="underline" href={`/api/admin/archives/${id}?file=${i}`}>{file.path.split("/").at(-1)}{file.bucket==="refund-proofs"?" · Justificatif de remboursement":""}</a></li>)}</ul>
 {!archive.files.length&&<p>Aucune pièce jointe.</p>}
 </div></PageFrame>;
}
