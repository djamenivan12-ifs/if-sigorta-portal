// Read-only extraction of Skyline's nationality control. Never fills or submits a form.
const NATIONALITY_RE = /(nationalit|uyruk|vatandaş|vatandas)/iu;

function cleanOptions(items, { allowEmptyValue = false } = {}) {
  if (!Array.isArray(items)) return [];
  return items.filter(option =>
    option && typeof option.label === "string" && option.label.trim() &&
    typeof option.value === "string" && (allowEmptyValue || option.value.length > 0)
  ).map(option => ({
    label: option.label.trim(),
    value: option.value,
    valueObserved: option.value.length > 0,
    disabled: option.disabled === true,
  }));
}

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

  const control = candidates[0];
  if (!control || !Array.isArray(control.options)) {
    return { status: "blocked", reason: "invalid_select_shape", providerMappingVerified: false, purchasePerformed: false, formSubmitted: false };
  }

  const nativeOptions = cleanOptions(control.options);
  const visibleOptions = cleanOptions(control.visibleOptions, { allowEmptyValue: true });
  const options = nativeOptions.length ? nativeOptions : visibleOptions;
  const controlDetails = {
    controlTag: typeof control.tagName === "string" ? control.tagName : "",
    controlRole: typeof control.role === "string" ? control.role : "",
    controlType: typeof control.type === "string" ? control.type : "",
    placeholder: typeof control.placeholder === "string" ? control.placeholder : "",
    ariaLabel: typeof control.ariaLabel === "string" ? control.ariaLabel : "",
    optionSource: nativeOptions.length ? "native_select" : "visible_custom_dropdown",
  };

  if (!options.length) {
    return {
      status: "blocked",
      reason: control.isCustom === true ? "custom_dropdown_options_not_visible" : "nationality_options_empty",
      selectName: typeof control.name === "string" ? control.name : "",
      selectId: typeof control.id === "string" ? control.id : "",
      label: typeof control.label === "string" ? control.label : "",
      ...controlDetails,
      providerMappingVerified: false,
      purchasePerformed: false,
      formSubmitted: false,
    };
  }

  return {
    status: "observed_read_only",
    selectName: typeof control.name === "string" ? control.name : "",
    selectId: typeof control.id === "string" ? control.id : "",
    label: typeof control.label === "string" ? control.label : "",
    optionCount: options.length,
    options,
    ...controlDetails,
    providerMappingVerified: false,
    purchasePerformed: false,
    formSubmitted: false,
  };
}

export async function inspectSkylineNationalityOptions(page) {
  const candidates = await page.locator("input,select,textarea,[role='combobox'],[aria-haspopup='listbox']").evaluateAll(elements => {
    const controlSelector = "input,select,textarea,[role='combobox'],[aria-haspopup='listbox']";
    const nationalityRe = /(nationalit|uyruk|vatandaş|vatandas)/iu;
    const isVisible = element => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" &&
        Number(style.opacity || 1) !== 0 && rect.width > 0 && rect.height > 0;
    };
    const textOf = element => (element?.innerText || element?.textContent || "").trim();
    const labels = Array.from(document.querySelectorAll("label"));
    const hits = labels.filter(label => nationalityRe.test(textOf(label)));
    const found = [];

    for (const labelElement of hits) {
      let control = labelElement.control || (labelElement.htmlFor ? document.getElementById(labelElement.htmlFor) : null);
      if (!control || !elements.includes(control)) {
        let root = labelElement;
        for (let depth = 0; depth < 5 && root && !control; depth += 1, root = root.parentElement) {
          const local = Array.from(root.querySelectorAll(controlSelector)).filter(isVisible);
          if (local.length === 1) control = local[0];
          else if (local.length > 1) {
            const prioritized = local.filter(item =>
              item.matches("[role='combobox'],[aria-haspopup='listbox']") ||
              nationalityRe.test([item.name, item.id, item.getAttribute("aria-label")].join(" "))
            );
            if (prioritized.length === 1) control = prioritized[0];
          }
        }
      }
      if (control && elements.includes(control) && !found.some(item => item.control === control)) {
        found.push({ control, label: textOf(labelElement) });
      }
    }

    if (!found.length) {
      for (const control of elements) {
        const descriptor = [
          control.name, control.id, control.getAttribute("aria-label"),
          control.getAttribute("placeholder"), control.getAttribute("aria-labelledby"),
        ].join(" ");
        if (nationalityRe.test(descriptor)) found.push({ control, label: "" });
      }
    }

    const optionSelector = [
      "[role='option']",
      ".select2-results__option",
      ".ng-option",
      ".ant-select-item-option",
      ".MuiAutocomplete-option",
      "[role='listbox'] li",
      ".dropdown-menu.show li",
      ".dropdown-menu.show [data-value]",
    ].join(",");
    const visibleOptionNodes = Array.from(document.querySelectorAll(optionSelector)).filter(isVisible);
    const visibleOptions = Array.from(new Set(visibleOptionNodes)).map(option => {
      const rawValue = option.getAttribute("value") ||
        option.getAttribute("data-value") ||
        option.getAttribute("data-id") ||
        option.getAttribute("aria-label") || "";
      return {
        label: textOf(option),
        value: rawValue,
        disabled: option.getAttribute("aria-disabled") === "true" ||
          option.classList.contains("disabled"),
      };
    }).filter(option => option.label && option.value);

    return found.map(({ control, label }, index) => ({
      index,
      name: control.name || "",
      id: control.id || "",
      label: label.slice(0, 100),
      tagName: control.tagName || "",
      role: control.getAttribute("role") || "",
      type: control.getAttribute("type") || "",
      placeholder: control.getAttribute("placeholder") || "",
      ariaLabel: control.getAttribute("aria-label") || "",
      isCustom: control.tagName !== "SELECT",
      options: control.tagName === "SELECT"
        ? Array.from(control.options).map(option => ({
            label: (option.label || option.textContent || "").trim(),
            value: option.value,
            disabled: option.disabled,
          })).filter(option => option.label && option.value)
        : [],
      visibleOptions,
    }));
  });
  return classifySkylineNationalityOptions(candidates);
}
