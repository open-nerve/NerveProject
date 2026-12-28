// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { initPromise, setLanguage, translate } from "@nerve/i18n";
import { issueOf } from "@/store/issue/fake-issues";
import { copyOf } from "./command-host";

// the texts are the app's own
vi.unmock("@nerve/i18n");

it.each([
  { language: "en", name: "First (copy)" },
  { language: "zh-CN", name: "First（副本）" },
] as const)("names a work item's copy in the page's language: $name", async ({ language, name }) => {
  await initPromise;
  await setLanguage(language);
  expect(copyOf({ ...issueOf("one"), name: "First" }, translate).name).toBe(name);
});
