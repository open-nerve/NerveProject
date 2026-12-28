// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answered } from "@/lib/auth/fake-nerve";
import type { RootStore } from "@/store/root.store";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { acme, beta, NOW, projectVisitOf, recentsPage } from "./widgets/recents/fake-recents-page";
import { HomeBody } from "./home-body";

// The home's body (M1 design 3.14; M7/P7 spec 2.9, re-98 m5): the skeleton while the workspace's projects are not read,
// then the quick start (both stand-ins here), and the Recents after them, whatever the projects' loader says. The loader
// follows the router store's workspace, which StoreWrapper writes one commit after the route changes: a widget drawn
// only once the projects are read would mount on the old workspace's loader, unmount as the store follows, and mount
// again once the new workspace's projects are read, reading the new workspace's visits twice. The session's stores
// are real over a fake nerve, SWR real (fake-recents-page.tsx).

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));
vi.mock("./widgets", () => ({
  HomeLoader: () => <p>the projects are loading</p>,
  QuickstartGuide: () => <p>the quick start</p>,
}));

const web = projectOf("WEB", acme.id);
const ops = projectOf("OPS", beta.id);

let page: Awaited<ReturnType<typeof recentsPage>>;

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW });
  page = await recentsPage(<HomeBody />);
  await loadProjects(page.nerve, page.app.projectRoot.project, acme, [web]);
  page.nerve.calls.length = 0;
});
afterEach(async () => {
  await page.dispose();
  vi.useRealTimers();
});

const title = () => page.host.querySelector("h3")?.textContent;

describe("HomeBody", () => {
  it("draws the Recents beside the projects' loader: in the app, to a workspace whose projects were never read, one read of its visits", async () => {
    await page.open();
    await page.answer(await page.read(1), [projectVisitOf(web)]);
    expect([page.host.textContent?.includes("the quick start"), title()]).toEqual([true, "home.recents.title"]);

    await page.move("/beta");
    await page.answer(await page.read(1, "beta"), [projectVisitOf(ops)]);
    await page.later(1_000);
    const whileLoading = [page.host.textContent?.includes("the projects are loading"), title()];
    // beta's projects, as its workspace's wrapper reads them
    await act(async () =>
      answered(
        page.nerve,
        () => page.app.projectRoot.project.fetchProjects(beta),
        ["GET", "/api/v0/workspaces/beta/projects"],
        { data: [ops] },
        "beta's projects"
      )
    );
    await page.later(1_000);
    expect([
      whileLoading,
      [page.host.textContent?.includes("the quick start"), title(), page.reads("beta").length],
    ]).toEqual([
      [true, "home.recents.title"],
      [true, "home.recents.title", 1],
    ]);
  });
});
