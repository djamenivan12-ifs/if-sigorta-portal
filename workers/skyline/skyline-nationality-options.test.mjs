import test from "node:test";
import assert from "node:assert/strict";
import { classifySkylineNationalityOptions, NATIONALITY_RE } from "./skyline-nationality-options.mjs";

test("nationality caption matching handles Turkish Uyruğu spelling", () => {
  assert.equal(NATIONALITY_RE.test("Uyruğu:"), true);
  assert.equal(NATIONALITY_RE.test("Uyruk:"), true);
});
test("one exact nationality dropdown is reported read-only and never authorizes action", () => {
  const result = classifySkylineNationalityOptions([{
    name: "uyruk",
    id: "uyruk",
    label: "Uyruk",
    options: [
      { label: "Seçiniz", value: "", disabled: false },
      { label: "Nijer", value: "Nijer", disabled: false },
      { label: "Nijerya", value: "Nijerya", disabled: false },
    ],
  }]);
  assert.equal(result.status, "observed_read_only");
  assert.equal(result.optionCount, 2);
  assert.deepEqual(result.options.map(option => option.value), ["Nijer", "Nijerya"]);
  assert.equal(result.providerMappingVerified, false);
  assert.equal(result.completeOptionListObserved, true);
  assert.equal(result.purchasePerformed, false);
  assert.equal(result.formSubmitted, false);
});

test("missing, multiple, malformed or empty nationality dropdowns fail closed", () => {
  assert.equal(classifySkylineNationalityOptions([]).reason, "nationality_select_not_found");
  assert.equal(classifySkylineNationalityOptions([{}, {}]).reason, "multiple_nationality_selects");
  assert.equal(classifySkylineNationalityOptions([{}]).reason, "invalid_select_shape");
  assert.equal(classifySkylineNationalityOptions([{ options: [] }]).reason, "nationality_options_empty");
  const raw = classifySkylineNationalityOptions([{ options: [{ label: "Nijer", value: " Nijer" }] }]);
  assert.equal(raw.status, "observed_read_only");
  assert.equal(raw.options[0].value, " Nijer", "the provider value must be preserved exactly for review");
});

test("custom nationality dropdown options are captured read-only without inventing hidden values", () => {
  const result = classifySkylineNationalityOptions([{
    name: "",
    id: "",
    label: "Uyruğu",
    tagName: "INPUT",
    role: "combobox",
    isCustom: true,
    options: [],
    visibleOptions: [
      { label: "Kamerun", value: "CMR", disabled: false },
      { label: "Nijerya", value: "", disabled: false },
    ],
  }]);
  assert.equal(result.status, "observed_read_only");
  assert.equal(result.optionSource, "visible_custom_dropdown");
  assert.equal(result.optionCount, 2);
  assert.deepEqual(result.options.map(option => option.value), ["CMR", ""]);
  assert.deepEqual(result.options.map(option => option.valueObserved), [true, false]);
  assert.equal(result.providerMappingVerified, false);
  assert.equal(result.completeOptionListObserved, false);
  assert.equal(result.visibleOptionCount, 2);
  assert.equal(result.purchasePerformed, false);
  assert.equal(result.formSubmitted, false);
});

