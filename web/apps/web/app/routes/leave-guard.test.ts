/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import type { RouteConfigEntry } from "@react-router/dev/routes";
import routes from "../routes";

/** The pages that are not inside the layout. */
const outside = (layout: string, entries: RouteConfigEntry[]): string[] =>
  entries.flatMap((entry) => {
    if (entry.file === layout) return [];
    return entry.children?.length ? outside(layout, entry.children) : [entry.file];
  });

// The layout holds the guard that a sign-out waits for and the browser asks before the tab is closed (leave-guard.tsx):
// what a user has changed is still on its way wherever they go next, a page of no workspace too.
it("has every page inside the layout that guards what is not saved yet, but those for one who is not signed in", () => {
  expect(outside("./(all)/layout.tsx", routes)).toEqual([
    "./(home)/page.tsx",
    "./(all)/sign-up/page.tsx",
    "./not-found.tsx",
  ]);
});
