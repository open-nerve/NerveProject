// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToString } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import en from "../../../packages/i18n/src/locales/en/common.json";
import zh from "../../../packages/i18n/src/locales/zh-CN/common.json";
import { HydrateFallback } from "./root";

// What the page nerve serves shows before the app's first file has run (root.tsx's HydrateFallback, prerendered into
// index.html): the logo, and once one of those files cannot be had, that it could not be loaded, with a retry, in place
// of a logo that would beat for ever. The script beside it, the page's own, says so; the app ends it as it starts
// (entry.client.tsx). How each browser tells of a file it did not get is s5-route-file.spec.ts's.

/** What it says in a language: the words by which the app says it of the file of a page. */
const words = ({ page_error, common }: typeof en) => [
  page_error.unloaded_title,
  page_error.unloaded_description,
  common.retry,
];
const said = () => document.querySelector<HTMLElement>('[role="alert"]')!;
/** The failure of a file by the browser's event of it, on the element or, an import's, on the window. */
const failed = (tag: string) => {
  const element = document.body.appendChild(document.createElement(tag));
  element.dispatchEvent(new Event("error"));
  element.remove();
};
const rejected = () => window.dispatchEvent(new Event("unhandledrejection"));

beforeEach(() => {
  window.__nerveStart?.abort();
  document.body.innerHTML = renderToString(<HydrateFallback />);
  // the page's text, run as the browser runs it: with nothing of this file's in reach
  new Function(document.querySelector("script")?.textContent ?? "")();
});

it("shows the logo alone while the app's first files are on their way, an image that fails among them", () => {
  expect(said().hidden).toBe(true);
  failed("img");
  failed("link");
  expect(said().hidden).toBe(true);
});

it.each([
  ["a script of the page", () => failed("script")],
  ["an import of it", rejected],
  ["the code of one, which the browser cannot run", () => window.dispatchEvent(new Event("error"))],
])(
  "says that the page could not be loaded once %s fails, in both languages, and loads it again on Retry",
  (_, fails) => {
    fails();
    expect(said().hidden).toBe(false);
    for (const word of [...words(en), ...words(zh)]) expect(said().textContent).toContain(word);
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    said().querySelector("button")!.click();
    expect(reload).toHaveBeenCalledOnce();
  }
);

it("says nothing more once the app has started, and takes back what it said", () => {
  rejected();
  window.__nerveStart!.abort();
  expect(said().hidden).toBe(true);
  rejected();
  failed("script");
  expect(said().hidden).toBe(true);
});
