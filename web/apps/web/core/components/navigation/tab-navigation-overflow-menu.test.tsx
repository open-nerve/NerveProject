// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectNavigation, ProjectTab } from "@nerve/api-client";
import { all, draw, press, strike } from "@/lib/fake-dom";
import { TabNavigationOverflowMenu } from "./tab-navigation-overflow-menu";
import type { TNavigationItem } from "./tab-navigation-root";
import { DEFAULT_NAVIGATION } from "./tab-navigation-utils";
import type { TTabChanges } from "./use-tab-preferences";

// What the "more" menu of a project's header offers for each tab it holds (M3 design 3.18, 7.1): no change until nerve
// has given the caller's tab bar (a change made to nerve's default would replace his whole), the tabs there being the
// ones the header has no room for; then, for a tab he moved there, showing it again, and for each, making it the tab
// the project opens on, or no longer. Each is an item of the menu's, which the arrow keys reach and Enter does (M3
// closeout, C11-2): the tab a link to its page, each action titled by its tab.

/** A tab of Web's header, as the header lists it. */
const tabOf = (key: ProjectTab): TNavigationItem => ({
  href: `/acme/projects/p-web/${key}`,
  icon: () => null,
  i18n_key: `sidebar.${key}`,
  key,
});
const changes = {
  toggleDefault: vi.fn((_tabKey: ProjectTab) => undefined),
  hide: vi.fn((_tabKey: ProjectTab) => undefined),
  show: vi.fn((_tabKey: ProjectTab) => undefined),
} satisfies TTabChanges;
beforeEach(() => {
  vi.useFakeTimers();
  for (const change of Object.values(changes)) change.mockClear();
});

const MORE = "tab_navigation.more_tabs";
/** Opens the menu holding cycles and modules, with the tab bar and the changes given. */
async function opened(navigation: ProjectNavigation, tabChanges: TTabChanges | undefined) {
  await draw(
    <MemoryRouter>
      <TabNavigationOverflowMenu
        overflowItems={[tabOf("cycles"), tabOf("modules")]}
        isActive={() => false}
        navigation={navigation}
        changes={tabChanges}
      />
    </MemoryRouter>
  );
  await press(MORE);
}
/** Each item of the open menu: where its link goes, or, for an action, what it is titled. */
const offered = () => all("menuitem").map((item) => item.getAttribute("href") ?? item.title);
const cycles = "/acme/projects/p-web/cycles";
const modules = "/acme/projects/p-web/modules";

describe("the more menu of a project's header", () => {
  it("offers each tab, a link to its page, and no change before nerve has given the caller's tab bar", async () => {
    await opened(DEFAULT_NAVIGATION, undefined);
    expect(offered()).toEqual([cycles, modules]);
    expect(all("menuitem").map((item) => item.textContent)).toEqual(["sidebar.cycles", "sidebar.modules"]);
  });

  it("then shows again a tab he moved there, and makes each the tab the project opens on, or no longer", async () => {
    const navigation: ProjectNavigation = { default_tab: "cycles", hide_in_more_menu: ["modules"] };
    await opened(navigation, changes);
    expect(offered()).toEqual([
      cycles,
      "tab_navigation.clear_tab_default",
      modules,
      "tab_navigation.show_tab",
      "tab_navigation.set_tab_as_default",
    ]);
    const done = () => Object.values(changes).map((change) => change.mock.calls);
    for (const n of [1, 3, 4]) {
      // oxlint-disable-next-line no-await-in-loop -- one after the other, each closing the menu
      await press(all("menuitem")[n]);
      // oxlint-disable-next-line no-await-in-loop -- as above
      await press(MORE);
    }
    expect(done()).toEqual([[["cycles"], ["modules"]], [], [["modules"]]]);
  });

  it("does an action by the arrow keys and Enter", async () => {
    await opened({ default_tab: "cycles", hide_in_more_menu: ["modules"] }, changes);
    const menu = document.querySelector('[role="menu"]');
    // opened by the pointer, on no item yet: the first is cycles' link, the next its action
    await strike(menu, "ArrowDown");
    await strike(menu, "ArrowDown");
    await strike(menu, "Enter");
    expect(changes.toggleDefault.mock.calls).toEqual([["cycles"]]);
  });
});
