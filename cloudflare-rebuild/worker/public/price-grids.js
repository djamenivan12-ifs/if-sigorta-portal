const ageFields = ["minimum_age", "maximum_age"];
const priceFields = ["one_year_price_minor", "two_year_price_minor"];
const limit = 200;
const base = "/api/admin/pricing/";

export function gridPath(target) {
  if (target === "all") return base + "partner-grids";
  if (!/^partner:[a-zA-Z0-9_-]{1,128}$/.test(target)) throw Error("target");
  return base + "partner-grids?partnerId=" + encodeURIComponent(target.slice(8));
}

// Convert decimal strings to integer kuruş without rounding or accepting exponents.
export function parsePriceGrid(inputs) {
  if (!inputs.length || inputs.length > limit) return { error: "size" };
  const rows = [];
  for (const [index, input] of inputs.entries()) {
    const row = {};
    for (const field of ageFields) {
      const value = input[field].trim();
      if (!/^\d{1,3}$/.test(value) || Number(value) > 120) return { error: "ages", index, field };
      row[field] = Number(value);
    }
    if (row.minimum_age > row.maximum_age) return { error: "ages", index, field: "maximum_age" };
    for (const field of priceFields) {
      const value = input[field].trim();
      if (!/^\d{1,9}([.,]\d{1,2})?$/.test(value)) return { error: "price", index, field };
      const [lira, fraction = ""] = value.split(/[.,]/);
      row[field] = Number(lira) * 100 + Number(fraction.padEnd(2, "0"));
      if (row[field] < 1) return { error: "price", index, field };
    }
    row.is_active = input.is_active ? 1 : 0;
    for (const other of rows) {
      if (row.minimum_age === other.minimum_age && row.maximum_age === other.maximum_age)
        return { error: "duplicate", index, field: "minimum_age" };
      if (row.is_active && other.is_active && row.minimum_age <= other.maximum_age && other.minimum_age <= row.maximum_age)
        return { error: "overlap", index, field: "minimum_age" };
    }
    rows.push(row);
  }
  return { rows };
}

export async function readPublicGrid(get) {
  const rows = [];
  for (let offset = 0; offset <= 999999; offset += 200) {
    const page = await get(base + "public-prices?offset=" + offset);
    rows.push(...page.rows);
    if (rows.length > limit) throw Error("size");
    if (!page.hasMore) return rows;
    if (!page.rows.length) throw Error("incomplete");
  }
  throw Error("incomplete");
}

