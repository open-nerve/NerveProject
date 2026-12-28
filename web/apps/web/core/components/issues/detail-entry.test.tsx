// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import React, { act } from "react";
import { SWRConfig, type Cache } from "swr";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { loadProjects } from "@/store/project/fake-projects";
import Page from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/issues/(detail)/[issueId]/page";
import ArchivedPage from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/[archivedIssueId]/page";
import { ProjectArchivedIssueDetailsHeader } from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/header";

const ui = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("react-router", () => ({ useNavigate: () => ui.navigate, redirect: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/common/logo-spinner", () => ({ LogoSpinner: () => <span>loading</span> }));
vi.mock("@/components/empty-state/not-found-state", () => ({
  NotFoundState: ({ primaryButton }: { primaryButton: { text: string; onClick: () => void } }) => (
    <button onClick={primaryButton.onClick}>{primaryButton.text}</button>
  ),
}));
vi.mock("@/components/breadcrumbs/project", () => ({ ProjectBreadcrumb: () => null }));
vi.mock("@/components/common/breadcrumb-link", () => ({
  BreadcrumbLink: ({ label }: { label?: string }) => <span>{label}</span>,
}));
vi.mock("@/components/issues/issue-detail/issue-detail-quick-actions", () => ({ IssueDetailQuickActions: () => null }));

vi.mock("@/components/core/page-title", () => ({ PageHead: () => null }));
vi.mock("@/components/issues/issue-detail", () => ({ IssueDetailRoot: () => null }));
vi.mock("@/layouts/auth-layout/project-wrapper", () => ({
  ProjectAuthWrapper: ({ children }: { children: React.ReactNode }) => children,
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let cache: Cache<unknown>;
beforeEach(async () => {
  vi.useFakeTimers();
  ui.navigate.mockReset();
  tab = await issueStoreTab();
  cache = new Map();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const mount = async (child: React.ReactNode) =>
  draw(<SWRConfig value={{ provider: () => cache }}>{child}</SWRConfig>, tab.app);
const page = (id = "one") => (
  <Page
    {...{
      params: { workspaceSlug: "ws", projectId: "A", issueId: id },
      loaderData: { error: false, workspaceSlug: "ws" },
      actionData: undefined,
      matches: [],
    }}
  />
);
const firstRequest = async () => act(async () => until(() => tab.nerve.calls.length === 1, "entry native GET"));

it("redirects an ID entry using confirmed core and the returned project's directory identifier", async () => {
  await mount(page());
  await firstRequest();
  expect(tab.nerve.calls[0]?.path).toBe("/api/v0/issues/one");
  await act(async () => tab.nerve.calls[0]!.answer(json(200, { ...issueDetailOf("one"), sequence_id: 12 })));
  await act(async () => until(() => ui.navigate.mock.calls.length === 1, "confirmed navigation"));
  expect(ui.navigate).toHaveBeenCalledWith(`/ws/browse/${tab.project.identifier}-12`, { replace: true });
  expect(tab.nerve.calls).toHaveLength(1);
});

it("a refused ID entry retains an error state with a workspace projects destination", async () => {
  await mount(page());
  await firstRequest();
  await act(async () => tab.nerve.calls[0]!.answer(problem(404, "issue.not_found")));
  await act(async () => until(() => !!host.querySelector("button"), "entry refusal"));
  expect(ui.navigate).not.toHaveBeenCalled();
  await act(async () =>
    [...host.querySelectorAll("button")]
      .find((button) => button.textContent === "issue.empty_state.issue_detail.primary_button.text")!
      .click()
  );
  expect(ui.navigate).toHaveBeenCalledExactlyOnceWith("/ws/projects");
});

it("a previous ID entry cannot navigate after its host has moved", async () => {
  await mount(page("old"));
  await firstRequest();
  const old = tab.nerve.calls[0]!;
  await mount(page("new"));
  await act(async () => until(() => tab.nerve.calls.length === 2, "replacement ID"));
  await act(async () => old.answer(json(200, issueDetailOf("old"))));
  expect(ui.navigate).not.toHaveBeenCalled();
  await act(async () => tab.nerve.calls[1]!.answer(json(200, { ...issueDetailOf("new"), sequence_id: 2 })));
  await act(async () => until(() => ui.navigate.mock.calls.length === 1, "new ID navigation"));
  expect(ui.navigate).toHaveBeenCalledWith(`/ws/browse/${tab.project.identifier}-2`, { replace: true });
});

const pageInputs = { loaderData: undefined, actionData: undefined, matches: [] };
it.each(["id", "archived"])(
  "%s entry says why its read failed, with a read-only retry, and a native refusal, with none",
  async (entry) => {
    await mount(
      entry === "id" ? (
        page()
      ) : (
        <ArchivedPage {...pageInputs} params={{ workspaceSlug: "ws", projectId: "A", archivedIssueId: "one" }} />
      )
    );
    await firstRequest();
    const path = tab.nerve.calls[0]!.path;
    await act(async () => {
      tab.nerve.calls[0]!.answer(problem(503, "server_busy"));
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("errors.server_busy");
    await act(async () => {
      [...host.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!.click();
      await until(() => tab.nerve.to(path).length === 2, "entry retry");
    });
    expect(tab.nerve.calls.map((call) => [call.method, call.path])).toEqual([
      ["GET", path],
      ["GET", path],
    ]);
    await act(async () => {
      tab.nerve.to(path)[1]!.answer(problem(403, "forbidden"));
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe("errors.forbidden");
  }
);
it("the archive page and its header read a guest's work item once, by which the header names it", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 5 }]);
  tab.nerve.calls.length = 0;
  await mount(
    <>
      <ArchivedPage {...pageInputs} params={{ workspaceSlug: "ws", projectId: "A", archivedIssueId: "one" }} />
      <ProjectArchivedIssueDetailsHeader workspaceSlug="ws" projectId="A" archivedIssueId="one" />
    </>
  );
  await firstRequest();
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(tab.nerve.calls.map((call) => [call.method, call.path])).toEqual([["GET", "/api/v0/issues/one"]]);
  await act(async () => tab.nerve.calls[0]!.answer(json(200, { ...issueDetailOf("one"), sequence_id: 42 })));
  await act(async () =>
    until(() => host.textContent?.includes(`${tab.project.identifier}-42`) === true, "archive identity")
  );
});
