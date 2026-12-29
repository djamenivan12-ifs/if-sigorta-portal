import {requireRole} from "@/lib/auth/requireRole";
import {cloud,profilesFor} from "@/lib/auth/getVerifiedUser";
import AccessPanel from "@/components/AccessPanel";

export const dynamic="force-dynamic";

export default async function AccessPage() {
  await requireRole(["admin"]);
  const people=await profilesFor("WHERE i.is_active=1 AND c.user_id IS NOT NULL AND "+
    "((i.role='partner' AND p.id IS NOT NULL AND lower(trim(p.email))=c.email) OR "+
    "(i.role='agent' AND s.user_id IS NOT NULL)) ORDER BY i.role DESC,display_name");
  const records=await cloud().DB.prepare("SELECT e.user_id,e.activated_at,"+
    "(SELECT max(x.expires_at) FROM account_recovery_codes x WHERE x.user_id=e.user_id "+
    "AND x.consumed_at IS NULL AND x.revoked_at IS NULL AND x.expires_at>unixepoch()) expires_at "+
    "FROM partner_enrolments e JOIN partners p ON p.id=e.partner_id AND p.auth_user_id=e.user_id")
    .bind().all<{user_id:string;activated_at:number|null;expires_at:number|null}>();
  const enrolments=new Map(records.results.map(row=>[row.user_id,row]));
  const awaiting=people.filter(p=>enrolments.has(p.id)&&!enrolments.get(p.id)?.activated_at&&!p.last_login).length;
  return <section className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Accès des partenaires et agents</h1>
      {awaiting>0&&<p className="mt-3 rounded-xl bg-blue-50 px-4 py-3 font-medium text-blue-900">
        Première connexion en attente pour {awaiting} {awaiting===1?"partenaire":"partenaires"}.
      </p>}
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
        Vérifiez l’identité du titulaire par son canal habituel. Transmettez-lui en privé
        l’invitation de son compte. Chaque code est valable 30 minutes à partir de sa création.
        Préparez-le au moment de l’envoyer. Le titulaire choisit lui-même son mot de passe.
      </p>
    </div>
    <AccessPanel people={people.map(p=>({id:p.id,email:p.email,name:p.display_name,
      partner:p.role==="partner",seen:!!p.last_login,first:enrolments.has(p.id)&&!enrolments.get(p.id)?.activated_at&&!p.last_login,
      activated:!!enrolments.get(p.id)?.activated_at,until:enrolments.get(p.id)?.expires_at??null}))} />
  </section>;
}
