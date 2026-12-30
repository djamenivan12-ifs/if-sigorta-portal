// Browser transport for the original Next.js screens. All requests stay on
// the current origin. Only short-lived document references reach the browser.
type Area = { id: number; name: string };
type Address = { provinceId: string; districtId: string; neighborhoodId: string };
type DocumentType = "passport" | "kimlik_front" | "kimlik_back";
type Identity = { requestCode: string; whatsappCountryCode: string; whatsappNumber: string };

// A document page uses Referrer-Policy: no-referrer. For non-CORS POSTs that
// policy would turn the browser's Origin into "null", which the release gate
// must reject. Send only the origin as referrer; never allow cross-origin
// requests or redirects, and do not weaken the server-side origin check.
const originOnly = { mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store", referrerPolicy: "origin" } as const;
export async function areas(kind: "provinces" | "districts" | "neighborhoods", parent?: string): Promise<Area[]> {
  if (kind !== "provinces" && !/^[1-9]\d*$/.test(parent ?? "")) throw new Error("invalid_address");
  const path = kind === "provinces" ? "provinces" : kind === "districts" ?
    "provinces/" + parent + "/districts" : "districts/" + parent + "/neighborhoods";
  let cursor = 0;
  const rows: Area[] = [];
  for (;;) {
    const suffix = kind === "neighborhoods" ? "?limit=500&afterId=" + cursor : "";
    const response = await fetch("/api/catalog/" + path + suffix, originOnly);
    if (!response.ok) throw new Error("catalog_unavailable");
    const page = await response.json();
    if (!Array.isArray(page.data)) throw new Error("invalid_catalog");
    for (const item of page.data) {
      if (!Number.isSafeInteger(item.id) || item.id < 1 || typeof item.name !== "string") throw new Error("invalid_area");
      rows.push({ id: item.id, name: item.name });
    }
    const next = page.pagination?.nextCursor;
    if (next == null) break;
    if (kind !== "neighborhoods" || !Number.isSafeInteger(next) || next <= cursor || !page.data.length) {
      throw new Error("invalid_cursor");
    }
    cursor = next;
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

export async function addressNames(address: Address) {
  const [provinces, districts, neighborhoods] = await Promise.all([
    areas("provinces"), areas("districts", address.provinceId), areas("neighborhoods", address.districtId),
  ]);
  const label = (rows: Area[], id: string) => rows.find(row => row.id === Number(id))?.name ?? "";
  return { province: label(provinces, address.provinceId), district: label(districts, address.districtId),
    neighborhood: label(neighborhoods, address.neighborhoodId) };
}

export async function uploadDocument(file: File, documentType: DocumentType, partner = false) {
  const url = (partner ? "/api/partner/requests/upload" : "/api/requests/upload") + "?type=" + documentType;
  let response: Response;
  try {
    response = await fetch(url, { ...originOnly, method: "POST", body: file, headers: {
      "content-type": file.type, "x-file-name": encodeURIComponent(file.name),
    }});
  } catch {
    throw new Error("Connexion interrompue pendant l’envoi du document. Vérifiez votre connexion et réessayez.");
  }
  if (!response.ok) {
    const message = response.status === 400 || response.status === 413 || response.status === 415
      ? "Document refusé. Utilisez un PDF, JPG ou PNG valide de 10 Mo maximum."
      : response.status === 401 || response.status === 403
        ? "Envoi non autorisé. Rechargez la page et réessayez."
        : response.status === 429
          ? "Trop de tentatives d’envoi. Patientez avant de réessayer."
          : "Le service d’envoi des documents est temporairement indisponible. Réessayez.";
    throw new Error(message);
  }
  const data = await response.json();
  if (!data.success || data.documentType !== documentType || !/^[a-f0-9]{64}$/.test(data.uploadToken)) {
    throw new Error("Le document n’a pas été confirmé.");
  }
  return { documentType, uploadToken: data.uploadToken as string };
}

const receiptIds = new WeakMap<File, Map<string,string>>();
export function sendPartnerReceipt(file: File, requestId: string) {
  return postReceipt(file, "/api/partner/requests/" + encodeURIComponent(requestId) + "/payment");
}

// The step 5 form holds both requestId and requestCode. Only an explicit
// partner submission may use the authenticated partner endpoint.
export function sendReceipt(file: File, identity: Identity) {
  return postReceipt(file, "/api/tracking/payment-receipt", identity);
}

async function postReceipt(file: File, endpoint: string, identity?: Identity) {
  const keys = receiptIds.get(file) ?? new Map<string,string>();
  receiptIds.set(file, keys);
  const key = identity ? endpoint + ":" + identity.requestCode : endpoint;
  const operation = keys.get(key) ?? crypto.randomUUID();
  keys.set(key, operation);
  const form = new FormData();
  form.set("operationId", operation);
  form.set("file", file);
  if (identity) {
    form.set("requestCode", identity.requestCode);
    form.set("whatsappCountryCode", identity.whatsappCountryCode);
    form.set("whatsappNumber", identity.whatsappNumber);
  }
  return fetch(endpoint, { ...originOnly, method: "POST", body: form });
}

export async function signOut() {
  const response = await fetch("/api/auth/logout", { ...originOnly, method: "POST" });
  if (!response.ok) throw new Error("Déconnexion impossible. Veuillez réessayer.");
}

export async function signIn(email: string, password: string, space: "partner" | "staff") {
  const response = await fetch("/api/auth/login", {
    ...originOnly, method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  if (response.status === 429) throw new Error("Trop de tentatives. Veuillez réessayer plus tard.");
  if (!response.ok) throw new Error("Adresse e-mail ou mot de passe incorrect.");
  const session = await fetch("/api/auth/session", originOnly);
  const role = session.ok ? (await session.json()).user?.role : null;
  if (space === "partner" ? role !== "partner" : role !== "admin" && role !== "agent") {
    await signOut();
    throw new Error("Ce compte n’est pas autorisé à accéder à cet espace.");
  }
}