const words = {
  title: ["Grilles tarifaires des partenaires", "Partner price grids", "Ortak fiyat tarifeleri"],
  unsaved: ["Modifications non enregistrées", "Unsaved changes", "Kaydedilmemiş değişiklikler"],
  target: ["À qui appliquer la grille ?", "Apply the grid to", "Tarifenin uygulanacağı ortaklar"],
  choose: ["Choisir…", "Select…", "Seçin…"],
  all: ["Tous les partenaires, inactifs compris", "All partners, including inactive ones", "Etkin olmayanlar dahil tüm ortaklar"],
  inactive: ["Inactif", "Inactive", "Etkin değil"],
  reload: ["Recharger", "Reload", "Yenile"],
  loading: ["Chargement…", "Loading…", "Yükleniyor…"],
  empty: ["Aucun partenaire. Ajoutez un compte partenaire pour commencer.", "Add a partner account to get started.", "Başlamak için bir ortak hesabı ekleyin."],
  mixed: ["Les grilles diffèrent. Créez ou copiez une grille commune pour les remplacer.", "The grids differ. Create or copy a common grid to replace them.", "Tarifeler farklı. Hepsini değiştirmek için ortak bir tarife oluşturun veya kopyalayın."],
  source: ["Copier depuis", "Copy from", "Şuradan kopyala"],
  public: ["Tarifs publics", "Public prices", "Genel fiyatlar"],
  copy: ["Copier dans le brouillon", "Copy into draft", "Taslağa kopyala"],
  noSource: ["La grille source est vide.", "The source grid is empty.", "Kaynak tarife boş."],
  band: ["Tranche", "Band", "Aralık"],
  minimum_age: ["Âge minimum", "Minimum age", "En düşük yaş"],
  maximum_age: ["Âge maximum", "Maximum age", "En yüksek yaş"],
  one_year_price_minor: ["1 an en TRY", "1 year in TRY", "1 yıl (TRY)"],
  two_year_price_minor: ["2 ans en TRY", "2 years in TRY", "2 yıl (TRY)"],
  active: ["Active", "Active", "Etkin"],
  remove: ["Retirer", "Remove", "Kaldır"],
  removeAsk: ["Retirer cette tranche du brouillon ?", "Remove this band from the draft?", "Bu aralık taslaktan kaldırılsın mı?"],
  add: ["Ajouter une tranche", "Add price band", "Aralık ekle"],
  size: ["La grille doit contenir de 1 à 200 tranches.", "A grid must contain 1 to 200 bands.", "Tarife 1 ile 200 arasında aralık içermelidir."],
  ages: ["Indiquez deux âges entiers de 0 à 120, du plus petit au plus grand.", "Enter whole ages from 0 to 120, minimum first.", "Önce en düşük yaş olmak üzere 0 ile 120 arasında tam sayılar girin."],
  price: ["Indiquez un prix positif en TRY, avec au plus deux décimales.", "Enter a positive TRY price with up to two decimal places.", "En fazla iki ondalık basamaklı pozitif bir TRY tutarı girin."],
  duplicate: ["Deux tranches ont les mêmes bornes.", "Two bands have identical bounds.", "İki aralığın sınırları aynı."],
  overlap: ["Les tranches actives ne doivent pas se chevaucher.", "Active bands cannot overlap.", "Etkin aralıklar çakışamaz."],
  review: ["Vérifier les changements", "Review changes", "Değişiklikleri incele"],
  scope: ["{total} partenaire(s) dont {inactive} inactif(s) · {previous} tranche(s) au total", "Partners {total} · Inactive {inactive} · Existing bands {previous}", "Toplam {total} ortak · Etkin olmayan {inactive} · Mevcut aralık {previous}"],
  replace: ["Les {previous} tranches actuelles seront remplacées par {next} tranches au total. Chaque partenaire recevra la même grille de {bands} tranches dont {active} actives.",
    "The current {previous} bands will be replaced with {next} in total. Each partner will get the same {bands} bands, including {active} active ones.",
    "Mevcut {previous} aralık yerine toplam {next} aralık kaydedilecek. Her ortağa {active} tanesi etkin olmak üzere aynı {bands} aralık uygulanacak."],
  noActive: ["Aucun tarif ne sera disponible pour ces partenaires.", "These partners will have no available prices.", "Bu ortaklar için kullanılabilir fiyat kalmayacak."],
  accept: ["Je confirme le remplacement intégral des grilles sélectionnées.", "I confirm full replacement of the selected grids.", "Seçili tarifelerin tamamen değiştirilmesini onaylıyorum."],
  apply: ["Remplacer les tarifs", "Replace prices", "Fiyatları değiştir"],
  saving: ["Enregistrement…", "Saving…", "Kaydediliyor…"],
  saved: ["Enregistrement confirmé pour {total} partenaire(s).", "Prices saved for {total} partner(s).", "{total} ortağın fiyatları kaydedildi."],
  discard: ["Abandonner les modifications non enregistrées ?", "Discard unsaved changes?", "Kaydedilmemiş değişiklikler silinsin mi?"],
  fail: ["Chargement impossible. Réessayez.", "Could not load prices. Try again.", "Fiyatlar yüklenemedi. Tekrar deneyin."],
  failedSave: ["Enregistrement non confirmé. Le brouillon est conservé. Vérifiez la grille ou réessayez.", "Save unconfirmed. Your draft is intact. Check the grid or retry.", "Kayıt doğrulanamadı. Taslak korunuyor. Tarifeyi kontrol edin veya tekrar deneyin."],
  conflict: ["Les tarifs ou la liste des partenaires ont changé. Comparez les versions avant de poursuivre.", "Prices or partners changed. Compare versions before continuing.", "Fiyatlar veya ortaklar değişti. Devam etmeden önce sürümleri karşılaştırın."],
  compare: ["Comparer avec la dernière version", "Compare with latest", "Son sürümle karşılaştır"],
  latest: ["Dernière version enregistrée", "Latest saved version", "Son kaydedilen sürüm"],
  draft: ["Votre brouillon", "Your draft", "Taslağınız"],
  noRows: ["Aucune tranche", "No bands", "Aralık yok"],
  exit: ["L’enregistrement est en cours. Quitter sans attendre sa confirmation ?", "Saving is in progress. Leave before it is confirmed?", "Kayıt devam ediyor. Onay beklemeden çıkılsın mı?"],
};

if (typeof document !== "undefined") installEditor();

