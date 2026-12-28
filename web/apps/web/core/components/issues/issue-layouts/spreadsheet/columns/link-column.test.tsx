// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { issueOf } from "@/store/issue/fake-issues";
import { SpreadsheetLinkColumn } from "./link-column";

// the texts are the app's own
vi.unmock("@nerve/i18n");

beforeAll(() => initPromise);

it.each([
  ["en", ["0 links", "1 link", "2 links"]],
  ["zh-CN", ["0 个链接", "1 个链接", "2 个链接"]],
] as const)("counts the links in %s", async (language, said) => {
  await setLanguage(language);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () =>
    root.render(
      [0, 1, 2].map((count) => <SpreadsheetLinkColumn key={count} issue={{ ...issueOf("a"), link_count: count }} />)
    )
  );
  expect([...host.children].map((cell) => cell.textContent)).toEqual(said);
  await act(async () => root.unmount());
});
