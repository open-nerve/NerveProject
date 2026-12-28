// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectNavigation, ProjectTab } from "@nerve/api-client";
import { draw, get, names, press, settle } from "@/lib/fake-dom";
import type { TNavigationItem } from "./tab-navigation-root";
import { DEFAULT_NAVIGATION } from "./tab-navigation-utils";
import { TabNavigationVisibleItem } from "./tab-navigation-visible-item";

// What the menu of a tab of a project's header offers, in the page's language (M3 design 3.18): making the tab the one
// the project opens on, or no longer, and moving it to the "more" menu.

const cycles: TNavigationItem = {
  href: "/acme/projects/p-web/cycles",
  icon: () => null,
  i18n_key: "sidebar.cycles",
  key: "cycles",
};
const changes = {
  toggleDefault: vi.fn((_tab: ProjectTab) => undefined),
  hide: vi.fn((_tab: ProjectTab) => undefined),
  show: vi.fn((_tab: ProjectTab) => undefined),
};
beforeEach(() => {
  vi.useFakeTimers();
  for (const change of Object.values(changes)) change.mockClear();
});

const tab = () => get("link", "sidebar.cycles");
const show = (navigation: ProjectNavigation) =>
  draw(
    <MemoryRouter>
      <TabNavigationVisibleItem item={cycles} isActive={false} navigation={navigation} changes={changes} />
    </MemoryRouter>
  );
async function openMenu() {
  await act(async () => tab().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  await settle();
}

describe("the menu of a tab of a project's header", () => {
  it("offers making the tab the one the project opens on, or no longer, and moving it to the more menu", async () => {
    await show(DEFAULT_NAVIGATION);
    await openMenu();
    expect(names("menuitem")).toEqual(["tab_navigation.set_as_default", "tab_navigation.hide_in_more_menu"]);
    await press(get("menuitem", "tab_navigation.set_as_default"));
    await openMenu();
    await press(get("menuitem", "tab_navigation.hide_in_more_menu"));
    expect(Object.values(changes).map((change) => change.mock.calls)).toEqual([[["cycles"]], [["cycles"]], []]);
    await show({ ...DEFAULT_NAVIGATION, default_tab: "cycles" });
    await openMenu();
    expect(names("menuitem")).toContain("tab_navigation.clear_default");
  });

  it("opens by a long press, a finger's only way to it", async () => {
    await show(DEFAULT_NAVIGATION);
    const touch = Object.assign(new Event("touchstart", { bubbles: true, cancelable: true }), {
      touches: [{ clientX: 10, clientY: 10, target: tab() }],
    });
    await act(async () => tab().dispatchEvent(touch));
    expect(names("menuitem")).toEqual([]);
    await settle(1_000);
    expect(names("menuitem")).toHaveLength(2);
  });
});
