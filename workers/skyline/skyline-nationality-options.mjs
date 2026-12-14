// Read-only extraction of Skyline's nationality dropdown. Never fills or submits a form.
export function classifySkylineNationalityOptions(candidates) {
  if (!Array.isArray(candidates) || candidates.length !== 1) {
    return {
      status: "blocked",
      reason: !Array.isArray(candidates) || candidates.length === 0
        ? "nationality_select_not_found"
        : "multiple_nationality_selects",
      selectCount: Array.isArray(candidates) ? candidates.length : 0,
      providerMappingVerified: false,
      purchasePerformed: false,
      formSubmitted: false,
    };
  }
  const select = candidates[0];
  if (!select || !Array.isArray(select.options)) {
    return { status: "blocked", reason: "invalid_select_shape", providerMappingVerified: false, purchasePerformed: false, formSubmitted: false };
  }
  const options = select.options.filter(option =>
    option && typeof option.label === "string" && option.label.trim() &&
    typeof option.value === "string" && option.value && option.value === option.value.trim()
  ).map(option => ({ label: option.label.trim(), value: option.value, disabled: option.disabled === true }));
  if (!options.length) {
    return { status: "blocked", reason: "nationality_options_empty", providerMappingVerified: false, purchasePerformed: false, formSubmitted: false };
  }
  return {
    status: "observed_read_only",
    selectName: typeof select.name === "string" ? select.name : "",
    selectId: typeof select.id === "string" ? select.id : "",
    label: typeof select.label === "string" ? select.label : "",
    optionCount: options.length,
    options,
    providerMappingVerified: false,
    purchasePerformed: false,
    formSubmitted: false,
  };
}

export async function inspectSkylineNationalityOptions(page) {
  const candidates = await page.locator("select").evaluateAll(selects =>
    selects.map((select, index) => {
      const labels = Array.from(document.querySelectorAll("label"))
        .filter(label => label.htmlFor === select.id || label.contains(select))
        .map(label => (label.innerText || label.textContent || "").trim())
        .filter(Boolean);
      const descriptor = [select.name, select.id, ...labels].join(" ").toLocaleLowerCase("tr");
      if (!/(nationalit|uyruk|vatandaş|vatandas)/u.test(descriptor)) return null;
      return {
        index,
        name: select.name || "",
        id: select.id || "",
        label: labels.join(" ").slice(0, 100),
        options: Array.from(select.options).map(option => ({
          label: (option.label || option.textContent || "").trim(),
          value: option.value,
          disabled: option.disabled,
        })).filter(option => option.label && option.value),
      };
    }).filter(Boolean)
  );
  return classifySkylineNationalityOptions(candidates);
}
