// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { observer } from "mobx-react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueOf, issuePageOf, requestedIssue } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { preferencesOf } from "@/store/project/fake-projects";
import { useListPreferencesFollow } from "./use-list-preferences-follow";
import { listReads, useIssueListRefresh } from "./use-issue-list-refresh";
import { FirstRead } from "@/components/common/read-gate";
import { IssueListRetry } from "@/components/issues/issue-layouts/issue-list-retry";
import { signedIn } from "@/lib/auth/fake-tab";

const fixture = vi.hoisted(() => ({
  projectId: "A",
  toast: vi.fn(),
}));
vi.mock("@nerve/propel/toast", () => ({ setToast: fixture.toast, TOAST_TYPE: { ERROR: "error" } }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: fixture.projectId }),
}));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
const Mounted = observer(function Mounted(_props: { projectId: string }) {
  const follow = useListPreferencesFollow(EIssuesStoreType.PROJECT);
  const list = tab.app.issue.projectIssues.currentList;
  const retry = useIssueListRefresh(list, []);
  return (
    <>
      <button
        onClick={() =>
          void follow("ws", "A", () =>
            tab.app.issue.projectIssuesFilter.updateFilterExpression("ws", "A", { and: [{ priority__in: "low" }] })
          )
        }
      >
        save
      </button>
      <button
        onClick={() =>
          void follow("ws", "A", () =>
            tab.app.issue.projectIssuesFilter.updateFilterExpression("ws", "A", { and: [{ priority__in: "high" }] })
          )
        }
      >
        restore
      </button>
      <IssueListRetry {...retry} />
      {retry.list?.total === undefined && <FirstRead reads={listReads(retry.list)} />}
    </>
  );
});
const render = () => draw(<Mounted projectId={fixture.projectId} />, tab.app);
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  signedIn("A");
  fixture.projectId = "A";
  fixture.toast.mockClear();
  const pref = await requestedIssue(tab.nerve, () => tab.app.issue.projectIssuesFilter.fetchFilters("ws", "A"), [
    "GET",
    "/api/v0/me/projects/A/preferences",
  ]);
  pref.call.answer(json(200, preferencesOf({ filters: { priority: ["high"] } })));
  await pref.promise;
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { start_date: ["2026-01-01..2026-02-01"] },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  old.call.answer(json(200, issuePageOf([issueOf("old")])));
  await old.promise;
  await render();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
