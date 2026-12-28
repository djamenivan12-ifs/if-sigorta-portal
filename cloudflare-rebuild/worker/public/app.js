const translations = {
  fr: {
    quote: "Tarif", tracking: "Suivi", staff: "Espace professionnel", language: "Langue",
    preview: "Préproduction · Tests uniquement", title: "Votre assurance santé en Turquie.",
    intro: "Retrouvez les services IF Sigorta en cours de migration vers Cloudflare.",
    trackAction: "Suivre un dossier", quoteTitle: "Calculer un tarif",
    quoteText: "Estimez le prix selon la date de naissance et la durée.", birth: "Date de naissance",
    duration: "Durée", oneYear: "1 an", twoYears: "2 ans", calculate: "Calculer",
    trackTitle: "Suivre mon dossier", trackText: "Consultez l’état avec la référence et le numéro WhatsApp.",
    reference: "Référence", country: "Indicatif", phone: "WhatsApp", search: "Consulter",
    staffText: "Connexion des comptes de test autorisés.", email: "Adresse e-mail", password: "Mot de passe",
    signIn: "Se connecter", signOut: "Se déconnecter", footer: "Environnement de préproduction isolé",
    unavailable: "Aucun tarif disponible pour cette demande.", failed: "La demande a échoué.",
    missing: "Aucun dossier correspondant.", limited: "Trop de tentatives. Réessayez plus tard.",
    signedIn: "Session ouverte", signedOut: "Session fermée", invalid: "Identifiants invalides.",
    status: "État", policy: "Police disponible", yes: "Oui", no: "Non",
    waiting_payment: "En attente de paiement", payment_review: "Paiement en vérification",
    payment_confirmed: "Paiement confirmé", policy_preparation: "Préparation de la police",
    policy_available: "Police disponible", payment_rejected: "Paiement refusé", cancelled: "Annulé", draft: "Brouillon",
  },
  en: {
    quote: "Quote", tracking: "Tracking", staff: "Staff area", language: "Language",
    preview: "Preview · Testing only", title: "Your health insurance in Türkiye.",
    intro: "Explore IF Sigorta services being migrated to Cloudflare.",
    trackAction: "Track a request", quoteTitle: "Calculate a quote",
    quoteText: "Estimate the price by birth date and duration.", birth: "Date of birth",
    duration: "Duration", oneYear: "1 year", twoYears: "2 years", calculate: "Calculate",
    trackTitle: "Track my request", trackText: "Check the status using your reference and WhatsApp number.",
    reference: "Reference", country: "Country code", phone: "WhatsApp", search: "Check",
    staffText: "Sign in with an authorized test account.", email: "Email address", password: "Password",
    signIn: "Sign in", signOut: "Sign out", footer: "Isolated preview environment",
    unavailable: "No quote is available for this request.", failed: "The request failed.",
    missing: "No matching request.", limited: "Too many attempts. Try again later.",
    signedIn: "Signed in", signedOut: "Signed out", invalid: "Invalid credentials.",
    status: "Status", policy: "Policy available", yes: "Yes", no: "No",
    waiting_payment: "Awaiting payment", payment_review: "Payment under review",
    payment_confirmed: "Payment confirmed", policy_preparation: "Policy preparation",
    policy_available: "Policy available", payment_rejected: "Payment rejected", cancelled: "Cancelled", draft: "Draft",
  },
  tr: {
    quote: "Fiyat", tracking: "Takip", staff: "Personel alanı", language: "Dil",
    preview: "Önizleme · Yalnızca test", title: "Türkiye’de sağlık sigortanız.",
    intro: "Cloudflare’e taşınmakta olan IF Sigorta hizmetlerini keşfedin.",
    trackAction: "Başvuruyu takip et", quoteTitle: "Fiyat hesapla",
    quoteText: "Doğum tarihi ve süreye göre fiyatı hesaplayın.", birth: "Doğum tarihi",
    duration: "Süre", oneYear: "1 yıl", twoYears: "2 yıl", calculate: "Hesapla",
    trackTitle: "Başvurumu takip et", trackText: "Referans ve WhatsApp numaranızla durumu kontrol edin.",
    reference: "Referans", country: "Ülke kodu", phone: "WhatsApp", search: "Kontrol et",
    staffText: "Yetkili test hesaplarıyla giriş yapın.", email: "E-posta adresi", password: "Şifre",
    signIn: "Giriş yap", signOut: "Çıkış yap", footer: "İzole önizleme ortamı",
    unavailable: "Bu başvuru için fiyat bulunamadı.", failed: "İstek başarısız oldu.",
    missing: "Eşleşen başvuru bulunamadı.", limited: "Çok fazla deneme. Daha sonra tekrar deneyin.",
    signedIn: "Oturum açıldı", signedOut: "Oturum kapatıldı", invalid: "Geçersiz giriş bilgileri.",
    status: "Durum", policy: "Poliçe mevcut", yes: "Evet", no: "Hayır",
    waiting_payment: "Ödeme bekleniyor", payment_review: "Ödeme inceleniyor",
    payment_confirmed: "Ödeme onaylandı", policy_preparation: "Poliçe hazırlanıyor",
    policy_available: "Poliçe mevcut", payment_rejected: "Ödeme reddedildi", cancelled: "İptal edildi", draft: "Taslak",
  },
};
Object.assign(translations.fr, {
  partnerPrices: "Mes tarifs", ageBand: "Âge", noPrices: "Aucun tarif actif.", passport: "Passeport",
  testBank: "Coordonnées de test uniquement. N’effectuez aucun virement réel.",
  bankUnavailable: "Coordonnées bancaires de test indisponibles.",
  receiptFormats: "PDF, JPEG ou PNG jusqu’à 10 Mo", refreshRequest: "Le dossier a changé. Rouvrez-le pour vérifier le paiement.",
  cancelRequest: "Annuler le dossier", confirmCancel: "Annuler ce dossier ?", insurer: "Assureur",
  startPolicy: "Commencer la préparation", policyStart: "Début de police", policyEnd: "Fin de police",
  policyFile: "Police PDF, année", savePolicies: "Enregistrer les polices",
  loadDraft: "Charger le brouillon", saveDraft: "Enregistrer le brouillon", draftSaved: "Brouillon enregistré",
  draftLoaded: "Brouillon chargé", noDraft: "Aucun brouillon", draftConflict: "Brouillon modifié dans une autre fenêtre.",
  receiptFile: "Justificatif de paiement", sendReceipt: "Envoyer le justificatif de test", receiptSent: "Justificatif enregistré",
  confirmPayment: "Confirmer le paiement", rejectPayment: "Refuser le paiement", rejectionReason: "Motif du refus",
  decisionSaved: "Décision enregistrée", download: "Télécharger", policyYear: "Police, année",
  workspace: "Dossiers professionnels", searchLabel: "Rechercher un dossier", previous: "Précédent", next: "Suivant",
  claim: "Prendre en charge", noRequests: "Aucun dossier.", requestCount: "Dossiers", assigned: "Dossier pris en charge",
  newRequest: "Nouvelle demande", requestWarning: "Préproduction. Utilisez uniquement des données et documents fictifs.",
  personal: "Informations personnelles", firstName: "Prénom", lastName: "Nom", fatherName: "Prénom du père",
  gender: "Sexe", female: "Féminin", male: "Masculin", nationality: "Nationalité", address: "Adresse en Turquie",
  province: "Province", district: "District", neighborhood: "Quartier", street: "Rue", building: "Numéro du bâtiment",
  apartment: "Appartement", coverage: "Couverture et documents", passportNumber: "Numéro de passeport",
  hasKimlik: "Kimlik", startDate: "Début de couverture", kimlikNumber: "Numéro Kimlik", kimlikExpiry: "Expiration du Kimlik",
  passportFile: "Passeport (PDF, JPEG, PNG)", kimlikFront: "Recto Kimlik", kimlikBack: "Verso Kimlik",
  submitRequest: "Envoyer la demande de test", requestCreated: "Demande enregistrée", catalogFailed: "Impossible de charger les adresses.",
  invalidFile: "Choisissez un document PDF, JPEG ou PNG de 10 Mo maximum.", priceUnavailable: "Aucun tarif disponible pour cet âge.",
  duplicate: "Une demande similaire existe déjà.", uploadFailed: "Le document n’a pas pu être envoyé."
});
Object.assign(translations.en, {
  partnerPrices: "My rates", ageBand: "Age", noPrices: "No active rates.", passport: "Passport",
  testBank: "Test bank details only. Do not send real money.",
  bankUnavailable: "Test bank details are unavailable.",
  receiptFormats: "PDF, JPEG or PNG up to 10 MB", refreshRequest: "The request has changed. Reopen it to check the payment.",
  cancelRequest: "Cancel request", confirmCancel: "Cancel this request?", insurer: "Insurer",
  startPolicy: "Start preparation", policyStart: "Policy start", policyEnd: "Policy end",
  policyFile: "Policy PDF, year", savePolicies: "Save policies",
  loadDraft: "Load draft", saveDraft: "Save draft", draftSaved: "Draft saved",
  draftLoaded: "Draft loaded", noDraft: "No draft", draftConflict: "Draft changed in another window.",
  receiptFile: "Payment receipt", sendReceipt: "Send test receipt", receiptSent: "Receipt saved",
  confirmPayment: "Confirm payment", rejectPayment: "Reject payment", rejectionReason: "Reason for rejection",
  decisionSaved: "Decision saved", download: "Download", policyYear: "Policy, year",
  workspace: "Professional requests", searchLabel: "Search requests", previous: "Previous", next: "Next",
  claim: "Claim request", noRequests: "No requests.", requestCount: "Requests", assigned: "Request claimed",
  newRequest: "New request", requestWarning: "Preview. Use fictional data and documents only.",
  personal: "Personal information", firstName: "First name", lastName: "Last name", fatherName: "Father's name",
  gender: "Gender", female: "Female", male: "Male", nationality: "Nationality", address: "Address in Türkiye",
  province: "Province", district: "District", neighborhood: "Neighborhood", street: "Street", building: "Building number",
  apartment: "Apartment", coverage: "Coverage and documents", passportNumber: "Passport number",
  hasKimlik: "Kimlik", startDate: "Coverage start", kimlikNumber: "Kimlik number", kimlikExpiry: "Kimlik expiry",
  passportFile: "Passport (PDF, JPEG, PNG)", kimlikFront: "Kimlik front", kimlikBack: "Kimlik back",
  submitRequest: "Submit test request", requestCreated: "Request saved", catalogFailed: "Unable to load addresses.",
  invalidFile: "Choose a PDF, JPEG or PNG document up to 10 MB.", priceUnavailable: "No price is available for this age.",
  duplicate: "A similar request already exists.", uploadFailed: "The document could not be uploaded."
});
Object.assign(translations.tr, {
  partnerPrices: "Tarifelerim", ageBand: "Yaş", noPrices: "Etkin tarife yok.", passport: "Pasaport",
  testBank: "Yalnızca test amaçlı banka bilgileri. Gerçek para göndermeyin.",
  bankUnavailable: "Test banka bilgileri mevcut değil.",
  receiptFormats: "En fazla 10 MB, PDF, JPEG veya PNG", refreshRequest: "Başvuru değişti. Ödemeyi kontrol etmek için başvuruyu tekrar açın.",
  cancelRequest: "Başvuruyu iptal et", confirmCancel: "Bu başvuru iptal edilsin mi?", insurer: "Sigorta şirketi",
  startPolicy: "Hazırlığı başlat", policyStart: "Poliçe başlangıcı", policyEnd: "Poliçe bitişi",
  policyFile: "Poliçe PDF yılı", savePolicies: "Poliçeleri kaydet",
  loadDraft: "Taslağı yükle", saveDraft: "Taslağı kaydet", draftSaved: "Taslak kaydedildi",
  draftLoaded: "Taslak yüklendi", noDraft: "Taslak yok", draftConflict: "Taslak başka bir pencerede değişti.",
  receiptFile: "Ödeme dekontu", sendReceipt: "Test dekontunu gönder", receiptSent: "Dekont kaydedildi",
  confirmPayment: "Ödemeyi onayla", rejectPayment: "Ödemeyi reddet", rejectionReason: "Ret nedeni",
  decisionSaved: "Karar kaydedildi", download: "İndir", policyYear: "Poliçe yılı",
  workspace: "Başvurular", searchLabel: "Başvuru ara", previous: "Önceki", next: "Sonraki",
  claim: "Başvuruyu üstlen", noRequests: "Başvuru yok.", requestCount: "Başvurular", assigned: "Başvuru üstlenildi",
  newRequest: "Yeni başvuru", requestWarning: "Önizleme. Yalnızca kurgusal veri ve belgeler kullanın.",
  personal: "Kişisel bilgiler", firstName: "Ad", lastName: "Soyad", fatherName: "Baba adı",
  gender: "Cinsiyet", female: "Kadın", male: "Erkek", nationality: "Uyruk", address: "Türkiye adresi",
  province: "İl", district: "İlçe", neighborhood: "Mahalle", street: "Sokak", building: "Bina numarası",
  apartment: "Daire", coverage: "Teminat ve belgeler", passportNumber: "Pasaport numarası",
  hasKimlik: "Kimlik", startDate: "Teminat başlangıcı", kimlikNumber: "Kimlik numarası", kimlikExpiry: "Kimlik bitiş tarihi",
  passportFile: "Pasaport (PDF, JPEG, PNG)", kimlikFront: "Kimlik ön yüzü", kimlikBack: "Kimlik arka yüzü",
  submitRequest: "Test başvurusunu gönder", requestCreated: "Başvuru kaydedildi", catalogFailed: "Adresler yüklenemedi.",
  invalidFile: "En fazla 10 MB boyutunda PDF, JPEG veya PNG seçin.", priceUnavailable: "Bu yaş için fiyat bulunamadı.",
  duplicate: "Benzer bir başvuru zaten var.", uploadFailed: "Belge yüklenemedi."
});
let language = "fr";
const t = key => translations[language][key] ?? key;
const byId = id => document.getElementById(id);
function translate() {
  document.documentElement.lang = language;
  document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-try-minor]").forEach(el => { el.textContent = formatLira(Number(el.dataset.tryMinor)); });
  document.querySelectorAll("[data-created-at]").forEach(el => { el.textContent = queueDate(el.dataset.createdAt); });
}
byId("language").addEventListener("change", event => { language = event.target.value; translate(); });

