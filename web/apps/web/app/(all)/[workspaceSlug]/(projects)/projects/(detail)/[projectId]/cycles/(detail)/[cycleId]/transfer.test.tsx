// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createElement, type ComponentProps, type ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { CycleActionsHost } from "@/components/cycles/actions-host";
import {
  C1,
  cyclePreferencesOf,
  layouts,
  planningPageTab,
  type Layout,
} from "@/components/issues/issue-layouts/roots/fake-planning-page";
import { json } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { cycleRequests, progressOf, rowOf } from "@/store/planning/fake-cycles";
import { cycleOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import Page from "./page";

// An ended cycle's page once its unfinished work items are transferred from its banner: they are no longer the
// cycle's, so its list, beneath the banner, does not show them, in any layout. Real page, stores and dialog; nerve is
// the fake, which answers each read as it holds the cycle then.

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// jsdom lays nothing out: every row is drawn as in view, and a drag scrolls nothing.
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children, as }: { children: ReactNode; as?: string }) =>
    as ? createElement(as, null, children) : children,
}));

let page: Awaited<ReturnType<typeof planningPageTab>>;
afterEach(async () => page.close());
const settle = () => act(async () => vi.advanceTimersByTimeAsync(300));
const text = () => document.body.textContent ?? "";
const click = async (name: string) => {
  const button = [...document.querySelectorAll("button")].find((one) => one.textContent?.includes(name));
  expect(button, name).toBeDefined();
  await act(async () => button!.click());
  await settle();
};

it.each(Object.keys(layouts) as Layout[])(
  "in the %s layout, the work items transferred from its banner leave the cycle's list",
  async (layout) => {
    const params = { workspaceSlug: "ws", projectId: "A", cycleId: C1 };
    page = await planningPageTab(EIssuesStoreType.CYCLE, { cycle: { name: "Sprint", status: "completed" } });
    bound.app = page.app;
    toasts.length = 0;
    const sprint = cycleOf(page.project, "Sprint", { id: C1, status: "completed" });
    const next = cycleOf(page.project, "Next", { status: "upcoming" });
    let transferred = false;
    const states = page.nerve.respond;
    page.nerve.respond = (call) => {
      const left = transferred ? 0 : 1;
      if (call.path === cycleRequests.at(sprint)) call.answer(json(200, sprint));
      else if (call.path === cycleRequests.list(page.project))
        call.answer(json(200, { data: [rowOf(sprint, { total_issues: left, unstarted_issues: left }), rowOf(next)] }));
      else if (call.path === cycleRequests.progress(sprint)) call.answer(json(200, progressOf(sprint)));
      else if (call.path === cycleRequests.progress(next)) call.answer(json(200, progressOf(next)));
      else if (call.path === `/api/v0/me/cycles/${C1}/preferences`)
        call.answer(json(200, cyclePreferencesOf(layouts[layout].display)));
      else if (call.path === "/api/v0/projects/A/issues") call.answer(json(200, layouts[layout].page(!transferred)));
      else if (call.path === cycleRequests.transfer(sprint)) {
        transferred = true;
        call.answer(json(200, { transferred_issues: 1 }));
      } else states?.(call);
    };
    await page.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter initialEntries={[`/ws/projects/A/cycles/${C1}`]}>
          <Routes>
            <Route
              path=":workspaceSlug/projects/:projectId/cycles/:cycleId"
              element={
                <CycleActionsHost workspaceSlug="ws" projectId="A">
                  <Page {...({ params } as ComponentProps<typeof Page>)} />
                </CycleActionsHost>
              }
            />
          </Routes>
        </MemoryRouter>
      </SWRConfig>
    );
    await settle();
    expect(text()).toContain("first");

    await click("project_cycles.transfer.title");
    await click("Next");
    expect(toasts.map((toast) => toast.title)).toEqual(["project_cycles.action.transfer.success.title"]);
    expect(text()).not.toContain("project_cycles.transfer.title");
    expect(text()).not.toContain("first");
  }
);
