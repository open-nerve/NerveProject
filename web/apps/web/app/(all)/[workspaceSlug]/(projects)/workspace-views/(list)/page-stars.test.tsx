// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The stars of the workspace's views list (M7/P7 spec 2.5, R10): each of the workspace's own views has one in its row,
// named by the view, for its admins and members once their favorites there are held; the four default views, which are
// no view nerve keeps, have none. The stores, the layout, SWR and HTTP are real (fake-list-page.tsx), at the app's
// routes; the app's header a frame that shows the header.
import { type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { WorkspaceRole } from "@nerve/api-client";
import { answered } from "@/lib/auth/fake-nerve";
import type { RootStore } from "@/store/root.store";
import { answerViews, DEFAULTS, listTab, rowOf } from "./fake-list-page";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: (props: { header: ReactNode }) => <header>{props.header}</header>,
}));

let tab: Awaited<ReturnType<typeof listTab>>;
afterEach(async () => tab.close());

/** The stars of the row of the view named name, each by its name. */
const starsOf = (name: string) =>
  [...(rowOf(name)?.querySelectorAll("button[aria-pressed]") ?? [])].map((star) => star.getAttribute("aria-label"));

it.each([
  ["its admin", 20],
  ["its member", 15],
] as const)(
  "gives %s (role %i) a star in each row of the workspace's own views, none in the default views' rows",
  async (_, role: WorkspaceRole) => {
    tab = await listTab(role);
    bound.app = tab.app;
    const { favorites } = tab.app;
    const read = () => favorites.fetchFavorites({ id: tab.workspace.id, slug: tab.workspace.slug });
    await answered(tab.nerve, read, ["GET", "/api/v0/workspaces/ws/favorites"], { data: [] }, "the favorites");
    await tab.open();
    await answerViews(tab);
    expect(Object.fromEntries(["First", "Second", ...DEFAULTS].map((name) => [name, starsOf(name)]))).toEqual({
      First: ["favorite_star.add First"],
      Second: ["favorite_star.add Second"],
      ...Object.fromEntries(DEFAULTS.map((name) => [name, []])),
    });
  }
);
