import {requireRole} from "@/lib/auth/requireRole";
import {profilesFor} from "@/lib/auth/getVerifiedUser";
import AccessPanel from "@/components/AccessPanel";

export const dynamic="force-dynamic";

export default async function AccessPage() {
  await requireRole(["admin"]);
  const people=await profilesFor("WHERE i.is_active=1 AND c.user_id IS NOT NULL AND "+
    "((i.role='partner' AND p.id IS NOT NULL AND lower(trim(p.email))=c.email) OR "+
    "(i.role='agent' AND s.user_id IS NOT NULL)) ORDER BY i.role DESC,display_name");
  return <section className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Accès des partenaires et agents</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
        Vérifiez l’identité du titulaire par son canal habituel. Transmettez-lui en privé
        le code et l’adresse <strong>/activation</strong>. Le titulaire choisira lui-même son mot de passe.
      </p>
    </div>
    <AccessPanel people={people.map(p=>({id:p.id,email:p.email,name:p.display_name,
      partner:p.role==="partner",seen:!!p.last_login}))} />
  </section>;
}
