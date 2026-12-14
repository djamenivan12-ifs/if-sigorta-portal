// Read-only extraction of Skyline's nationality control. Never fills or submits a form.
export const NATIONALITY_RE = /(nationalit|uyruk|uyruğu|vatandaş|vatandas)/iu;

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
    completeOptionListObserved: nativeOptions.length > 0,
  };

  if (!options.length) {
    return {
      status: "blocked",
      reason: control.isCustom === true ? "custom_dropdown_options_not_visible" : "nationality_options_empty",
      selectName: typeof control.name === "string" ? control.name : "",
      selectId: typeof control.id === "string" ? control.id : "",
      label: typeof control.label === "string" ? control.label : "",
      visibleOptionCount: visibleOptions.length,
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
    visibleOptionCount: nativeOptions.length ? 0 : visibleOptions.length,
    options,
    ...controlDetails,
    providerMappingVerified: false,
    purchasePerformed: false,
    formSubmitted: false,
  };
}

export async function inspectSkylineNationalityOptions(page) {
  const candidates = await page.locator("input,select,textarea,[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='true'],button,[role='button']").evaluateAll((elements, nationalityPattern) => {
    const controlSelector = "input,select,textarea,[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='true'],button[aria-haspopup],button[aria-expanded],[role='button'][aria-haspopup],[role='button'][aria-expanded]";
    const nationalityRe = new RegExp(nationalityPattern, "iu");
    const isVisible = element => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" &&
        Number(style.opacity || 1) !== 0 && rect.width > 0 && rect.height > 0;
    };
    const textOf = element => (element?.innerText || element?.textContent || "").trim();
    const optionContainerSelector = "[role='listbox'],.select2-results,.ng-dropdown-panel,.ant-select-dropdown,.MuiAutocomplete-listbox,.dropdown-menu.show";
    const isOptionNode = element =>
      element.matches("[role='option'],.select2-results__option,.ng-option,.ant-select-item-option,.MuiAutocomplete-option,[role='listbox'] li,.dropdown-menu.show li,.dropdown-menu.show [data-value]") ||
      Boolean(element.closest(optionContainerSelector));
    const labels = Array.from(document.querySelectorAll("label"));
    const hits = labels.filter(label => nationalityRe.test(textOf(label)));
    const found = [];

    for (const labelElement of hits) {
      let control = labelElement.control || (labelElement.htmlFor ? document.getElementById(labelElement.htmlFor) : null);
      if (control && (!elements.includes(control) || !isVisible(control) || isOptionNode(control))) control = null;
      if (!control) {
        let root = labelElement;
        for (let depth = 0; depth < 5 && root && !control; depth += 1, root = root.parentElement) {
          const local = Array.from(root.querySelectorAll(controlSelector)).filter(isVisible).filter(item => !isOptionNode(item));
          if (local.length === 1) control = local[0];
          else if (local.length > 1) {
            const prioritized = local.filter(item =>
              item.matches("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='true'],[aria-expanded]") ||
              nationalityRe.test([item.name, item.id, item.getAttribute("aria-label"), item.getAttribute("placeholder")].join(" "))
            );
            if (prioritized.length === 1) control = prioritized[0];
          }
        }
      }
      if (control && elements.includes(control) && isVisible(control) && !isOptionNode(control) && !found.some(item => item.control === control)) {
        found.push({ control, label: textOf(labelElement) });
      }
    }

    if (!found.length) {
      // Some Skyline forms render field captions as sibling text rather than
      // semantic <label> elements. Match only within a small field group so
      // unrelated form captions cannot make a control look like nationality.
      for (const control of elements) {
        if (!isVisible(control) || isOptionNode(control)) continue;
        let root = control;
        let matchedLabel = "";
        for (let depth = 0; depth < 5 && root?.parentElement && !matchedLabel; depth += 1) {
          const parent = root.parentElement;
          const localControls = Array.from(parent.querySelectorAll(controlSelector)).filter(isVisible).filter(item => !isOptionNode(item));
          if (localControls.length > 2) break;
          for (const child of parent.children) {
            if (child === root || child.contains(control) || child.matches(controlSelector) || child.querySelector(controlSelector)) continue;
            const text = textOf(child);
            if (nationalityRe.test(text)) {
              matchedLabel = text;
              break;
            }
          }
          if (!matchedLabel) {
            for (const node of parent.childNodes) {
              if (node.nodeType === Node.TEXT_NODE && nationalityRe.test(node.textContent || "")) {
                matchedLabel = (node.textContent || "").trim();
                break;
              }
            }
          }
          root = parent;
        }
        if (matchedLabel) found.push({ control, label: matchedLabel });
      }
    }

    if (!found.length) {
      for (const control of elements) {
        const labelledBy = (control.getAttribute("aria-labelledby") || "").split(/\s+/)
          .map(id => document.getElementById(id))
          .filter(Boolean)
          .map(textOf)
          .join(" ");
        const descriptor = [
          control.name, control.id, control.getAttribute("aria-label"),
          control.getAttribute("placeholder"), labelledBy,
        ].join(" ");
        if (isVisible(control) && !isOptionNode(control) && nationalityRe.test(descriptor)) found.push({ control, label: "" });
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
    const baseVisibleOptionNodes = Array.from(document.querySelectorAll(optionSelector)).filter(isVisible);
    const optionNodesByControl = new Map();
    // Some custom controls render their options as plain buttons. Only accept
    // buttons in a contiguous group directly beneath the matched control.
    const possibleOptionNodes = Array.from(new Set([
      ...baseVisibleOptionNodes,
      ...document.querySelectorAll("button,[role='button']"),
    ]));
    for (const { control } of found) {
      if (control.tagName === "SELECT") continue;
      const bounds = control.getBoundingClientRect();
      const sameColumn = possibleOptionNodes.filter(option => {
        if (!isVisible(option) || !textOf(option)) return false;
        const optionBounds = option.getBoundingClientRect();
        const horizontalOverlap = Math.max(0, Math.min(bounds.right, optionBounds.right) - Math.max(bounds.left, optionBounds.left));
        return optionBounds.width >= bounds.width * 0.5 &&
          horizontalOverlap >= Math.min(bounds.width, optionBounds.width) * 0.6 &&
          optionBounds.top >= bounds.bottom - 4 && optionBounds.top <= bounds.bottom + 500;
      });
      const semanticOptions = sameColumn.filter(option => option.matches(optionSelector));
      if (semanticOptions.length) {
        optionNodesByControl.set(control, semanticOptions);
        continue;
      }
      const buttons = sameColumn.filter(option => option.matches("button,[role='button']"))
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const anchor = buttons.findIndex(option => {
        const rect = option.getBoundingClientRect();
        return rect.top <= bounds.bottom + 48 && rect.bottom >= bounds.bottom - 4;
      });
      const contiguousButtons = [];
      for (let index = anchor; anchor >= 0 && index < buttons.length; index += 1) {
        const previous = contiguousButtons.at(-1);
        if (previous) {
          const previousBounds = previous.getBoundingClientRect();
          const nextBounds = buttons[index].getBoundingClientRect();
          if (nextBounds.top - previousBounds.bottom > Math.max(12, previousBounds.height * 0.5)) break;
        }
        contiguousButtons.push(buttons[index]);
      }
      optionNodesByControl.set(control, contiguousButtons);
    }
    const activeDropdownCandidates = found.filter(({ control }) => optionNodesByControl.get(control)?.length > 0);
    const selectedCandidates = activeDropdownCandidates.length === 1 ? activeDropdownCandidates : found;

    const readVisibleOptions = nodes => Array.from(new Set(nodes)).map(option => {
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
    }).filter(option => option.label);
    return selectedCandidates.map(({ control, label }, index) => ({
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
      visibleOptions: readVisibleOptions(optionNodesByControl.get(control) ?? []),
    }));
  }, NATIONALITY_RE.source);
  return classifySkylineNationalityOptions(candidates);
}
