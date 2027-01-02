/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepsSiteData, onSiteStorageChange, siteStorage, updateTabItem } from "./site-storage";

/** A browser's localStorage; full, it takes no new value but gives and removes those it has. */
class Browser {
  readonly values = new Map<string, string>();
  full = false;
  getItem = (key: string) => this.values.get(key) ?? null;
  setItem = (key: string, value: string) => {
    if (this.full) throw new DOMException("exceeded the quota", "QuotaExceededError");
    this.values.set(key, value);
  };
  removeItem = (key: string) => void this.values.delete(key);
}

let browser: Browser;
let page: EventTarget;
beforeEach(() => {
  browser = new Browser();
  page = new EventTarget();
  vi.stubGlobal("window", Object.assign(page, { localStorage: browser }));
});
afterEach(() => {
  siteStorage.removeItem("key");
  vi.unstubAllGlobals();
});

/** The property itself throws, as Chromium's does where the person blocked the site's data. */
const close = () =>
  Object.defineProperty(page, "localStorage", {
    get() {
      throw new DOMException("Access is denied for this document.", "SecurityError");
    },
  });

it("keeps in the browser what the browser takes", () => {
  siteStorage.setItem("key", "value");
  expect(browser.values.get("key")).toBe("value");
  expect(siteStorage.getItem("key")).toBe("value");
  siteStorage.removeItem("key");
  expect(browser.values.size).toBe(0);
  expect(siteStorage.getItem("key")).toBeNull();
  expect(keepsSiteData()).toBe(true);
  expect(browser.values.size).toBe(0);
});

it("keeps in the page's memory what a browser closed to the site does not take", () => {
  close();
  expect(keepsSiteData()).toBe(false);
  expect(siteStorage.getItem("key")).toBeNull();
  siteStorage.setItem("key", "value");
  expect(siteStorage.getItem("key")).toBe("value");
  siteStorage.removeItem("key");
  expect(siteStorage.getItem("key")).toBeNull();
});

it("leaves no older value in a full browser, and returns to the browser once it takes values again", () => {
  siteStorage.setItem("key", "old");
  browser.full = true;
  siteStorage.setItem("key", "new");
  expect(siteStorage.getItem("key")).toBe("new");
  expect(browser.values.has("key")).toBe(false);
  browser.full = false;
  siteStorage.setItem("key", "newest");
  expect(browser.values.get("key")).toBe("newest");
  expect(siteStorage.getItem("key")).toBe("newest");
});

it("tells what another tab changes in the browser's keeping of the site, until it is asked no more", () => {
  const heard: (string | null)[] = [];
  const stop = onSiteStorageChange((key) => heard.push(key));
  const change = (key: string | null, storageArea: unknown) =>
    page.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea }));
  change("key", browser);
  change(null, browser);
  change("key", new Browser());
  stop();
  change("key", browser);
  expect(heard).toEqual(["key", null]);
});

it("hears nothing, and throws nothing, where the browser is closed to the site", () => {
  const heard: (string | null)[] = [];
  close();
  const stop = onSiteStorageChange((key) => heard.push(key));
  page.dispatchEvent(Object.assign(new Event("storage"), { key: "key", storageArea: null }));
  stop();
  expect(heard).toEqual([]);
});

it("updates only the current tab and removes the previous value before a fresh write can fail", () => {
  const first = new Browser();
  const second = new Browser();
  Object.assign(page, { sessionStorage: first });
  expect(updateTabItem("key", () => "one")).toBe(true);
  Object.assign(page, { sessionStorage: second });
  const save = vi.fn(() => "two");
  expect(updateTabItem("key", save)).toBe(true);
  expect(save).toHaveBeenCalledWith(null);
  expect(second.getItem("key")).toBe("two");
  Object.assign(page, { sessionStorage: first });
  expect(first.getItem("key")).toBe("one");
  first.full = true;
  expect(updateTabItem("key", () => "replacement", true)).toBe(false);
  expect(first.getItem("key")).toBeNull();
  expect(siteStorage.getItem("key")).toBeNull();
  Object.assign(page, { sessionStorage: second });
  expect(updateTabItem("key", () => null)).toBe(true);
  expect(second.getItem("key")).toBeNull();
});

it.each(["property", "getItem", "setItem", "removeItem", "parse"])(
  "stops on a failed tab operation (%s)",
  (failure) => {
    const broken = () => {
      throw new Error(failure + " unavailable");
    };
    const tab = new Browser();
    if (failure === "property") Object.defineProperty(page, "sessionStorage", { get: broken });
    else {
      Object.assign(page, { sessionStorage: tab });
      if (failure !== "parse") Object.assign(tab, { [failure]: broken });
    }
    const change = vi.fn(failure === "parse" ? broken : () => "secret");
    expect(updateTabItem("key", change, true)).toBe(false);
    expect(change).toHaveBeenCalledTimes(["setItem", "parse"].includes(failure) ? 1 : 0);
    expect(siteStorage.getItem("key")).toBeNull();
    expect(tab.values.size).toBe(0);
  }
);
