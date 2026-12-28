// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToString } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import en from "../../../packages/i18n/src/locales/en/common.json";
import zh from "../../../packages/i18n/src/locales/zh-CN/common.json";
import { HydrateFallback } from "./root";

// What the page nerve serves shows before the app's first file has run (root.tsx's HydrateFallback, prerendered into
// index.html): the logo, and once one of those files cannot be had or run, which of the two it is, with a retry, in place
// of a logo that would beat for ever. The script beside it, the page's own, says so; the app ends it as it starts
// (entry.client.tsx). How each browser tells of a file it did not get is s5-route-file.spec.ts's.

type Locale = typeof en;
/** What it says in a language of a file it did not get, the words by which the app says it of the file of a page. */
const unloaded = ({ page_error }: Locale) => [page_error.unloaded_title, page_error.unloaded_description];
/** What it says of one it got that did not run, the app's own words of what fails. */
const failed = ({ page_error }: Locale) => [page_error.title, page_error.description];

const says = () => document.querySelector<HTMLElement>('[role="alert"]')!;
/** The words shown, each part's language and its text. */
const said = () =>
  [...says().querySelectorAll<HTMLElement>("[lang]")]
    .filter((part) => part.closest("[hidden]") === null)
    .map(({ lang, textContent }) => `${lang}: ${textContent}`);
/** Both languages' words, then the button's two. */
const inBoth = (words: (locale: Locale) => string[]) => [
  `en: ${words(en).join("")}`,
  `zh-CN: ${words(zh).join("")}`,
  `en: ${en.common.retry}`,
  `zh-CN: ${zh.common.retry}`,
];

/** The failure of a file by the browser's event of it, on its element. */
const notGot = (tag: string, src?: string) => {
  const element = document.createElement(tag);
  if (src) element.setAttribute("src", src);
  document.body.append(element);
  element.dispatchEvent(new Event("error"));
  element.remove();
};
const thrown = (filename: string) => window.dispatchEvent(new ErrorEvent("error", { filename }));
const rejected = (reason: unknown) => window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
const errorOf = (message: string, stack = `Error: ${message}`) => Object.assign(new Error(message), { stack });
const OWN = `${window.location.origin}/assets/entry.client-1.js`;
const ELSEWHERE = "chrome-extension://abc/page.js";

beforeEach(() => {
  window.__nerveStart?.abort();
  document.body.innerHTML = renderToString(<HydrateFallback />);
  // the page's text, run as the browser runs it: with nothing of this file's in reach
  new Function(document.querySelector("script")?.textContent ?? "")();
});

it("shows the logo alone while the app's first files are on their way, an image that fails among them", () => {
  expect(said()).toEqual([]);
  notGot("img", "/logo.png");
  notGot("link");
  expect(said()).toEqual([]);
});

it.each([
  ["a script of the page's own text", () => notGot("script")],
  ["a script by its address", () => notGot("script", "/assets/manifest-1.js")],
  ["an import of one, in Chromium", () => rejected(errorOf(`Failed to fetch dynamically imported module: ${OWN}`))],
  ["an import of one, in WebKit", () => rejected(errorOf("Importing a module script failed."))],
])("says that the page could not be loaded, in both languages, as nerve does not give %s", (_, fails) => {
  fails();
  expect(said()).toEqual(inBoth(unloaded));
});

it.each([
  ["throws", () => thrown(OWN)],
  ["throws as it is imported", () => rejected(errorOf("broken", `Error: broken\n    at ${OWN}:1:2`))],
  ["is none the browser can read", () => rejected(errorOf("Unexpected token '?'"))],
])("says that something went wrong, not that a file is missing, as a file of the app's %s", (_, fails) => {
  fails();
  expect(said()).toEqual(inBoth(failed));
});

it.each([
  ["a script", () => notGot("script", ELSEWHERE)],
  ["an import", () => rejected(errorOf(`Failed to fetch dynamically imported module: ${ELSEWHERE}`))],
  ["an error", () => thrown(ELSEWHERE)],
  ["an error the browser hides", () => thrown("")],
  ["a rejection", () => rejected(errorOf("broken", `Error: broken\n    at ${ELSEWHERE}:1:2`))],
  ["a rejection of no error", () => rejected("cancelled")],
])("says nothing of %s that is not the app's, as an extension's of the browser", (_, fails) => {
  fails();
  expect(said()).toEqual([]);
});

it("keeps to why it said first, and loads the page again on its button, which is named in both languages", () => {
  notGot("script");
  thrown(OWN);
  expect(said()).toEqual(inBoth(unloaded));
  const button = says().querySelector("button")!;
  expect(button.textContent).toBe(`${en.common.retry} / ${zh.common.retry}`);
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  button.click();
  expect(reload).toHaveBeenCalledOnce();
});

it("says nothing more once the app has started, and leaves the page as nerve gave it", () => {
  // React takes the page over as nerve gave it: what differs then it would say, and leave
  const given = document.body.cloneNode(true);
  thrown(OWN);
  expect(document.body.isEqualNode(given)).toBe(false);
  window.__nerveStart!.abort();
  expect(document.body.isEqualNode(given)).toBe(true);
  thrown(OWN);
  notGot("script");
  expect(said()).toEqual([]);
});