async function api(path, body) {
  const response = await fetch(path, { method: "POST", credentials: "same-origin",
    headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(response.status === 429 ? "limited" : response.status === 404 ? "missing" :
    response.status === 401 ? "invalid" : "failed");
  return data;
}
function bindForm(id, resultId, action) {
  const form = byId(id), result = byId(resultId);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    result.textContent = "";
    try { await action(Object.fromEntries(new FormData(form)), result, form); }
    catch (error) { result.textContent = t(error.message); }
    finally { button.disabled = false; }
  });
}
let quoteVersion = 0;
function clearQuote() {
  ++quoteVersion;
  byId("quote-result").replaceChildren();
}
for (const event of ["input", "change", "reset"]) byId("quote-form").addEventListener(event, clearQuote);
bindForm("quote-form", "quote-result", async (data, result) => {
  const version = ++quoteVersion;
  const session = sessionVersion;
  try {
    const quote = await api(currentUser?.role === "partner" ? "/api/partner/insurance/price" : "/api/insurance/price",
      { birthDate: data.birthDate, duration: Number(data.duration) });
    if (session !== sessionVersion || version !== quoteVersion) return;
    if (!quote.available) {
      result.replaceChildren(translatedElement("span", "unavailable"));
      return;
    }
    const minor = Math.round(quote.price * 100);
    if (typeof quote.price !== "number" || !Number.isSafeInteger(minor) || minor <= 0) throw new Error("failed");
    const amount = document.createElement("span");
    amount.dataset.tryMinor = String(minor);
    amount.textContent = formatLira(minor);
    result.replaceChildren(amount);
  } catch (error) {
    if (session !== sessionVersion || version !== quoteVersion) return;
    const key = ["limited", "missing", "invalid"].includes(error.message) ? error.message : "failed";
    result.replaceChildren(translatedElement("span", key));
  }
});
let trackedIdentity = null, receiptOperation = null;
const trackingCode = new URLSearchParams(location.search).get("code");
if (trackingCode && /^[A-Z0-9-]{1,64}$/.test(trackingCode)) {
  byId("tracking-form").elements.requestCode.value = trackingCode;
}
Object.assign(translations.fr,{recoverTitle:"Récupérer un compte",recoveryCode:"Code de récupération",newPassword:"Nouveau mot de passe",recovered:"Mot de passe modifié."});
Object.assign(translations.en,{recoverTitle:"Recover account",recoveryCode:"Recovery code",newPassword:"New password",recovered:"Password changed."});
Object.assign(translations.tr,{recoverTitle:"Hesabı kurtar",recoveryCode:"Kurtarma kodu",newPassword:"Yeni parola",recovered:"Parola değiştirildi."});
byId("recovery-form").addEventListener("submit",async event=>{
  event.preventDefault();const form=event.target,result=byId("recovery-result"),data=Object.fromEntries(new FormData(form));
  try{
    const response=await fetch("/api/auth/recover",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
    if(!response.ok)throw Error();form.reset();result.textContent=t("recovered");
  }catch{result.textContent=t("failed");}
});
Object.assign(translations.fr, { issued: "Police émise", deferred: "Ce document est temporairement indisponible. Contactez IF Sigorta pour obtenir une copie." });
Object.assign(translations.en, { issued: "Policy issued", deferred: "This document is temporarily unavailable. Contact IF Sigorta for a copy." });
Object.assign(translations.tr, { issued: "Poliçe düzenlendi", deferred: "Bu belgeye geçici olarak erişilemiyor. Kopyası için IF Sigorta ile iletişime geçin." });
function unavailablePolicy(container, year) {
  const notice = document.createElement("p");
  notice.append(translatedElement("span", "policyYear"), " " + year + " · ", translatedElement("span", "deferred"));
  const contact = byId("contact-link");
  if (contact && !contact.hidden && /^https:\/\/wa\.me\/\d+$/.test(contact.href)) {
    const link = document.createElement("a");
    link.href = contact.href; link.rel = "noopener noreferrer"; link.textContent = "WhatsApp";
    notice.append(" ", link);
  }
  container.append(notice);
}
bindForm("tracking-form", "tracking-result", async (data, result) => {
  const session = sessionVersion;
  trackedIdentity = null; byId("receipt-form").hidden = true; byId("policy-actions").replaceChildren();
  document.dispatchEvent(new CustomEvent("if-tracking", { detail: null }));
  const tracking = await api("/api/tracking", data);
  if (session !== sessionVersion) return;
  document.dispatchEvent(new CustomEvent("if-tracking", { detail: tracking.request.status }));
  trackedIdentity = data; receiptOperation = crypto.randomUUID();
  const status = tracking.policies?.some(p => p.temporarilyUnavailable) ? "issued" : tracking.request.status;
  result.textContent = t("status") + " · " + t(status) + "\n" +
    t("policy") + " · " + t(tracking.policy.available ? "yes" : "no");
  byId("receipt-form").hidden = !["waiting_payment", "payment_rejected"].includes(tracking.request.status);
  for (const policy of tracking.policies ?? []) {
    if (policy.temporarilyUnavailable) unavailablePolicy(byId("policy-actions"), policy.policyYear);
    if (!policy.available) continue;
    const button = document.createElement("button");
    button.type = "button"; button.textContent = t("download") + " · " + t("policyYear") + " " + policy.policyYear;
    button.addEventListener("click", async () => {
      try {
        const response = await fetch("/api/tracking/policy", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...trackedIdentity, policyYear: policy.policyYear }) });
        if (!response.ok) throw new Error("failed");
        const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
        link.href = url; link.download = "policy-" + policy.policyYear + ".pdf"; link.click(); URL.revokeObjectURL(url);
      } catch { result.textContent = t("failed"); }
    });
    byId("policy-actions").append(button);
  }
});
byId("receipt-form").elements.file.addEventListener("change", () => { receiptOperation = crypto.randomUUID(); });
bindForm("receipt-form", "tracking-result", async (data, result, form) => {
  if (!trackedIdentity || !receiptOperation) throw new Error("failed");
  const body = new FormData(form);
  for (const [key, value] of Object.entries(trackedIdentity)) body.set(key, value);
  body.set("operationId", receiptOperation);
  const response = await fetch("/api/tracking/payment-receipt", { method: "POST", body });
  if (!response.ok) throw new Error(response.status === 429 ? "limited" : "failed");
  result.textContent = t("receiptSent"); form.reset(); form.hidden = true; receiptOperation = null;
  document.dispatchEvent(new CustomEvent("if-tracking", { detail: null }));
});
let sessionVersion = 0;
function showSession(user) {
  ++sessionVersion; ++queueVersion;
  const wasPartner = currentUser?.role === "partner";
  if (user || currentUser) {
    trackedIdentity = null; receiptOperation = null;
    byId("tracking-form").reset(); byId("receipt-form").reset(); byId("receipt-form").hidden = true;
    byId("tracking-result").textContent = "";
    byId("policy-actions").replaceChildren();
    document.dispatchEvent(new CustomEvent("if-tracking", { detail: null }));
  }
  byId("login-form").hidden = !!user;
  byId("logout").hidden = !user;
  if (user) byId("staff-result").textContent = t("signedIn") + " · " + user.role;
  currentUser = user;
  clearQuote();
  byId("request-result").textContent = "";
  configureQueue(user);
  byId("partner-prices")?.remove();
  if (user?.role === "partner") renderPartnerPrices();
  document.dispatchEvent(new CustomEvent("if-session", { detail: user }));
  byId("draft-controls").hidden = user?.role !== "partner";
  byId("draft-result").textContent = "";
  draftVersion = 0; submissionId = null; uploadedFiles.clear();
  if (wasPartner) { ++catalogVersion; requestForm.reset(); resetSelect(districtSelect); resetSelect(neighborhoodSelect); updateKimlik(); }
  byId("workspace").hidden = !user;
  byId("queue-list").replaceChildren();
  byId("queue-detail").replaceChildren();
  byId("queue-detail").hidden = true;
  byId("queue-status").textContent = "";
  if (user) loadQueue();
}
bindForm("login-form", "staff-result", async (data, result, form) => {
  await api("/api/auth/login", data);
  form.reset();
  const response = await fetch("/api/auth/session", { credentials: "same-origin" });
  if (!response.ok) throw new Error("failed");
  showSession((await response.json()).user);
});
byId("logout").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", {});
    showSession(null);
    byId("staff-result").textContent = t("signedOut");
  } catch (error) { byId("staff-result").textContent = t(error.message); }
});
// All deferred modules must have registered their if-session listeners before session restoration.
document.addEventListener("DOMContentLoaded", async () => {
  if (sessionVersion !== 0) return;
  try {
    const response = await fetch("/api/auth/session", { credentials: "same-origin" });
    if (!response.ok) return;
    const { user } = await response.json();
    if (sessionVersion === 0) showSession(user);
  } catch {}
}, { once: true });

