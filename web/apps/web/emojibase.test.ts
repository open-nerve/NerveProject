/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeAll, describe, expect, it, vi } from "vitest";
import { initPromise, translate } from "@nerve/i18n";
import { EMOJI_GROUPS, EMOJIBASE_URL, SKIN_TONES } from "@nerve/propel/emoji-icon-picker";
import { emojibaseFiles, emojibaseUrl } from "./emojibase";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// Where the emoji picker reads its data, and what the build writes there (M3 design 7.7, 9.5): nerve serves
// emojibase-data's files itself, at the version the web app pins, and the picker reads them there, not from a CDN.

describe("the emoji picker's data", () => {
  beforeAll(() => initPromise);

  it("is read from nerve where the build writes it, at the version pinned", () => {
    expect([EMOJIBASE_URL, emojibaseUrl]).toEqual(["/assets/emojibase/15.3.2", "/assets/emojibase/15.3.2"]);
  });

  it("is emojibase-data's emoji and their groups' names, which frimousse reads", () => {
    const files = emojibaseFiles().map(({ fileName, source }) => ({ fileName, read: JSON.parse(source) }));
    expect(files.map(({ fileName }) => fileName)).toEqual([
      "assets/emojibase/15.3.2/en/data.json",
      "assets/emojibase/15.3.2/en/messages.json",
      "assets/emojibase/15.3.2/zh/data.json",
      "assets/emojibase/15.3.2/zh/messages.json",
    ]);
    const [data, messages, chinese, chineseMessages] = files.map(({ read }) => read);
    expect(data).toEqual(expect.arrayContaining([expect.objectContaining({ emoji: "🚀", label: "rocket" })]));
    expect(messages).toEqual(expect.objectContaining({ groups: expect.any(Array), skinTones: expect.any(Array) }));
    // The picker names the groups itself, by their names in English.
    expect(chineseMessages).toEqual(messages);
    // The same emoji, each with a Chinese name, and found by its English words too.
    expect(chinese).toHaveLength(data.length);
    const rocket = chinese.find(({ emoji }: { emoji: string }) => emoji === "🚀");
    expect(rocket).toEqual(expect.objectContaining({ label: "火箭", tags: ["太空", "rocket", "space"] }));
  });

  it("has only groups that the picker has a name for in the page's language", () => {
    const messages = emojibaseFiles().find(({ fileName }) => fileName.endsWith("en/messages.json"));
    const { groups } = JSON.parse(messages?.source ?? "") as { groups: { key: string; message: string }[] };
    // frimousse leaves out the group of what other emoji are made of, and capitalizes the names
    const shown = groups.filter(({ key }) => key !== "component").map(({ message }) => message);
    expect(Object.keys(EMOJI_GROUPS).map((name) => name.toLowerCase())).toEqual(shown);
  });

  it("has the skin tones that the picker names, by the same names in English", () => {
    const messages = emojibaseFiles().find(({ fileName }) => fileName.endsWith("en/messages.json"));
    const { skinTones } = JSON.parse(messages?.source ?? "") as { skinTones: { key: string; message: string }[] };
    const named = Object.fromEntries(
      Object.entries(SKIN_TONES).map(([tone, key]) => [tone, translate(key, { lng: "en" }).toLowerCase()])
    );
    expect(named).toEqual(Object.fromEntries(skinTones.map(({ key, message }) => [key, message])));
  });
});
