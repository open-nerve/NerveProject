import assert from "node:assert/strict";
import test from "node:test";
import { reads, vocabulary } from "./i18n-keys.mjs";

// A small locale and contract, texts that read a key the locale does not define (hit) and texts that do not (miss):
// each way of reading has a sample that fails once the tool reads it otherwise.
const SAMPLES = {
  locale: { common: { save: "Save", toast: { done: "Done", failed: "Failed" } } },
  codes: ["common.not_found"],
  hit: [
    't("common.saved")',
    't("common.toast")',
    '<Translated i18nKey="common.toast" />',
    'i18n_title: "common.toast"',
    'const KEY = "common.toast.gone";',
    "t(`common.toasts.${kind}`)",
    't("common.toastDone")',
    'const KEY = "common.toast.to-do";',
    'i18n_name: "Save"',
    'translate("common.toast")',
  ],
  miss: [
    't("common.save")',
    'translate("common.save", { lng })',
    '<Translated i18nKey="common.toast.done" />',
    'i18n_title: "common.toast.failed"',
    'const GROUP = "common.toast";',
    "t(`common.toast.${kind}`)",
    '  "common.not_found": "errors.unknown",',
  ],
};

const missing = (text) => [...reads(text, vocabulary([SAMPLES.locale]), new Set(SAMPLES.codes)).missing];
for (const text of SAMPLES.hit) test(`says of ${text}`, () => assert.equal(missing(text).length, 1));
for (const text of SAMPLES.miss) test(`says nothing of ${text}`, () => assert.deepEqual(missing(text), []));