const requestForm = byId("request-form");
const field = name => requestForm.elements.namedItem(name);
const provinceSelect = field("provinceId"), districtSelect = field("districtId"), neighborhoodSelect = field("neighborhoodId");
let catalogVersion = 0;
function resetSelect(select) {
  select.replaceChildren(new Option("—", ""));
  select.disabled = true;
}
function fillSelect(select, rows) {
  select.replaceChildren(new Option("—", ""), ...rows.map(row => new Option(row.name, String(row.id))));
  select.disabled = false;
}
async function catalog(path) {
  const response = await fetch("/api/catalog/" + path);
  if (!response.ok) throw new Error("catalogFailed");
  return response.json();
}
function catalogError() { byId("request-result").textContent = t("catalogFailed"); }
catalog("provinces").then(data => fillSelect(provinceSelect, data.data)).catch(catalogError);
provinceSelect.addEventListener("change", async () => {
  const version = ++catalogVersion;
  resetSelect(districtSelect); resetSelect(neighborhoodSelect);
  if (!provinceSelect.value) return;
  try {
    const data = await catalog("provinces/" + provinceSelect.value + "/districts");
    if (version === catalogVersion) fillSelect(districtSelect, data.data);
  } catch { if (version === catalogVersion) catalogError(); }
});
districtSelect.addEventListener("change", async () => {
  const version = ++catalogVersion;
  resetSelect(neighborhoodSelect);
  if (!districtSelect.value) return;
  try {
    let cursor = 0, rows = [];
    do {
      const data = await catalog("districts/" + districtSelect.value + "/neighborhoods?limit=500&afterId=" + cursor);
      if (version !== catalogVersion) return;
      rows.push(...data.data);
      cursor = data.pagination.nextCursor;
    } while (cursor);
    rows.sort((a, b) => a.name.localeCompare(b.name, "tr"));
    fillSelect(neighborhoodSelect, rows);
  } catch { if (version === catalogVersion) catalogError(); }
});
function updateKimlik() {
  const enabled = field("hasKimlik").value === "yes";
  document.querySelectorAll(".kimlik-field").forEach(label => {
    label.hidden = !enabled;
    const input = label.querySelector("input");
    input.disabled = !enabled; input.required = enabled;
  });
  byId("start-date-field").hidden = enabled;
  field("insuranceStartDate").disabled = enabled;
  field("insuranceStartDate").required = !enabled;
}
field("hasKimlik").addEventListener("change", updateKimlik);
field("insuranceStartDate").min = new Date().toISOString().slice(0, 10);
updateKimlik();
const uploadedFiles = new Map();
let submissionId = null, draftVersion = 0;
async function uploadDocument(file, type, partner) {
  const session = sessionVersion;
  if (!file || !["application/pdf", "image/jpeg", "image/png"].includes(file.type) || file.size > 10 * 1024 * 1024 || !file.size) {
    throw new Error("invalidFile");
  }
  if (uploadedFiles.has(file)) return uploadedFiles.get(file);
  const response = await fetch((partner ? "/api/partner/requests/upload" : "/api/requests/upload") + "?type=" + type, { method: "POST", credentials: "same-origin",
    headers: { "content-type": file.type, "x-file-name": encodeURIComponent(file.name) }, body: file });
  if (!response.ok) throw new Error(response.status === 429 ? "limited" : "uploadFailed");
  const data = await response.json();
  if (session !== sessionVersion) throw new Error("failed");
  const document = { documentType: type, uploadToken: data.uploadToken };
  uploadedFiles.set(file, document);
  return document;
}
requestForm.addEventListener("input", () => { submissionId = null; });
requestForm.addEventListener("change", () => { submissionId = null; });
bindForm("request-form", "request-result", async (data, result, form) => {
  const session = sessionVersion;
  const hasKimlik = data.hasKimlik === "yes";
  const partner = currentUser?.role === "partner";
  const documents = [await uploadDocument(field("passportFile").files[0], "passport", partner)];
  if (hasKimlik) {
    documents.push(await uploadDocument(field("kimlikFront").files[0], "kimlik_front", partner));
    documents.push(await uploadDocument(field("kimlikBack").files[0], "kimlik_back", partner));
  }
  const { provinceId, districtId, neighborhoodId, street, buildingNumber, apartmentNumber } = data;
  const payload = { firstName: data.firstName, lastName: data.lastName, fatherName: data.fatherName,
    birthDate: data.birthDate, gender: data.gender, nationality: data.nationality,
    whatsappCountryCode: data.whatsappCountryCode, whatsappNumber: data.whatsappNumber,
    passportNumber: data.passportNumber, duration: Number(data.duration), hasKimlik,
    kimlikNumber: data.kimlikNumber, kimlikExpirationDate: data.kimlikExpirationDate,
    insuranceStartDate: data.insuranceStartDate, preferredLanguage: language,
    address: { provinceId, districtId, neighborhoodId, street, buildingNumber, apartmentNumber } };
  if (partner && !submissionId) submissionId = crypto.randomUUID();
  const response = await fetch(partner ? "/api/partner/requests" : "/api/requests", { method: "POST", credentials: "same-origin",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ payload, documents, ...(partner ? { submissionId } : {}) }) });
  const reply = await response.json();
  if (session !== sessionVersion) return;
  if (!response.ok) throw new Error(reply.error === "price_unavailable" ? "priceUnavailable" :
    reply.error === "duplicate_request" ? "duplicate" : response.status === 429 ? "limited" : "failed");
  result.textContent = t("requestCreated") + " · " + reply.requestCode;
  form.reset(); ++catalogVersion; resetSelect(districtSelect); resetSelect(neighborhoodSelect); updateKimlik();
  uploadedFiles.clear(); submissionId = null; draftVersion = 0;
  if (partner) {
    queueOffset = 0; queueQuery = ""; byId("queue-search").reset();
    await loadQueue();
    if (session === sessionVersion) await showRequest(reply.requestId);
  } else {
    const {whatsappCountryCode, whatsappNumber} = data;
    const code = reply.requestCode;
    const follow = translatedElement("button", "trackAction");
    follow.type = "button";
    follow.addEventListener("click", () => {
      const tracking = byId("tracking-form");
      tracking.elements.requestCode.value = code;
      tracking.elements.whatsappCountryCode.value = whatsappCountryCode;
      tracking.elements.whatsappNumber.value = whatsappNumber;
      tracking.requestSubmit();
      byId("tracking").scrollIntoView({block:"start"});
    });
    result.append(document.createElement("br"), follow);
  }
});