function installEditor() {
  const panel = document.getElementById("price-grids-panel");
  const languageSelect = document.getElementById("language");
  const text = (key, values = {}) => words[key][({ fr: 0, en: 1, tr: 2 })[languageSelect.value] ?? 0]
    .replace(/\{(\w+)\}/g, (_, name) => String(values[name]));

  // Only fixed markup is inserted here. All directory entries and figures use textContent.
  panel.innerHTML = `
    <details>
      <summary><span data-word="title"></span> <small id="pg-dirty" data-word="unsaved" hidden></small></summary>
      <fieldset id="pg-controls">
        <legend class="sr-only" data-word="title"></legend>
        <div class="pg-tools">
          <label><span data-word="target"></span><select id="pg-target"></select></label>
          <button type="button" id="pg-reload" data-word="reload"></button>
        </div>
        <p id="pg-counts"></p>
        <p id="pg-mixed" data-word="mixed" hidden></p>
        <div id="pg-editor" hidden>
          <div class="pg-tools">
            <label><span data-word="source"></span><select id="pg-source"></select></label>
            <button type="button" id="pg-copy" data-word="copy"></button>
          </div>
          <div id="pg-comparison" hidden>
            <h3 data-word="latest"></h3><div id="pg-latest"></div>
            <h3 data-word="draft"></h3>
          </div>
          <div id="pg-rows"></div>
          <div class="pg-actions">
            <button type="button" id="pg-add" data-word="add"></button>
            <button type="button" id="pg-preview" data-word="review"></button>
            <button type="button" id="pg-compare" data-word="compare" hidden></button>
          </div>
          <div id="pg-review" hidden>
            <strong id="pg-who"></strong>
            <p id="pg-summary"></p>
            <p id="pg-warning" data-word="noActive" hidden></p>
            <label class="pg-check"><input type="checkbox" id="pg-accept"><span data-word="accept"></span></label>
            <button type="button" id="pg-apply" data-word="apply" disabled></button>
          </div>
        </div>
      </fieldset>
      <p id="pg-status" role="status" aria-live="polite"></p>
    </details>`;

  const by = id => document.getElementById("pg-" + id);
  const details = panel.querySelector("details");
  const target = by("target"), source = by("source"), bands = by("rows");
  const fields = [...ageFields, ...priceFields, "is_active"];
  let directory = new Map(), selected = "", snapshot = null;
  let request = null, message = "", messageValues = {}, pending = null, approved = null;
  let dirty = false, conflicted = false, saving = false, initialized = false;
  const active = () => !panel.hidden && !request;
  const canEdit = () => active() && !!snapshot?.partnerCount;
  const discard = () => !dirty || window.confirm(text("discard"));

  function announce(key = "", values = {}) {
    message = key;
    messageValues = values;
    by("status").textContent = key ? text(key, values) : "";
  }
  function cancelReview() {
    approved = null;
    by("review").hidden = true;
    by("apply").disabled = true;
    by("accept").checked = false;
  }
  function setDirty(value) {
    dirty = value;
    by("dirty").hidden = !dirty;
    cancelReview();
    by("preview").disabled = !dirty || conflicted;
    by("compare").hidden = !conflicted;
    by("add").disabled = bands.childElementCount >= limit;
  }
  function edited() {
    setDirty(true);
    if (!conflicted) announce();
    for (const field of bands.querySelectorAll("[aria-invalid]")) field.removeAttribute("aria-invalid");
  }

  function options() {
    const oldSource = source.value;
    const choices = () => [...directory.values()].map(row => new Option(
      pricingDirectory.name(row) + (row.is_active ? "" : " · " + text("inactive")), "partner:" + row.id));
    target.replaceChildren(new Option(text("choose"), ""), new Option(text("all"), "all"), ...choices());
    target.value = selected;
    target.disabled = !directory.size;
    source.replaceChildren(new Option(text("choose"), ""), new Option(text("public"), "public"), ...choices());
    source.value = oldSource;
    by("copy").disabled = !source.value;
  }

  function updateScope() {
    by("counts").textContent = snapshot ? text("scope", {
      total: snapshot.partnerCount, inactive: snapshot.partnerCount - snapshot.activeCount, previous: snapshot.rangeCount,
    }) : "";
    by("mixed").hidden = snapshot?.rows !== null;
    by("editor").hidden = !snapshot?.partnerCount;
    if (!by("comparison").hidden) {
      const latest = by("latest");
      latest.replaceChildren();
      if (snapshot.rows === null) latest.textContent = text("mixed");
      else if (!snapshot.rows.length) latest.textContent = text("noRows");
      else {
        const format = new Intl.NumberFormat(languageSelect.value, { style: "currency", currency: "TRY" });
        for (const row of snapshot.rows) {
          const line = document.createElement("p");
          line.textContent = [row.minimum_age + "–" + row.maximum_age, ...priceFields.map(k => format.format(row[k] / 100)),
            text(row.is_active ? "active" : "inactive")].join(" · ");
          latest.append(line);
        }
      }
    }
  }

  function numberBands() {
    for (const [i, row] of [...bands.children].entries()) {
      const name = text("band") + " " + (i + 1);
      row.querySelector("legend").textContent = name;
      row.querySelector("button").setAttribute("aria-label", text("remove") + " · " + name);
    }
  }
  function translate() {
    for (const element of panel.querySelectorAll("[data-word]")) element.textContent = text(element.dataset.word);
    options();
    numberBands();
    updateScope();
    announce(message, messageValues);
    cancelReview();
  }
  function addBand(row) {
    const group = document.createElement("fieldset");
    group.className = "pg-band";
    const legend = document.createElement("legend");
    legend.className = "sr-only";
    group.append(legend);
    for (const key of fields) {
      const label = document.createElement("label"), caption = document.createElement("span");
      const input = document.createElement("input");
      input.name = key;
      caption.dataset.word = key === "is_active" ? "active" : key;
      caption.textContent = text(caption.dataset.word);
      if (key === "is_active") {
        label.className = "pg-check";
        input.type = "checkbox";
        input.checked = row ? row[key] === 1 : true;
        label.append(input, caption);
      } else {
        const money = priceFields.includes(key);
        input.type = "text";
        input.inputMode = money ? "decimal" : "numeric";
        input.required = true;
        input.autocomplete = "off";
        if (row) input.value = money ? (row[key] / 100).toFixed(2) : String(row[key]);
        label.append(caption, input);
      }
      group.append(label);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.dataset.word = "remove";
    remove.textContent = text("remove");
    remove.addEventListener("click", () => {
      if (!canEdit() || !window.confirm(text("removeAsk"))) return;
      const next = group.nextElementSibling || group.previousElementSibling;
      group.remove();
      numberBands();
      edited();
      (next?.querySelector("input") ?? by("add")).focus();
    });
    group.append(remove);
    bands.append(group);
  }

  function showRows(rows) {
    bands.replaceChildren();
    for (const row of rows ?? []) addBand(row);
    numberBands();
  }
  function readDraft() {
    return parsePriceGrid([...bands.children].map(group => Object.fromEntries(
      [...group.querySelectorAll("input")].map(field => [field.name, field.type === "checkbox" ? field.checked : field.value])
    )));
  }

  // Invalidate requests on session change. Disabling the fieldset also locks the draft during a PUT.
  async function run(action, write = false) {
    if (!active()) return;
    const controller = new AbortController();
    request = controller;
    saving = write;
    by("controls").disabled = true;
    announce(write ? "saving" : "loading");
    const { signal } = controller;
    const get = async (url, init) => {
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init, signal });
      if (response.status === 409) throw Error("conflict");
      if (!response.ok) throw Error("network");
      const result = await response.json();
      if (!result.success) throw Error("unavailable");
      return result;
    };
    try {
      await action(get, signal);
    } catch (error) {
      if (signal.aborted) return;
      if (write && error.message === "conflict") {
        conflicted = true;
        pending = null;
        setDirty(true);
        announce("conflict");
      } else announce(write ? "failedSave" : error.message === "size" ? "size" : "fail");
    } finally {
      if (!signal.aborted) {
        request = null;
        saving = false;
        by("controls").disabled = false;
      }
    }
  }

  function load(next, refreshDirectory = false, compare = false) {
    target.value = selected;
    if (!active() || (!compare && !discard())) return;
    run(async (get, signal) => {
      const partners = refreshDirectory ? await pricingDirectory.load("partner", signal) : directory;
      if (signal.aborted) return;
      if (next && (next === "all" ? !partners.size : !partners.has(next.slice(8)))) {
        if (compare) throw Error("target");
        next = "";
      }
      const result = next ? await get(gridPath(next)) : null;
      if (signal.aborted) return;
      if (compare && !result?.partnerCount) throw Error("target");
      initialized = true;
      directory = partners;
      selected = next;
      snapshot = result;
      source.value = "";
      pending = null;
      conflicted = false;
      by("comparison").hidden = !compare;
      if (!compare) showRows(snapshot?.rows);
      setDirty(compare);
      options();
      updateScope();
      announce(!partners.size || result?.partnerCount === 0 ? "empty" : "");
    });
  }

  function copy() {
    const from = source.value;
    if (!canEdit() || !from || !discard()) return;
    run(async (get, signal) => {
      const rows = from === "public" ? await readPublicGrid(get) : (await get(gridPath(from))).rows;
      if (signal.aborted) return;
      if (!rows?.length) return announce("noSource");
      if (rows.length > limit) return announce("size");
      showRows(rows);
      edited();
      announce(conflicted ? "conflict" : "");
    });
  }

  function review() {
    if (!canEdit() || !dirty || conflicted) return;
    cancelReview();
    const { rows, error, index, field } = readDraft();
    if (error) {
      announce(error);
      const bad = bands.children[index]?.querySelector('[name="' + field + '"]');
      if (bad) {
        bad.setAttribute("aria-invalid", "true");
        bad.setAttribute("aria-describedby", "pg-status");
        bad.focus();
      } else by("add").focus();
      return;
    }
    announce();
    const activeBands = rows.filter(row => row.is_active).length;
    approved = JSON.stringify(rows);
    by("review").hidden = false;
    by("who").textContent = target.selectedOptions[0].textContent + " · " + by("counts").textContent;
    by("summary").textContent = text("replace", {
      previous: snapshot.rangeCount, next: rows.length * snapshot.partnerCount,
      bands: rows.length, active: activeBands,
    });
    by("warning").hidden = activeBands > 0;
    by("accept").focus();
  }

  function apply() {
    if (!canEdit() || !approved || conflicted || !by("accept").checked) return;
    const { rows } = readDraft();
    if (JSON.stringify(rows) !== approved || selected !== target.value) {
      cancelReview();
      return;
    }
    const url = gridPath(selected), revision = snapshot.revision;
    const signature = JSON.stringify([url, revision, rows]);
    if (pending?.signature !== signature) pending = { signature, operationId: crypto.randomUUID() };
    const body = JSON.stringify({ operationId: pending.operationId, revision, rows });
    cancelReview();
    run(async (get, signal) => {
      const response = await get(url, { method: "PUT", headers: { "content-type": "application/json" }, body });
      if (signal.aborted) return;
      pending = null;
      snapshot = null;
      selected = "";
      target.value = source.value = "";
      by("comparison").hidden = true;
      by("latest").replaceChildren();
      showRows([]);
      setDirty(false);
      updateScope();
      announce("saved", { total: response.partnerCount });
      document.dispatchEvent(new CustomEvent("if-price-grids-saved"));
    }, true);
  }

  function session(user) {
    request?.abort();
    request = snapshot = pending = null;
    saving = initialized = conflicted = false;
    directory = new Map();
    selected = "";
    details.open = false;
    panel.hidden = user?.role !== "admin";
    by("controls").disabled = false;
    by("comparison").hidden = true;
    by("latest").replaceChildren();
    by("who").textContent = by("summary").textContent = "";
    source.value = "";
    showRows([]);
    setDirty(false);
    announce();
    translate();
  }

  details.addEventListener("toggle", () => {
    if (details.open && !initialized && active()) load("", true);
  });
  target.addEventListener("change", () => load(target.value));
  source.addEventListener("change", () => { by("copy").disabled = !source.value; cancelReview(); });
  by("reload").addEventListener("click", () => load(selected, true));
  by("compare").addEventListener("click", () => load(selected, true, true));
  by("copy").addEventListener("click", copy);
  by("add").addEventListener("click", () => {
    if (!canEdit() || bands.childElementCount >= limit) return;
    addBand();
    numberBands();
    edited();
    bands.lastElementChild.querySelector("input").focus();
  });
  bands.addEventListener("input", edited);
  bands.addEventListener("change", edited);
  by("preview").addEventListener("click", review);
  by("accept").addEventListener("change", () => { by("apply").disabled = !by("accept").checked; });
  by("apply").addEventListener("click", apply);
  languageSelect.addEventListener("change", translate);
  window.addEventListener("beforeunload", event => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = true;
  });
  document.getElementById("logout").addEventListener("click", event => {
    if (dirty && !window.confirm(text(saving ? "exit" : "discard"))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener("if-session", event => session(event.detail));
  session(typeof currentUser === "undefined" ? null : currentUser);
}
