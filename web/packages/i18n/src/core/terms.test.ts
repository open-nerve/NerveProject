/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, it } from "vitest";

// A feature has one name in Chinese: where the English text names it, the Chinese one says that word, and the words
// it used to go by are in no text. (收集, 接收 and 收集箱 were all Intake, so the error that said to turn it on named
// a switch that the settings called something else.) A snooze went by 暂停 too, which is still the word for a paused
// module.
const TERMS: { english: RegExp; chinese: string; never?: RegExp }[] = [
  { english: /\bintake\b/i, chinese: "收集箱", never: /收集(?!箱)/ },
  { english: /\bcycles?\b/i, chinese: "周期", never: /迭代/ },
  { english: /snooz/i, chinese: "暂缓" },
];

type Texts = { [key: string]: string | Texts };

const files = import.meta.glob<Texts>("../locales/*/*.json", { eager: true, import: "default" });

/** The texts of a locale by namespace and key. */
function textsOf(locale: string): Map<string, string> {
  const texts = new Map<string, string>();
  const add = (value: string | Texts, key: string) => {
    if (typeof value === "string") texts.set(key, value);
    else for (const [part, held] of Object.entries(value)) add(held, `${key}.${part}`);
  };
  for (const [path, held] of Object.entries(files)) {
    if (path.startsWith(`../locales/${locale}/`)) add(held, path.split("/").at(-1)!.replace(".json", ""));
  }
  return texts;
}

const english = textsOf("en");
const chinese = textsOf("zh-CN");

it.each(TERMS)("says $chinese wherever the English text says $english", (term) => {
  const named = [...english].filter(([, text]) => term.english.test(text)).map(([key]) => key);
  expect(named).not.toEqual([]);
  const wrong = [...chinese].filter(
    ([key, text]) => term.never?.test(text) || (named.includes(key) && !text.includes(term.chinese))
  );
  expect(Object.fromEntries(wrong)).toEqual({});
});