test("a custom nationality control with a closed dropdown reports that options are not visible", () => {
  const result = classifySkylineNationalityOptions([{
    label: "Uyruğu",
    tagName: "INPUT",
    isCustom: true,
    options: [],
    visibleOptions: [],
  }]);
  assert.equal(result.status, "blocked");
  assert.equal(result.reason, "custom_dropdown_options_not_visible");
  assert.equal(result.providerMappingVerified, false);
  assert.equal(result.purchasePerformed, false);
  assert.equal(result.formSubmitted, false);
});
test("custom input nationality dropdown captures only adjacent visible button options", async () => {
  const { inspectSkylineNationalityOptions } = await import("./skyline-nationality-options.mjs");
  const makeElement = (tagName, text, rect, parent = null, attributes = {}) => {
    const classes = new Set((attributes.class || "").split(/\s+/).filter(Boolean));
    const element = {
      tagName: tagName.toUpperCase(),
      innerText: text,
      textContent: text,
      name: attributes.name || "",
      id: attributes.id || "",
      type: attributes.type || "",
      parentElement: parent,
      children: [],
      childNodes: [],
      classList: { contains: name => classes.has(name) },
      getAttribute: name => attributes[name] ?? null,
      getBoundingClientRect: () => rect,
      contains(other) {
        return this === other || this.children.some(child => child.contains(other));
      },
      matches(selector) {
        return selector.split(",").some(part => {
          const candidate = part.trim();
          if (candidate === "button") return this.tagName === "BUTTON";
          if (candidate === "[role='button']") return attributes.role === "button";
          if (candidate === "input") return this.tagName === "INPUT";
          if (candidate === "select") return this.tagName === "SELECT";
          if (candidate === "textarea") return this.tagName === "TEXTAREA";
          if (candidate === "[role='combobox']") return attributes.role === "combobox";
          if (candidate === "[aria-haspopup='listbox']") return attributes["aria-haspopup"] === "listbox";
          if (candidate === "[aria-haspopup='true']") return attributes["aria-haspopup"] === "true";
          if (candidate === "[aria-expanded]") return attributes["aria-expanded"] !== undefined;
          if (candidate === "[role='option']") return attributes.role === "option";
          if (candidate === "[role='listbox']") return attributes.role === "listbox";
          if (candidate === ".dropdown-menu.show") return classes.has("dropdown-menu") && classes.has("show");
          return candidate.startsWith(".") && classes.has(candidate.slice(1));
        });
      },
      closest(selector) {
        for (let node = this; node; node = node.parentElement) {
          if (node.matches(selector)) return node;
        }
        return null;
      },
      querySelectorAll(selector) {
        const descendants = [];
        const visit = node => {
          for (const child of node.children) {
            descendants.push(child);
            visit(child);
          }
        };
        visit(this);
        return descendants.filter(node => node.matches(selector));
      },
      querySelector(selector) {
        return this.querySelectorAll(selector)[0] ?? null;
      },
    };
    if (parent) parent.children.push(element);
    return element;
  };
  const rect = (top, height = 40, width = 200) => ({ left: 10, right: 10 + width, top, bottom: top + height, width, height });
  const pageRoot = makeElement("div", "", rect(0, 500));
  const fieldGroup = makeElement("div", "", rect(90, 50), pageRoot);
  makeElement("span", "Uyruğu", rect(90, 20), fieldGroup);
  const trigger = makeElement("input", "", rect(100, 40), fieldGroup, { type: "text", placeholder: "Seçiniz" });
  const popup = makeElement("div", "", rect(140, 160), pageRoot);
  const firstOption = makeElement("button", "Kamerun", rect(140, 40, 280), popup);
  const secondOption = makeElement("button", "Nijerya", rect(180, 40, 280), popup);
  const nearbyButton = makeElement("button", "Devam", rect(280), pageRoot);
  const buttons = [firstOption, secondOption, nearbyButton];
  const previous = {
    document: globalThis.document,
    hadDocument: Object.hasOwn(globalThis, "document"),
    getComputedStyle: globalThis.getComputedStyle,
    hadGetComputedStyle: Object.hasOwn(globalThis, "getComputedStyle"),
    Node: globalThis.Node,
    hadNode: Object.hasOwn(globalThis, "Node"),
  };
  globalThis.document = {
    querySelectorAll(selector) {
      if (selector === "label") return [];
      if (selector === "button,[role='button']") return buttons;
      return [];
    },
    getElementById() { return null; },
  };
  globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });
  globalThis.Node = { TEXT_NODE: 3 };
  try {
    const page = {
      locator(selector) {
        assert.match(selector, /input/);
        return { evaluateAll: async (callback, pattern) => callback([trigger], pattern) };
      },
    };
    const result = await inspectSkylineNationalityOptions(page);
    assert.equal(result.status, "observed_read_only");
    assert.equal(result.label, "Uyruğu");
    assert.equal(result.controlTag, "INPUT");
    assert.equal(result.placeholder, "Seçiniz");
    assert.equal(result.optionCount, 2);
    assert.deepEqual(result.options.map(option => option.label), ["Kamerun", "Nijerya"]);
    assert.equal(result.options.some(option => option.label === "Devam"), false);
    assert.equal(result.purchasePerformed, false);
    assert.equal(result.formSubmitted, false);
  } finally {
    if (previous.hadDocument) globalThis.document = previous.document;
    else delete globalThis.document;
    if (previous.hadGetComputedStyle) globalThis.getComputedStyle = previous.getComputedStyle;
    else delete globalThis.getComputedStyle;
    if (previous.hadNode) globalThis.Node = previous.Node;
    else delete globalThis.Node;
  }
});
