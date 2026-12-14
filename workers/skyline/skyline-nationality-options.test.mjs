import test from "node:test";
import assert from "node:assert/strict";
import { classifySkylineNationalityOptions } from "./skyline-nationality-options.mjs";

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
