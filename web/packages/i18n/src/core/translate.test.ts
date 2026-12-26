/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, it, vi } from "vitest";
import { initPromise } from "./instance";
import { setLanguage } from "./set-language";
import { onLanguageChange, translate } from "./translate";

vi.stubGlobal("window", {});
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
vi.stubGlobal("document", { documentElement: { lang: "" } });

beforeEach(async () => {
  await initPromise;
  await setLanguage("en");
}, 10_000);

it("answers in the page's language, or in the one asked for", async () => {
  expect(translate("common.cancel")).toBe("Cancel");
  await setLanguage("zh-CN");
  expect(translate("common.cancel")).toBe("取消");
  expect(translate("common.cancel", { lng: "en" })).toBe("Cancel");
});

it("answers a key that names no text with the key", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  expect([translate("common"), translate("common.no_such_text")]).toEqual(["common", "common.no_such_text"]);
});

it("tells of a change once the texts are in the new language, and no more once stopped", async () => {
  const seen: string[] = [];
  const stop = onLanguageChange(() => seen.push(translate("common.cancel")));
  await setLanguage("zh-CN");
  expect(seen).toEqual(["取消"]);
  stop();
  await setLanguage("en");
  expect(seen).toEqual(["取消"]);
});

it("tells one function that listens twice twice, and once after one of the two has stopped", async () => {
  const changed = vi.fn();
  const [stop, stopOther] = [onLanguageChange(changed), onLanguageChange(changed)];
  await setLanguage("zh-CN");
  expect(changed).toHaveBeenCalledTimes(2);
  stop();
  await setLanguage("en");
  expect(changed).toHaveBeenCalledTimes(3);
  stopOther();
  await setLanguage("zh-CN");
  expect(changed).toHaveBeenCalledTimes(3);
  // nor is it given the language, which i18next tells
  expect(changed.mock.calls).toEqual([[], [], []]);
});