byId("draft-save").addEventListener("click", async () => {
  const session = sessionVersion;
  const result = byId("draft-result");
  try {
    const payload = Object.fromEntries([...new FormData(requestForm)].filter(([, value]) => typeof value === "string"));
    const response = await fetch("/api/partner/draft", { method: "PUT", credentials: "same-origin",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ version: draftVersion, payload }) });
    if (!response.ok) throw new Error(response.status === 409 ? "draftConflict" : "failed");
    const { version } = await response.json();
    if (session !== sessionVersion) return;
    draftVersion = version; result.textContent = t("draftSaved");
  } catch (error) { result.textContent = t(error.message); }
});
byId("draft-load").addEventListener("click", async () => {
  const session = sessionVersion;
  const result = byId("draft-result");
  try {
    const data = await getJson("/api/partner/draft");
    if (session !== sessionVersion) return;
    if (!data.draft) { result.textContent = t("noDraft"); return; }
    const p = data.draft.payload;
    const version = ++catalogVersion;
    requestForm.reset(); uploadedFiles.clear(); submissionId = null;
    resetSelect(districtSelect); resetSelect(neighborhoodSelect);
    for (const [key, value] of Object.entries(p)) {
      const input = field(key);
      if (input && typeof value === "string" && !["file", "select-one"].includes(input.type)) input.value = value;
    }
    for (const key of ["gender", "hasKimlik", "duration"]) if (typeof p[key] === "string") field(key).value = p[key];
    updateKimlik();
    if (p.provinceId) {
      provinceSelect.value = p.provinceId;
      const districts = await catalog("provinces/" + encodeURIComponent(p.provinceId) + "/districts");
      if (version !== catalogVersion) return;
      fillSelect(districtSelect, districts.data); districtSelect.value = p.districtId ?? "";
      if (districtSelect.value) {
        let cursor = 0, rows = [];
        do {
          const page = await catalog("districts/" + encodeURIComponent(districtSelect.value) + "/neighborhoods?limit=500&afterId=" + cursor);
          if (version !== catalogVersion) return;
          rows.push(...page.data); cursor = page.pagination.nextCursor;
        } while (cursor);
        fillSelect(neighborhoodSelect, rows.sort((a,b) => a.name.localeCompare(b.name, "tr")));
        neighborhoodSelect.value = p.neighborhoodId ?? "";
      }
    }
    draftVersion = data.draft.version; result.textContent = t("draftLoaded");
  } catch { result.textContent = t("failed"); }
});

