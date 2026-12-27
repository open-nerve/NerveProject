/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { ProjectNavigation } from "@nerve/api-client";
import type { TContextMenuItem } from "@nerve/ui";
import type { TNavigationItem } from "./tab-navigation-root";
import { DEFAULT_NAVIGATION } from "./tab-navigation-utils";
import { TabNavigationVisibleItem } from "./tab-navigation-visible-item";
import type { TTabChanges } from "./use-tab-preferences";

// What the menu of a tab of a project's header offers, in the page's language (M3 design 3.18): making the tab the one
// the project opens on, or no longer, and moving it to the "more" menu. The tab renders on the server with a stand-in
// for the context menu, which renders its items as the open menu does, and the language says each key
// (fake-i18n.ts).

const drawn = vi.hoisted(() => ({ menu: {} as Record<string, unknown> }));
vi.mock("@nerve/ui", () => ({
  ContextMenu: ({ items, ...menu }: { items: TContextMenuItem[] }) => {
    drawn.menu = menu;
    return items.map(({ key, title }) => <p key={key}>{title}</p>);
  },
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const cycles: TNavigationItem = {
  href: "/acme/projects/p-web/cycles",
  icon: () => null,
  access: [],
  shouldRender: true,
  i18n_key: "sidebar.cycles",
  key: "cycles",
};
const changes = { toggleDefault: () => undefined, hide: () => undefined, show: () => undefined } satisfies TTabChanges;

/** The menu of the cycles' tab, with the tab bar given. */
function menuOf(navigation: ProjectNavigation): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <TabNavigationVisibleItem item={cycles} isActive={false} navigation={navigation} changes={changes} />
    </MemoryRouter>
  );
}

describe("the menu of a tab of a project's header", () => {
  it("offers making the tab the one the project opens on, or no longer, and moving it to the more menu", () => {
    const menu = menuOf(DEFAULT_NAVIGATION);
    expect([menu.includes("tab_navigation.set_as_default"), menu.includes("tab_navigation.hide_in_more_menu")]).toEqual(
      [true, true]
    );
    expect(menuOf({ ...DEFAULT_NAVIGATION, default_tab: "cycles" })).toContain("tab_navigation.clear_default");
  });

  it("opens by a long press, a finger's only way to it, and marks no item until the keyboard comes to one", () => {
    menuOf(DEFAULT_NAVIGATION);
    expect(drawn.menu).toMatchObject({ longPress: true, pointerMarksNone: true });
  });
});
