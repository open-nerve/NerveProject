// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { saidIn } from "@/lib/fake-languages";
import { AvatarGroupOverflow } from "./avatar-group-overflow";

// the texts are the app's own
vi.unmock("@nerve/i18n");

it.each([
  { language: "en", says: "3 more members" },
  { language: "zh-CN", says: "还有 3 位成员" },
] as const)("names its count of the members it leaves out in $language", async ({ language, says }) => {
  const people = ["a", "b", "c", "d", "e"].map((id) => <i key={id}>{id}</i>);
  const named = await saidIn(language, <AvatarGroupOverflow size="xs">{people}</AvatarGroupOverflow>, (host) =>
    [...host.querySelectorAll("[aria-label], [alt]")].map(
      (node) => node.getAttribute("aria-label") ?? node.getAttribute("alt")
    )
  );
  expect(named).toContain(says);
});