Object.assign(translations.fr, {
  queueAll: "Tous", queueSource: "Origine", queueDirect: "Client direct", queuePartner: "Partenaire",
  queueAgent: "Responsable", queueMe: "Mes dossiers", queueUnassigned: "Sans responsable",
  queueFrom: "Créé à partir du (Istanbul)", queueTo: "Créé jusqu’au (Istanbul)", queueReset: "Réinitialiser",
  queueDates: "La date de fin doit être égale ou postérieure à la date de début.",
  queueAssign: "Enregistrer l’attribution", queueSaved: "Attribution enregistrée.",
  queueConflict: "L’attribution a changé. Rouvrez le dossier pour vérifier le responsable.",
  queueWaiting: "Justificatif à envoyer", queueProcessing: "Assurance en préparation",
  queueStaffSearch: "Référence, nom, WhatsApp, passeport, Kimlik ou partenaire", queuePartnerSearch: "Référence ou nom du client"
});
Object.assign(translations.en, {
  queueAll: "All", queueSource: "Source", queueDirect: "Direct client", queuePartner: "Partner",
  queueAgent: "Assigned to", queueMe: "My requests", queueUnassigned: "Unassigned",
  queueFrom: "Created from (Istanbul)", queueTo: "Created through (Istanbul)", queueReset: "Reset",
  queueDates: "The end date must be on or after the start date.",
  queueAssign: "Save assignment", queueSaved: "Assignment saved.",
  queueConflict: "The assignment changed. Reopen the request to check the assignee.",
  queueWaiting: "Receipt needed", queueProcessing: "Insurance in preparation",
  queueStaffSearch: "Reference, name, WhatsApp, passport, Kimlik or partner", queuePartnerSearch: "Reference or client name"
});
Object.assign(translations.tr, {
  queueAll: "Tümü", queueSource: "Kaynak", queueDirect: "Doğrudan müşteri", queuePartner: "İş ortağı",
  queueAgent: "Sorumlu", queueMe: "Başvurularım", queueUnassigned: "Atanmamış",
  queueFrom: "İlk başvuru tarihi (İstanbul)", queueTo: "Son başvuru tarihi (İstanbul)", queueReset: "Sıfırla",
  queueDates: "Bitiş tarihi başlangıç tarihinden önce olamaz.",
  queueAssign: "Atamayı kaydet", queueSaved: "Atama kaydedildi.",
  queueConflict: "Atama değişti. Sorumluyu kontrol etmek için başvuruyu tekrar açın.",
  queueWaiting: "Dekont bekleniyor", queueProcessing: "Sigorta hazırlanıyor",
  queueStaffSearch: "Referans, ad, WhatsApp, pasaport, kimlik veya iş ortağı", queuePartnerSearch: "Referans veya müşteri adı"
});
let currentUser = null, queueOffset = 0, queueQuery = "", queueVersion = 0, queueAgents = [];
const queueSize = 20;
const queueForm = byId("queue-search");
const queuePath = () => currentUser?.role === "partner" ? "/api/partner/requests" : "/api/admin/requests";
async function getJson(path) {
  const response = await fetch(path, { credentials: "same-origin" });
  if (!response.ok) throw new Error("failed");
  return response.json();
}
function translatedElement(tag, key) {
  const element = document.createElement(tag);
  element.dataset.i18n = key;
  element.textContent = t(key);
  return element;
}
function queueOption(value, key) {
  const option = translatedElement("option", key);
  option.value = value;
  return option;
}
function configureQueue(user) {
  queueOffset = 0; queueQuery = ""; queueAgents = [];
  queueForm.reset();
  const partner = user?.role === "partner";
  const input = queueForm.elements.q, submit = queueForm.querySelector('button[data-i18n="search"]');
  input.type = "search"; input.maxLength = partner ? 200 : 100;
  const search = document.createElement("label");
  search.append(translatedElement("span", partner ? "queuePartnerSearch" : "queueStaffSearch"), input);
  queueForm.replaceChildren(search, submit);
  if (!user) return;
  const fields = document.createElement("div"), controls = document.createElement("div");
  fields.className = "fields"; controls.className = "queue-controls";
  function addField(name, key, options) {
    const label = document.createElement("label");
    const field = document.createElement(options ? "select" : "input");
    field.name = name;
    if (options) field.append(queueOption("", "queueAll"), ...options.map(([value, text]) => queueOption(value, text)));
    else field.type = "date";
    label.append(translatedElement("span", key), field); fields.append(label);
  }
  addField("status", "status", partner
    ? [["waiting", "queueWaiting"], ["review", "payment_review"], ["processing", "queueProcessing"],
      ["available", "policy_available"], ["cancelled", "cancelled"]]
    : ["draft", "waiting_payment", "payment_review", "payment_confirmed", "policy_preparation",
      "policy_available", "payment_rejected", "cancelled"].map(status => [status, status]));
  if (!partner) {
    addField("source", "queueSource", [["direct", "queueDirect"], ["partner", "queuePartner"]]);
    addField("duration", "duration", [["1", "oneYear"], ["2", "twoYears"]]);
    addField("nationality", "nationality", []);
    addField("agent", "queueAgent", [["me", "queueMe"], ["unassigned", "queueUnassigned"]]);
    addField("dateFrom", "queueFrom"); addField("dateTo", "queueTo");
  }
  const reset = translatedElement("button", "queueReset"); reset.type = "button";
  reset.addEventListener("click", () => {
    queueForm.reset(); queueQuery = ""; queueOffset = 0; loadQueue();
  });
  controls.append(submit, reset);
  queueForm.append(fields, controls);
}
function refreshQueueOptions(data) {
  if (currentUser.role === "partner") return;
  queueAgents = currentUser.role === "admin" ? data.agents ?? [] : [];
  function update(select, options) {
    const previous = select.value;
    select.querySelectorAll("option:not([data-i18n])").forEach(option => option.remove());
    select.append(...options);
    if (previous && ![...select.options].some(option => option.value === previous)) select.append(new Option(previous, previous));
    select.value = previous;
  }
  update(queueForm.elements.nationality, (data.nationalities ?? []).map(name => new Option(name, name)));
  update(queueForm.elements.agent, queueAgents.filter(agent => agent.id !== currentUser.id).map(agent => new Option(agent.name, agent.id)));
}
function queueDate(value) {
  return new Intl.DateTimeFormat(language, { timeZone: "Europe/Istanbul", dateStyle: "short" }).format(new Date(value));
}
function renderAssignment(detail, base, row) {
  const form = document.createElement("form"), label = document.createElement("label");
  const select = document.createElement("select"), submit = translatedElement("button", "queueAssign");
  const message = document.createElement("p"); message.setAttribute("role", "status");
  select.name = "agentId";
  select.append(queueOption("", "queueUnassigned"), ...queueAgents.map(agent => new Option(agent.name, agent.id)));
  if (row.assigned_agent_id && !queueAgents.some(agent => agent.id === row.assigned_agent_id)) {
    const previous = new Option(row.assigned_agent_id, row.assigned_agent_id); previous.disabled = true; select.append(previous);
  }
  const original = row.assigned_agent_id ?? "";
  select.value = original; submit.disabled = true;
  select.addEventListener("change", () => { submit.disabled = select.value === original; });
  label.append(translatedElement("span", "queueAgent"), select);
  form.append(label, submit, message); detail.append(form);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled || currentUser?.role !== "admin") return;
    submit.disabled = true; select.disabled = true;
    const session = sessionVersion;
    try {
      const response = await fetch(base + "/assign", { method: "PATCH", credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: select.value || null, expectedAgentId: original || null }) });
      if (!form.isConnected || session !== sessionVersion) return;
      if (response.status === 409 || response.status === 404) {
        message.replaceChildren(translatedElement("span", "queueConflict")); return;
      }
      if (!response.ok) throw new Error("failed");
      await loadQueue();
      if (session === sessionVersion) byId("queue-status").prepend(translatedElement("span", "queueSaved"), " ");
    } catch {
      message.replaceChildren(translatedElement("span", "failed"));
      submit.disabled = false; select.disabled = false;
    }
  });
}
function formatLira(minor) {
  return new Intl.NumberFormat(language, { style: "currency", currency: "TRY" }).format(minor / 100);
}
function renderPartnerPrices() {
  const panel = document.createElement("details"), content = document.createElement("div");
  panel.id = "partner-prices";
  panel.append(translatedElement("summary", "partnerPrices"), content);
  byId("queue-search").before(panel);
  let version = 0;
  panel.addEventListener("toggle", async () => {
    const ticket = ++version;
    content.replaceChildren();
    if (!panel.open) return;
    content.textContent = "…";
    try {
      const { prices } = await getJson("/api/partner/prices");
      if (ticket !== version || !panel.isConnected) return;
      if (!prices.length) { content.replaceChildren(translatedElement("p", "noPrices")); return; }
      const table = document.createElement("table"), heading = table.createTHead().insertRow();
      for (const key of ["ageBand", "oneYear", "twoYears"]) {
        const cell = translatedElement("th", key); cell.scope = "col"; heading.append(cell);
      }
      const body = table.createTBody();
      for (const price of prices) {
        const row = body.insertRow();
        row.insertCell().textContent = price.minimum_age + "–" + price.maximum_age;
        for (const amount of [price.one_year_price_minor, price.two_year_price_minor]) {
          const cell = row.insertCell();
          cell.dataset.tryMinor = String(amount); cell.textContent = formatLira(amount);
        }
      }
      content.replaceChildren(table);
    } catch { if (ticket === version) content.replaceChildren(translatedElement("p", "failed")); }
  });
}
function renderPartnerPayment(detail, base, payment) {
  if (payment?.rejection_reason) {
    const reason = document.createElement("p");
    reason.append(translatedElement("strong", "rejectionReason"), " · ", payment.rejection_reason);
    detail.append(reason);
  }
  const bank = document.createElement("p");
  detail.append(translatedElement("strong", "testBank"), bank);
  getJson("/api/bank-settings").then(data => {
    bank.textContent = [data.bankName, data.beneficiary, data.iban].join("\n");
  }).catch(() => bank.replaceChildren(translatedElement("span", "bankUnavailable")));
  const form = document.createElement("form"), label = document.createElement("label");
  const file = document.createElement("input"), button = translatedElement("button", "sendReceipt");
  const result = document.createElement("p"); result.setAttribute("role", "status");
  file.type = "file"; file.name = "file"; file.required = true;
  file.accept = "application/pdf,image/jpeg,image/png";
  label.append(translatedElement("span", "receiptFile"), translatedElement("small", "receiptFormats"), file);
  form.append(label, button, result); detail.append(form);
  let operation = crypto.randomUUID();
  file.addEventListener("change", () => { operation = crypto.randomUUID(); result.textContent = ""; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    const selected = file.files[0];
    if (!selected?.size || selected.size > 10485760 || !file.accept.split(",").includes(selected.type)) {
      result.replaceChildren(translatedElement("span", "invalidFile")); return;
    }
    const body = new FormData(form);
    body.set("operationId", operation);
    button.disabled = true; file.disabled = true; result.textContent = "…";
    try {
      const response = await fetch(base + "/payment", { method: "POST", credentials: "same-origin", body });
      if (!response.ok) {
        const key = response.status === 409 ? "refreshRequest" : response.status === 429 ? "limited" :
          response.status === 400 ? "invalidFile" : "uploadFailed";
        result.replaceChildren(translatedElement("span", key)); return;
      }
      if (!form.isConnected) return;
      const session = sessionVersion;
      await loadQueue();
      if (session === sessionVersion) byId("queue-status").textContent = t("receiptSent");
    } catch { result.replaceChildren(translatedElement("span", "uploadFailed")); }
    finally { button.disabled = false; file.disabled = false; }
  });
}
async function loadQueue() {
  const version = ++queueVersion;
  byId("queue-prev").disabled = true; byId("queue-next").disabled = true;
  byId("queue-list").replaceChildren();
  byId("queue-detail").hidden = true;
  byId("queue-detail").replaceChildren();
  try {
    const params = new URLSearchParams(queueQuery);
    params.set("limit", String(queueSize)); params.set("offset", String(queueOffset));
    const data = await getJson(queuePath() + "?" + params);
    if (version !== queueVersion || !currentUser) return;
    if (queueOffset && queueOffset >= data.total) {
      queueOffset = Math.max(0, Math.ceil(data.total / queueSize) - 1) * queueSize;
      return loadQueue();
    }
    refreshQueueOptions(data);
    byId("queue-status").replaceChildren(translatedElement("span", data.total ? "requestCount" : "noRequests"),
      data.total ? " · " + data.total : "");
    byId("queue-prev").disabled = queueOffset === 0;
    byId("queue-next").disabled = queueOffset + queueSize >= data.total;
    for (const row of data.rows) {
      const button = document.createElement("button");
      button.type = "button";
      button.append([row.request_code, row.first_name, row.last_name].join(" · ") + " · ", translatedElement("span", row.status));
      if (row.created_at) {
        const date = document.createElement("time");
        date.dateTime = date.dataset.createdAt = row.created_at; date.textContent = queueDate(row.created_at);
        button.append(" · ", date);
      }
      if (currentUser.role !== "partner") {
        button.append(" · ", translatedElement("span", row.source === "partner" ? "queuePartner" : "queueDirect"));
        if (row.company_name) button.append(" · " + row.company_name);
        const agent = queueAgents.find(person => person.id === row.assigned_agent_id);
        button.append(" · ", agent?.name ?? translatedElement("span", row.assigned_agent_id ? "queueMe" : "queueUnassigned"));
      }
      button.addEventListener("click", () => showRequest(row.id));
      byId("queue-list").append(button);
    }
  } catch { if (version === queueVersion) byId("queue-status").textContent = t("failed"); }
}
async function showRequest(id) {
  const detail = byId("queue-detail");
  const version = ++queueVersion;
  detail.hidden = true;
  detail.replaceChildren();
  try {
    const data = await getJson(queuePath() + "/" + encodeURIComponent(id));
    if (version !== queueVersion || !currentUser) return;
    const row = data.request;
    const text = document.createElement("p");
    text.append(row.request_code + "\n" + row.first_name + " " + row.last_name + "\n", translatedElement("span", row.status), "\n", [
      row.whatsapp_country_code + " " + row.whatsapp_number,
      [row.street, row.building_number, row.apartment_number].filter(Boolean).join(" · ")].join("\n"));
    const price = document.createElement("strong");
    price.dataset.tryMinor = String(row.calculated_price_minor); price.textContent = formatLira(row.calculated_price_minor);
    text.append("\n", translatedElement("span", row.insurance_duration_years === 1 ? "oneYear" : "twoYears"), " · ", price);
    detail.replaceChildren(text);
    const base = queuePath() + "/" + encodeURIComponent(id);
    if (currentUser.role === "admin") renderAssignment(detail, base, row);
    if (currentUser.role === "admin" || (currentUser.role === "agent" && row.assigned_agent_id === currentUser.id)) {
      renderNotes(detail, base + "/notes");
      renderNotes(detail, "/api/admin/clients/" + encodeURIComponent(row.client_id) + "/notes", "clientNotes");
    }
    for (const doc of data.documents ?? []) {
      const link = document.createElement("a");
      link.href = base + "/documents/" + encodeURIComponent(doc.id);
      const label = { passport: "passport", kimlik_front: "kimlikFront", kimlik_back: "kimlikBack" }[doc.document_type];
      link.append(translatedElement("span", "download"), " · ", label ? translatedElement("span", label) : doc.document_type);
      detail.append(link, document.createElement("br"));
    }
    for (const policy of data.policies ?? []) {
      if (policy.available === false) { unavailablePolicy(detail, policy.policy_year); continue; }
      const link = document.createElement("a");
      link.href = base + "/policies/" + encodeURIComponent(policy.id);
      link.download = "policy-" + policy.policy_year + ".pdf";
      link.append(translatedElement("span", "download"), " · ", translatedElement("span", "policyYear"), " " + policy.policy_year);
      detail.append(link, document.createElement("br"));
    }
    if (currentUser.role === "partner" && ["waiting_payment", "payment_rejected"].includes(row.status)) {
      renderPartnerPayment(detail, base, data.payment);
    }
    if (data.payment?.status === "submitted" && data.payment.receipt_available === 0) {
      detail.append(translatedElement("p", "deferred"));
    }
    if (data.payment?.status === "submitted" && data.payment.receipt_available !== 0) {
      const link = document.createElement("a"); link.href = base + "/payment-receipt";
      link.append(translatedElement("span", "download"), " · ", translatedElement("span", "receiptFile"));
      detail.append(link, document.createElement("br"));
      if (currentUser.role !== "partner" && (currentUser.role === "admin" || row.assigned_agent_id === currentUser.id)) {
        const reason = document.createElement("input"); reason.placeholder = t("rejectionReason"); reason.maxLength = 4000;
        const operations = { confirm_payment: crypto.randomUUID(), reject_payment: crypto.randomUUID() };
        for (const action of ["confirm_payment", "reject_payment"]) {
          const button = document.createElement("button");
          button.textContent = t(action === "confirm_payment" ? "confirmPayment" : "rejectPayment");
          button.addEventListener("click", async () => {
            if (action === "reject_payment" && !reason.value.trim()) { reason.focus(); return; }
            button.disabled = true;
            try {
              await api(base + "/status", { operationId: operations[action], paymentId: data.payment.id,
                paymentSubmittedAt: data.payment.submitted_at, action, rejectionReason: reason.value.trim() });
              await loadQueue(); byId("queue-status").textContent = t("decisionSaved");
            } catch { byId("queue-status").textContent = t("failed"); button.disabled = false; }
          });
          detail.append(button);
        }
        detail.append(reason);
      }
    }
    const canManage = currentUser.role === "admin" || (currentUser.role === "agent" && row.assigned_agent_id === currentUser.id);
    if (canManage && row.status === "payment_confirmed") {
      const options = await getJson(base + "/insurance-options");
      if (version !== queueVersion || !currentUser) return;
      const select = document.createElement("select");
      select.setAttribute("aria-label", t("insurer"));
      for (const item of options.options) select.append(new Option(item.name, item.id));
      const start = document.createElement("button"); start.textContent = t("startPolicy"); start.disabled = !options.options.length;
      start.addEventListener("click", async () => {
        start.disabled = true;
        try { await api(base + "/status", { action: "start_policy", insuranceCompanyId: select.value }); await loadQueue(); }
        catch { byId("queue-status").textContent = t("failed"); start.disabled = false; }
      });
      detail.append(select, start);
    }
    if (canManage && ["policy_preparation", "policy_available"].includes(row.status)) {
      const form = document.createElement("form");
      const addField = (labelText, type, name, value, required) => {
        const label = document.createElement("label"), input = document.createElement("input");
        label.textContent = labelText; input.type = type; input.name = name; input.required = required;
        if (type === "file") input.accept = "application/pdf"; else input.value = value ?? "";
        label.append(input); form.append(label); return input;
      };
      addField(t("policyStart"), "date", "policyStartDate", row.policy_start_date, true);
      addField(t("policyEnd"), "date", "policyEndDate", row.policy_end_date, true);
      for (let year = 1; year <= row.insurance_duration_years; year++) addField(t("policyFile") + " " + year, "file", "year" + year, "", false);
      let operation = crypto.randomUUID();
      form.addEventListener("input", () => { operation = crypto.randomUUID(); });
      const button = document.createElement("button"); button.textContent = t("savePolicies"); form.append(button);
      form.addEventListener("submit", async event => {
        event.preventDefault(); button.disabled = true;
        try {
          const body = new FormData(form);
          for (const year of [1, 2]) if (!form.elements["year" + year]?.files?.length) body.delete("year" + year);
          body.set("operationId", operation);
          const response = await fetch(base + "/policy", { method: "POST", credentials: "same-origin", body });
          if (!response.ok) throw new Error("failed");
          await loadQueue(); byId("queue-status").textContent = t("decisionSaved");
        } catch { byId("queue-status").textContent = t("failed"); button.disabled = false; }
      });
      detail.append(form);
    }
    if (canManage && !["policy_available", "cancelled"].includes(row.status)) {
      const cancel = document.createElement("button"); cancel.textContent = t("cancelRequest");
      cancel.addEventListener("click", async () => {
        if (!window.confirm(t("confirmCancel"))) return;
        cancel.disabled = true;
        try { await api(base + "/status", { action: "cancel_request" }); await loadQueue(); }
        catch { byId("queue-status").textContent = t("failed"); cancel.disabled = false; }
      });
      detail.append(cancel);
    }
    if (currentUser.role !== "partner" && !row.assigned_agent_id &&
        ["waiting_payment", "payment_review", "payment_confirmed", "policy_preparation"].includes(row.status)) {
      const claim = document.createElement("button");
      claim.textContent = t("claim");
      claim.addEventListener("click", async () => {
        claim.disabled = true;
        try {
          const response = await fetch("/api/admin/requests/" + encodeURIComponent(id) + "/claim", { method: "POST", credentials: "same-origin" });
          if (!response.ok) throw new Error("failed");
          await loadQueue();
          byId("queue-status").textContent = t("assigned");
        } catch { byId("queue-status").textContent = t("failed"); claim.disabled = false; }
      });
      detail.append(claim);
    }
    detail.hidden = false;
  } catch { if (version === queueVersion) byId("queue-status").textContent = t("failed"); }
}
queueForm.addEventListener("submit", event => {
  event.preventDefault();
  const filters = new URLSearchParams();
  for (const [key, value] of new FormData(queueForm)) if (value.trim()) filters.set(key, value.trim());
  if (filters.get("dateFrom") && filters.get("dateTo") && filters.get("dateFrom") > filters.get("dateTo")) {
    byId("queue-status").replaceChildren(translatedElement("span", "queueDates")); return;
  }
  queueQuery = filters.toString();
  queueOffset = 0; loadQueue();
});
byId("queue-prev").addEventListener("click", () => { queueOffset = Math.max(0, queueOffset - queueSize); loadQueue(); });
byId("queue-next").addEventListener("click", () => { queueOffset += queueSize; loadQueue(); });

