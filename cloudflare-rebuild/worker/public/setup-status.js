(() => {
  const by = id => document.getElementById(id);
  const panel = by("setup-panel");
  const words = {
    title: ["Préparation du service", "Service setup", "Hizmet hazırlığı"],
    refresh: ["Actualiser", "Refresh", "Yenile"],
    loading: ["Vérification en cours…", "Checking settings…", "Ayarlar kontrol ediliyor…"],
    error: ["Vérification indisponible. Réessayez.", "Could not check settings. Try again.", "Ayarlar kontrol edilemedi. Tekrar deneyin."],
    date: ["Date à Istanbul", "Istanbul date", "İstanbul tarihi"],
    bank: ["Coordonnées bancaires", "Bank details", "Banka bilgileri"],
    contact: ["Coordonnées WhatsApp", "WhatsApp contact", "WhatsApp iletişim bilgileri"],
    saved: ["Renseignées", "On file", "Kayıtlı"],
    missing: ["À compléter", "Incomplete", "Eksik"],
    accounts: ["Comptes actifs avec accès", "Active accounts with sign-in", "Giriş yapabilen aktif hesaplar"],
    admins: ["Administrateurs", "Administrators", "Yöneticiler"],
    agents: ["Agents", "Agents", "Temsilciler"],
    partners: ["Partenaires actifs", "Active partners", "Aktif ortaklar"],
    noLogin: ["Sans accès", "Without sign-in", "Giriş yapamayanlar"],
    noPrices: ["Sans tarif actif", "Without active prices", "Aktif fiyatı olmayanlar"],
    partnerPrices: ["Tarifs partenaires", "Partner prices", "Ortak fiyatları"],
    publicPrices: ["Tarifs clients", "Customer prices", "Müşteri fiyatları"],
    bands: ["Tranches actives", "Active price bands", "Aktif fiyat aralıkları"],
    ages: ["Âges couverts", "Ages covered", "Kapsanan yaşlar"],
    none: ["Aucun", "None", "Yok"],
    insurers: ["Assureurs actifs", "Active insurers", "Aktif sigorta şirketleri"],
    year1: ["Coûts assureurs pour 1 an", "One-year insurer costs", "1 yıllık sigorta maliyetleri"],
    year2: ["Coûts assureurs pour 2 ans", "Two-year insurer costs", "2 yıllık sigorta maliyetleri"],
    gaps: ["Âges tarifés sans coût assureur", "Priced ages missing insurer costs", "Sigorta maliyeti eksik olan fiyatlandırılmış yaşlar"],
    delivery: ["Envois externes", "External notifications", "Harici bildirimler"],
    enabled: ["Activés pour les destinataires autorisés. Livraison non vérifiée.", "Enabled for approved recipients. Delivery unverified.", "İzin verilen alıcılar için açık. Teslimat doğrulanmadı."],
    disabled: ["Désactivés en préproduction", "Disabled in preview", "Ön izleme ortamında kapalı"],
    open: ["Ouvrir", "Open", "Aç"],
  };
  const label = key => words[key][({ fr: 0, en: 1, tr: 2 })[by("language").value] ?? 0];
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  function openPanel(section, value) {
    const destination = by(section + "-panel");
    if (destination.hidden) return;
    if (value) {
      const select = by(section === "pricing" ? "pricing-resource" : "operations-kind");
      if (select.value !== value) {
        select.value = value;
        select.dispatchEvent(new Event("change"));
      }
      select.focus({ preventScroll: true });
    } else {
      destination.tabIndex = -1;
      destination.focus({ preventScroll: true });
    }
    destination.scrollIntoView({ block: "start" });
  }
  const showAges = bands => bands.map(([lo, hi]) => lo === hi ? String(lo) : lo + "–" + hi).join(", ") || label("none");
  const metric = (key, value) => label(key) + " " + value;
  let ticket = 0, data = null, pending = false;
  function render() {
    if (panel.hidden) return;
    const heading = node("div", null, "setup-heading");
    const title = node("h2", label("title"));
    title.id = "setup-heading";
    const refresh = node("button", label("refresh"), "secondary");
    refresh.type = "button";
    refresh.disabled = pending;
    refresh.addEventListener("click", refreshStatus);
    heading.append(title, refresh);
    const status = node("p", pending ? label("loading") : data ? metric("date", data.asOf) : label("error"));
    status.setAttribute("role", "status");
    panel.replaceChildren(heading, status);
    if (!data) return;
    const list = node("ul", null, "setup-list");
    function item(key, state, details, section, target) {
      const li = node("li", null, "setup-item setup-" + state);
      const body = node("div");
      body.append(node("strong", label(key)), node("p", details));
      const action = node("button", label("open"), "secondary");
      action.type = "button";
      action.setAttribute("aria-label", label("open") + " · " + label(key));
      action.addEventListener("click", () => openPanel(section, target));
      li.append(body, action);
      list.append(li);
    }
    const { accounts, partners, settings, publicPrices, insurers, deliveryEnabled } = data;
    for (const [key, present] of [["bank", settings.bank], ["contact", settings.whatsapp]]) {
      item(key, present ? "ok" : "missing", label(present ? "saved" : "missing"), "operations", key);
    }
    item("accounts", !accounts.admins ? "missing" : accounts.agents ? "ok" : "info",
      [metric("admins", accounts.admins), metric("agents", accounts.agents)].join(" · "), "operations", "staff");
    item("partners", !partners.active ? "info" : partners.withoutAccount ? "missing" : "ok",
      [partners.active, metric("noLogin", partners.withoutAccount)].join(" · "), "operations", "staff");
    item("partnerPrices", !partners.active ? "info" : partners.withoutPrices ? "missing" : "ok",
      metric("noPrices", partners.withoutPrices) + " / " + partners.active, "pricing", "partner-prices");
    item("publicPrices", publicPrices.count ? "ok" : "missing",
      [metric("bands", publicPrices.count), metric("ages", showAges(publicPrices.covered))].join(" · "), "pricing", "public-prices");
    item("insurers", insurers.active ? "ok" : "missing", String(insurers.active), "pricing", "insurance-companies");
    for (const year of ["year1", "year2"]) {
      const { covered, missing } = insurers[year];
      const details = [metric("ages", showAges(covered))];
      if (missing.length) details.push(metric("gaps", showAges(missing)));
      item(year, !covered.length || missing.length ? "missing" : "ok", details.join(" · "), "pricing", "insurance-cost-rates");
    }
    item("delivery", "info", label(deliveryEnabled ? "enabled" : "disabled"), "notifications");
    panel.append(list);
  }
  async function refreshStatus() {
    const id = ++ticket;
    data = null;
    pending = true;
    render();
    try {
      const response = await fetch("/api/admin/setup-status", { credentials: "same-origin", cache: "no-store" });
      const result = response.ok && await response.json();
      if (id === ticket && result.success) data = result;
    } catch {
      // Keep the retry button available, without displaying any cached checks.
    } finally {
      if (id === ticket) {
        pending = false;
        render();
      }
    }
  }
  function session(user) {
    ++ticket;
    data = null;
    panel.replaceChildren();
    panel.hidden = user?.role !== "admin";
    if (!panel.hidden) refreshStatus();
  }
  document.addEventListener("if-session", event => session(event.detail));
  by("language").addEventListener("change", render);
  if (typeof currentUser !== "undefined") session(currentUser);
})();
