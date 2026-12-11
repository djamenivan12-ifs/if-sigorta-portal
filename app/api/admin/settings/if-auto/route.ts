import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/requireApiRole";
import { createServiceClient } from "@/lib/supabase/service";
import { IF_AUTO_CODE, IF_AUTO_NAME, IF_AUTO_WORKER_READY, isIfAutoOwner, validIfAutoChange } from "@/lib/automation/control";

const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  const auth = await requireApiRole(["admin"]);
  if (!auth.success) return auth.response;
  try {
    const db = createServiceClient();
    const { data, error } = await db.from("if_auto_settings").select("enabled,revision,updated_at").eq("agent_code", IF_AUTO_CODE).single();
    if (error || !data) return reply({ success: false, error: "Les paramètres IF AUTO ne sont pas encore installés." }, 503);
    return reply({ success: true, name: IF_AUTO_NAME, enabled: data.enabled, revision: data.revision,
      updatedAt: data.updated_at, workerReady: IF_AUTO_WORKER_READY, canManage: isIfAutoOwner(auth.user.id, process.env.IF_AUTO_OWNER_ID) });
  } catch {
    return reply({ success: false, error: "Paramètres IF AUTO indisponibles." }, 503);
  }
}

export async function PUT(request: Request) {
  const auth = await requireApiRole(["admin"]);
  if (!auth.success) return auth.response;
  if (!isIfAutoOwner(auth.user.id, process.env.IF_AUTO_OWNER_ID)) return reply({ success: false, error: "Seul l’administrateur principal peut modifier IF AUTO." }, 403);
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply({ success: false, error: "Origine non autorisée." }, 403);
  let body: unknown;
  try { body = await request.json(); } catch { return reply({ success: false, error: "Requête invalide." }, 400); }
  if (!validIfAutoChange(body)) return reply({ success: false, error: "Réglage invalide." }, 400);
  try {
    const db = createServiceClient();
    const { data, error } = await db.rpc("set_if_auto_enabled", { p_actor: auth.user.id, p_enabled: body.enabled, p_expected_revision: body.revision });
    if (error) return reply({ success: false, error: error.code === "40001" ? "Le réglage a changé. Rechargez la page." : "Modification IF AUTO refusée ou indisponible." },
      error.code === "40001" ? 409 : error.code === "42501" ? 403 : 503);
    if (!data || typeof data.enabled !== "boolean" || !Number.isSafeInteger(data.revision)) return reply({ success: false, error: "Résultat incertain. Rechargez les paramètres." }, 503);
    return reply({ success: true, ...data, name: IF_AUTO_NAME, workerReady: IF_AUTO_WORKER_READY, canManage: true });
  } catch {
    return reply({ success: false, error: "Résultat incertain. Rechargez les paramètres." }, 503);
  }
}
