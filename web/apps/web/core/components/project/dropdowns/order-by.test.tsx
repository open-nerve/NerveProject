// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { expect, it, vi } from "vitest";
import { saidIn } from "@/lib/fake-languages";
import { ProjectOrderByDropdown } from "./order-by";

it.each([
  { language: "en", says: ["Ascending", "Descending"] },
  { language: "zh-CN", says: ["升序", "降序"] },
] as const)("offers the two directions in $language", async ({ language, says }) => {
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  const offered = await saidIn(
    language,
    <ProjectOrderByDropdown value="created_at" onChange={() => {}} />,
    async (host) => {
      await act(async () => host.querySelector("button")!.click());
      return [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent);
    }
  );
  expect(offered.slice(-2)).toEqual(says);
});
