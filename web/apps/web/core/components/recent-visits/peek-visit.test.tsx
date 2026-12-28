// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IssuePeekOverview } from "@/components/issues/peek-overview/root";
import type { IssueView } from "@/components/issues/peek-overview/view";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";

// A work item's preview records no visit (M7/P7 spec 2.8, R11): the shared peek, its host and its own read real, the
// session's stores real over a fake nerve; its view a stand-in that shows what the read gave. Once the peek shows the
// work item, nerve has been asked to read it and nothing else: no POST /api/v0/me/recent-visits.

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "peek" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "peek" }) }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/store/use-issue-detail", async (original) => ({
  ...(await original<typeof import("@/hooks/store/use-issue-detail")>()),
  useIssueDetail: () => tab.app.issue.issueDetail,
}));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => tab.app.user.permission }));
vi.mock("@/hooks/store/use-issues", () => ({ useIssues: () => ({ issues: tab.app.issue.projectIssues }) }));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => undefined }));
vi.mock("@/components/issues/peek-overview/view", () => ({
  IssueView: ({ issueId }: ComponentProps<typeof IssueView>) => (
    <main>{tab.app.issue.issues.getIssueById(issueId)?.name}</main>
  ),
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  tab = await issueStoreTab();
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  tab.app.dispose();
  vi.useRealTimers();
});

it("records no visit as the peek shows a work item: nerve is asked to read it, nothing else", async () => {
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/issues/x") call.answer(json(200, { ...issueDetailOf("x"), name: "Peeked" }));
  };
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "x" });
  await act(async () =>
    renderer.render(
      <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
        <IssuePeekOverview hostScope="test-route" />
      </SWRConfig>
    )
  );
  await act(async () => until(() => host.textContent?.includes("Peeked") === true, "the peek's work item"));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(tab.nerve.calls.map(({ method, path }) => `${method} ${path}`)).not.toContain("POST /api/v0/me/recent-visits");
  expect(tab.nerve.calls.every(({ method }) => method === "GET")).toBe(true);
});