Object.assign(translations.fr,{notes:"Notes du dossier",clientNotes:"Notes du client",addNote:"Ajouter une note",edit:"Modifier",remove:"Supprimer"});
Object.assign(translations.en,{notes:"Request notes",clientNotes:"Client notes",addNote:"Add a note",edit:"Edit",remove:"Delete"});
Object.assign(translations.tr,{notes:"Başvuru notları",clientNotes:"Müşteri notları",addNote:"Not ekle",edit:"Düzenle",remove:"Sil"});
function renderNotes(detail, path, titleKey="notes") {
  const section=document.createElement("section"),title=document.createElement("h3"),items=document.createElement("div");
  title.textContent=t(titleKey);section.append(title,items);detail.append(section);
  async function write(url,method,body) {
    const r=await fetch(url,{method,credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
    if(!r.ok)throw Error();
  }
  async function reload(){
    try {
      const data=await getJson(path);items.replaceChildren();
      for(const note of data.notes){
        const row=document.createElement("p");row.textContent=note.content;items.append(row);
        if(currentUser?.role==="admin"||currentUser?.id===note.author_id)for(const action of ["edit","remove"]){
          const b=document.createElement("button");b.type="button";b.textContent=t(action);
          b.addEventListener("click",async()=>{
            const content=action==="edit"?window.prompt(t("edit"),note.content):null;
            if(action==="edit"&&!content?.trim()||action==="remove"&&!window.confirm(t("remove")+" ?"))return;
            try{await write(path+"/"+encodeURIComponent(note.id),action==="edit"?"PATCH":"DELETE",{version:note.version,...(content?{content}:{})});await reload();}
            catch{byId("queue-status").textContent=t("failed");}
          });row.append(b);
        }
      }
      const form=document.createElement("form"),input=document.createElement("input"),button=document.createElement("button");
      input.required=true;input.maxLength=2000;input.setAttribute("aria-label",t("addNote"));button.textContent=t("addNote");
      let operation=crypto.randomUUID();input.addEventListener("input",()=>{operation=crypto.randomUUID();});
      form.append(input,button);items.append(form);
      form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;
        try{await write(path,"POST",{id:operation,content:input.value});await reload();}
        catch{byId("queue-status").textContent=t("failed");button.disabled=false;}});
    }catch{items.textContent=t("failed");}
  }
  reload();
}
