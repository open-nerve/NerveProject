// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { unstable_serialize } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { NOW, recentsPage } from "./fake-recents-page";
import { HomePeek } from "./home-peek";

// The home's peek (M7/P7 spec 2.10, R14): the shared peek (a stand-in here, M4's and P5b's own tests have it), scoped
// to the workspace's home; once it is open on a work item of the workspace's, the labels of the work item's project
// are read, by the key the project's pages read them by, as no project's pages around the home read them (as the
// notifications page's preview, P5b T9). The session's stores are real over a fake nerve, SWR real.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@/components/issues/peek-overview", () => ({
  IssuePeekOverview: ({ hostScope }: { hostScope: string }) => <aside aria-label={hostScope} />,
}));

let page: Awaited<ReturnType<typeof recentsPage>>;

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW });
  page = await recentsPage(<HomePeek workspaceSlug="acme" />);
  await page.open();
});
afterEach(async () => {
  await page.dispose();
  vi.useRealTimers();
});

const labelReads = () => page.nerve.calls.filter((call) => call.method === "GET" && call.path.endsWith("/labels"));
const peekAt = (workspaceSlug: string, projectId: string) =>
  act(async () => {
    page.app.issue.issueDetail.setPeekIssue({ workspaceSlug, projectId, issueId: `i-${projectId}` });
    await vi.advanceTimersByTimeAsync(20);
  });

describe("HomePeek", () => {
  it("hosts the shared peek, scoped to the workspace's home", () => {
    expect(page.host.querySelector("aside")?.getAttribute("aria-label")).toBe(JSON.stringify(["home", "acme"]));
  });

  it("reads the labels of the peeked work item's project once the peek opens, by the project pages' key", async () => {
    await page.later();
    expect(labelReads()).toEqual([]);
    await peekAt("acme", "p-web");
    expect([
      labelReads().map(({ path }) => path),
      page.cache.has(unstable_serialize(["PROJECT_LABELS", "one", "p-web"])),
    ]).toEqual([["/api/v0/projects/p-web/labels"], true]);
  });

  it("reads no labels for a peek of another workspace's work item", async () => {
    await peekAt("beta", "p-ops");
    expect(labelReads()).toEqual([]);
  });
});
