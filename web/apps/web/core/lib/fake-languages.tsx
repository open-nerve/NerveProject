/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// For the tests of what a component says in each of the page's languages: the real texts, one language at a time.
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { initPromise, setLanguage } from "@nerve/i18n";

/** Draws node in the language, gives what read reads of it, and takes it away again. */
export async function saidIn<T>(
  language: "en" | "zh-CN",
  node: ReactNode,
  read: (host: HTMLElement) => T | Promise<T>
): Promise<T> {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await initPromise;
  await setLanguage(language);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(node));
    return await read(host);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    await setLanguage("en");
  }
}