it("retains a confirmed preference when its new list read fails and retries only that read", async () => {
  const store = tab.app.issue.projectIssuesFilter;
  const issues = tab.app.issue.projectIssues;
  const previous = issues.currentList;
  await act(async () => {
    host.querySelector("button")!.click();
    await until(() => tab.nerve.calls.length === 3, "preference patch");
  });
  expect(tab.nerve.calls[2]).toMatchObject({
    method: "PATCH",
    path: "/api/v0/me/projects/A/preferences",
    body: { filters: { priority: ["low"] } },
  });
  expect(store.getIssueFilters("A")?.richFilters).toEqual({ and: [{ priority__in: "high" }] });
  expect(issues.currentList).toBe(previous);
  expect(issues.getIssueIds()).toEqual(["old"]);
  await act(async () => {
    tab.nerve.calls[2]!.answer(json(200, preferencesOf({ filters: { priority: ["low"] } })));
    await until(() => tab.nerve.calls.length === 4, "new list");
  });
  const newRead = tab.nerve.calls[3]!;
  expect(newRead).toMatchObject({ method: "GET", path: "/api/v0/projects/A/issues", query: { priority: "low" } });
  expect(issues.currentList).not.toBe(previous);
  await act(async () => {
    newRead.answer(problem(503, "server_busy"));
    await until(() => !!issues.currentList?.error, "list refusal");
  });
  expect(store.getIssueFilters("A")?.richFilters).toEqual({ and: [{ priority__in: "low" }] });
  expect(issues.currentList?.error).toBeDefined();
  expect(host.querySelectorAll("button")).toHaveLength(3);
  await act(async () => {
    host.querySelectorAll("button")[2]!.click();
    await until(() => tab.nerve.calls.length === 5, "retry");
  });
  expect(tab.nerve.calls[4]).toMatchObject({ method: "GET", path: newRead.path, query: newRead.query });
  expect(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  await act(async () => {
    tab.nerve.calls[4]!.answer(json(200, issuePageOf([issueOf("fresh")])));
    await until(() => !issues.currentList?.error, "retry answer");
  });
  expect(issues.getIssueIds()).toEqual(["fresh"]);
  expect(host.querySelectorAll("button")).toHaveLength(2);
});

it("refreshes the final confirmed query when queued changes restore the original value", async () => {
  const issues = tab.app.issue.projectIssues;
  await act(async () => {
    host.querySelectorAll("button")[0]!.click();
    host.querySelectorAll("button")[1]!.click();
    await until(() => tab.nerve.calls.length === 3, "first patch");
  });
  expect(tab.nerve.calls[2]?.body).toEqual({ filters: { priority: ["low"] } });
  expect(issues.getIssueIds()).toEqual(["old"]);
  await act(async () => {
    tab.nerve.calls[2]!.answer(json(200, preferencesOf({ filters: { priority: ["low"] } })));
    await until(() => tab.nerve.calls.length === 5, "second patch and low list");
  });
  const second = tab.nerve.calls.find((c, i) => i >= 3 && c.method === "PATCH")!;
  const low = tab.nerve.calls.find((c, i) => i >= 3 && c.method === "GET")!;
  expect(second.body).toEqual({ filters: { priority: ["high"] } });
  expect(low.query).toMatchObject({ priority: "low" });
  await act(async () => {
    low.answer(json(200, issuePageOf([issueOf("low-row")])));
    await until(() => issues.getIssueIds()?.includes("low-row") === true, "low rows");
  });
  await act(async () => {
    second.answer(json(200, preferencesOf({ filters: { priority: ["high"] } })));
    await until(() => tab.nerve.calls.length === 6, "high list");
  });
  const high = tab.nerve.calls[5]!;
  expect(high).toMatchObject({ method: "GET", path: "/api/v0/projects/A/issues", query: { priority: "high" } });
  expect(issues.currentList?.scope.query.priority).toEqual(["high"]);
  await act(async () => {
    high.answer(json(200, issuePageOf([issueOf("high-row")])));
    await until(() => issues.getIssueIds()?.includes("high-row") === true, "high rows");
  });
  expect(issues.getIssueIds()).toEqual(["high-row"]);
  expect(tab.nerve.calls.filter((c) => c.method === "PATCH")).toHaveLength(2);
});

it("does not refetch a genuinely unchanged preference with extra list parameters", async () => {
  await act(async () => {
    host.querySelectorAll("button")[1]!.click();
    await until(() => tab.nerve.calls.length === 3, "no-op patch");
    tab.nerve.calls[2]!.answer(json(200, preferencesOf({ filters: { priority: ["high"] } })));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(tab.nerve.calls).toHaveLength(3);
  expect(tab.app.issue.projectIssues.getIssueIds()).toEqual(["old"]);
});

it.each(["session", "project"])("does not refresh the old list when %s changes while saving", async (change) => {
  await act(async () => {
    host.querySelectorAll("button")[0]!.click();
    await until(() => tab.nerve.calls.length === 3, "held patch");
  });
  if (change === "session") signedIn("B");
  else {
    fixture.projectId = "B";
    await render();
  }
  await act(async () => {
    tab.nerve.calls[2]!.answer(json(200, preferencesOf({ filters: { priority: ["low"] } })));
    await until(
      () =>
        JSON.stringify(tab.app.issue.projectIssuesFilter.getIssueFilters("A")?.richFilters) ===
        JSON.stringify({ and: [{ priority__in: "low" }] }),
      "confirmation"
    );
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(tab.nerve.calls).toHaveLength(3);
  expect(fixture.toast).not.toHaveBeenCalled();
});
