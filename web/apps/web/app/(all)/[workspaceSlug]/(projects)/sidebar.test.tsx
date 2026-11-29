// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerRead,
  buttonNamed,
  mount,
  newTab,
  press,
  reads,
  settle,
  shown,
  shownNames,
  toggle,
  unmount,
} from "@/components/workspace/sidebar/favorites/fake-favorites-sidebar";
import { problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { AppSidebar } from "./sidebar";
import { favoriteFolder, favoriteOfTarget } from "@/store/favorites/fake-favorites";

// The app sidebar's favorites (M7/P7 spec 2.2, 2.3, R2, R28; re-98 m3): its admins and members read them once as it
// mounts, its guests never; the section shows once a list is held with a favorite in it, never while nothing is read,
// while the read is out, nor for a list held empty. A read that fails with nothing held shows the section, whose line
// says so with a retry, and none while the retry is out; once a list is held, its rows stay though a later read fails.
// A folder is offered only while a list is held. The sidebar's other parts, and the stores of the favorites' targets,
// are fake-favorites-sidebar.tsx's; the favorites store, SWR and HTTP are real.

vi.mock("@/hooks/store/use-favorites", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-workspace", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/user", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-project", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-cycles", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-modules", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-views", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-app-theme", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/hooks/use-platform-os", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock("@/lib/auth/use-session", () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar"));
vi.mock(
  "@/components/sidebar/sidebar-wrapper",
  () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar")
);
vi.mock(
  "@/components/workspace/sidebar/sidebar-menu-items",
  () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar")
);
vi.mock(
  "@/components/workspace/sidebar/projects-list",
  () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar")
);
vi.mock(
  "@/components/workspace/sidebar/quick-actions",
  () => import("@/components/workspace/sidebar/favorites/fake-favorites-sidebar")
);
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const [ADMIN, MEMBER, GUEST] = [20, 15, 5] as const;
const later = favoriteFolder("Later", { id: "f-later", sequence: 75535 });
const web = favoriteOfTarget("project", "p-web", "p-web", { name: "Web", sequence: 65535 });
const create = "aria_labels.projects_sidebar.create_favorites_folder";

describe.each([
  ["an admin", ADMIN],
  ["a member", MEMBER],
] as const)("%s", (_who, role) => {
  it("reads the workspace's favorites once as the sidebar mounts; no section while it is out, nor for none", async () => {
    newTab(role);
    await mount(AppSidebar);
    expect(reads()).toHaveLength(1);
    expect(toggle()).toBeUndefined();
    await answerRead(0, []);
    expect(toggle()).toBeUndefined();
    expect(reads()).toHaveLength(1);
  });

  it("shows the section once a list with a favorite in it is held", async () => {
    newTab(role);
    await mount(AppSidebar);
    await answerRead(0, [later, web]);
    expect(toggle()).toBeDefined();
    await press(toggle());
    expect(shownNames()).toEqual(["Later", "Web"]);
  });
});

it("reads nothing for the workspace's guest, and shows no section", async () => {
  newTab(GUEST);
  await mount(AppSidebar);
  await settle();
  expect(reads()).toEqual([]);
  expect(toggle()).toBeUndefined();
});

it("says a read that failed with nothing held under the section's toggle, with a retry that reads again; no folder is offered until a list is held", async () => {
  newTab(MEMBER);
  await mount(AppSidebar);
  await answerRead(0, problem(500, "internal"));
  expect(toggle()).toBeDefined();
  expect(buttonNamed(create)).toBeUndefined();
  await press(toggle());
  expect(shown().textContent).toContain("favorite_list.load_failed");
  await press(buttonNamed("common.retry"));
  await answerRead(1, [later, web]);
  expect(shown().textContent).not.toContain("favorite_list.load_failed");
  expect(shownNames()).toEqual(["Later", "Web"]);
  expect(buttonNamed(create)).toBeDefined();
});

it("shows no section while a retry is out with nothing held, as while its first read is; refused again, says why again", async () => {
  newTab(MEMBER);
  await mount(AppSidebar);
  await answerRead(0, problem(500, "internal"));
  await press(toggle());
  await press(buttonNamed("common.retry"));
  await until(() => reads().length === 2, "the retry");
  await settle();
  expect([toggle(), shown().textContent?.includes("favorite_list.load_failed")]).toEqual([undefined, false]);
  await answerRead(1, problem(500, "internal"));
  expect(shown().textContent).toContain("favorite_list.load_failed");
  expect(buttonNamed("common.retry")).toBeDefined();
});

it("keeps the rows of the list it holds when a later read fails", async () => {
  newTab(MEMBER);
  await mount(AppSidebar);
  await answerRead(0, [later, web]);
  await press(toggle());
  await unmount();
  // past SWR's two seconds of deduplication: the sidebar mounted again reads again
  await settle();
  await vi.advanceTimersByTimeAsync(3000);
  await mount(AppSidebar);
  await answerRead(1, problem(500, "internal"));
  expect(shownNames()).toEqual(["Later", "Web"]);
  expect(shown().textContent).not.toContain("favorite_list.load_failed");
});
