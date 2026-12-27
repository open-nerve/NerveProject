// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { observer } from "mobx-react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { answered, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import {
  changedElsewhere,
  deletedIssue,
  issueDetailOf,
  issueStoreTab,
  listIssue,
  requestedIssue,
} from "@/store/issue/fake-issues";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
import { useIssueListRefresh } from "./use-issue-list-refresh";
const binding = vi.hoisted(() => ({
  app: undefined as unknown,
  toast: vi.fn(),
  session: { loginId: "A" },
  retry: undefined as undefined | (() => Promise<void>),
}));
vi.mock("@/hooks/store/store-context", () => ({
  get rootStore() {
    return binding.app;
  },
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: binding.session }, publicClient: {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => ({ setToast: binding.toast, TOAST_TYPE: { ERROR: "error" } }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let container: HTMLDivElement;
let view: ReturnType<typeof createRoot>;
const page = {
  total: 2,
  groups: [
    { key: "A", total: 1, data: [listIssue("a", 10, { state_id: "A" })], next_cursor: "A:opaque" },
    { key: "B", total: 1, data: [listIssue("b", 10, { state_id: "B" })], next_cursor: null },
  ],
};
/** nerve's list as it answers a read again of it: the work items of the page, as someone else has since moved them. */
let nerve: FakeIssueLists;
const moved = (id: "a" | "b", state_id: "A" | "B", day = 29) => {
  const issue = listIssue(id, 10, { state_id, updated_at: `2026-10-${day}T00:00:00Z` });
  nerve.set(issue);
  return issue;
};
const Mounted = observer(function Mounted({ list, shown }: { list: IssueListBinding; shown: string[] }) {
  const { retry } = useIssueListRefresh(
    list,
    shown.map((group) => ({ group }))
  );
  binding.retry = retry;
  return <button onClick={() => void retry()}>retry</button>;
});
const mount = async (list: IssueListBinding, shown = ["A"]) => {
  await act(async () => view.render(<Mounted list={list} shown={shown} />));
};
const requestCount = async (count: number) => {
  await act(async () => until(() => tab.nerve.calls.length >= count, "visible stale HTTP"));
  expect(tab.nerve.calls).toHaveLength(count);
};
const answer = async (index: number, status = 200) => {
  await act(async () => {
    const call = tab.nerve.calls[index]!;
    if (status === 200) nerve.answer(call);
    else call.answer(json(status, { code: "forbidden" }));
    await vi.advanceTimersByTimeAsync(20);
  });
};
beforeEach(async () => {
  vi.useFakeTimers();
  nerve = new FakeIssueLists(page.groups.flatMap(({ data }) => data));
  tab = await issueStoreTab();
  binding.app = tab.app;
  binding.toast.mockClear();
  binding.session.loginId = "A";
  await answered(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10, query: { group_by: "state_id" } }),
    ["GET", "/api/v0/projects/A/issues"],
    page,
    "initial page"
  );
  container = document.createElement("div");
  document.body.append(container);
  view = createRoot(container);
});
afterEach(async () => {
  await act(async () => view.unmount());
  tab.app.dispose();
  container.remove();
  vi.useRealTimers();
});

it("visible stale is fetched once and hidden group waits until expansion", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  changedElsewhere(tab, moved("a", "B"));
  await mount(list);
  await requestCount(2);
  expect(tab.nerve.calls[1]!.query).toMatchObject({ group_key: "A" });
  expect(tab.nerve.calls[1]!.query.cursor).toBeUndefined();
  await mount(list);
  await requestCount(2);
  await answer(1);
  expect(list.group("A")?.stale).toBe(false);
  expect(list.group("B")?.stale).toBe(true);
  await mount(list, ["A", "B"]);
  await requestCount(3);
  expect(tab.nerve.calls[2]!.query.group_key).toBe("B");
  await answer(2);
});

it("a group gone stale while a work item is read again waits for that, and is then read once", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  await mount(list, ["A", "B"]);
  await act(async () => {
    void tab.app.issue.issues.refreshAuthoritative("b");
    await until(() => tab.nerve.calls.length === 2, "b, read again");
    changedElsewhere(tab, moved("a", "B"));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(list.group("A")?.stale).toBe(true);
  await requestCount(2);
  await act(async () => tab.nerve.calls[1]!.answer(json(200, { ...issueDetailOf("b"), ...moved("b", "A") })));
  await requestCount(4);
  expect(tab.nerve.calls.slice(2).map((call) => call.query.group_key)).toEqual(["A", "B"]);
  await answer(2);
  await answer(3);
  await requestCount(4);
  expect([list.group("A")?.stale, list.group("B")?.stale]).toEqual([false, false]);
});

it("a group changed once more while it is read again is read again after that, once", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  changedElsewhere(tab, moved("a", "B"));
  await mount(list);
  await requestCount(2);
  await act(async () => changedElsewhere(tab, moved("a", "A", 30)));
  await requestCount(2);
  await answer(1);
  await requestCount(3);
  expect(tab.nerve.calls[2]!.query).toEqual(tab.nerve.calls[1]!.query);
  nerve.set(listIssue("late", 20, { state_id: "A" }));
  await answer(2);
  await requestCount(3);
  expect(list.group("A")).toMatchObject({ stale: false, rows: [{ id: "late" }, { id: "a" }] });
});

it.each(["the page", "a deletion before"])(
  "the list being read again whole, as %s asked, is read once more after that when a deletion voids it",
  async (asker) => {
    const list = tab.app.issue.projectIssues.currentList!;
    const reads = () => tab.nerve.to("/api/v0/projects/A/issues").slice(1);
    const read = async (count: number) => {
      await act(async () => until(() => reads().length >= count, `read ${count} of the list`));
      await act(async () => vi.advanceTimersByTimeAsync(50));
      expect(reads().map(({ query }) => query.group_key)).toEqual(Array.from({ length: count }, () => undefined));
      return reads()[count - 1]!;
    };
    await mount(list);
    await act(async () => {
      if (asker === "the page") void list.fetchFirst();
      else await deletedIssue(tab, "first");
    });
    const voided = await read(1);
    await act(async () => deletedIssue(tab, "second"));
    await read(1);
    await act(async () => voided.answer(json(200, { ...page, total: 9 })));
    expect(
      list.group("A")?.rows.map((row) => row.id),
      "nothing of what is void"
    ).toEqual(["a"]);
    const last = await read(2);
    await act(async () =>
      last.answer(
        json(200, { total: 1, groups: [{ key: "B", total: 1, data: page.groups[1]!.data, next_cursor: null }] })
      )
    );
    expect([list.group("A")?.rows, list.group("B")?.rows.map((row) => row.id), list.total]).toEqual([[], ["b"], 1]);
    await read(2);
  }
);

it("verification refusal waits through rerenders and a new mount opens one retry round", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  await mount(list);
  let refusal!: Promise<void>;
  await act(async () => {
    refusal = expect(tab.app.issue.issues.refreshAuthoritative("a")).rejects.toMatchObject({ status: 403 });
    await until(() => tab.nerve.calls.length === 2, "authoritative read");
  });
  await answer(1, 403);
  await refusal;
  await mount(list);
  await requestCount(2);
  await act(async () => view.render(null));
  await mount(list);
  await requestCount(3);
  expect(tab.nerve.calls[2]).toMatchObject({ method: "GET", path: "/api/v0/issues/a" });
  await act(async () => {
    tab.nerve.calls[2]!.answer(json(200, { ...issueDetailOf("a"), ...moved("a", "A") }));
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(list.error).toBeUndefined();
  expect(tab.app.issue.projectIssues.getIssueIds("A")).toEqual(["a"]);
  await mount(list);
  await requestCount(3);
});
it("a retry that finds the work item gone has the group it was in read again, and leaves nothing to retry", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  await mount(list);
  await act(async () => void tab.app.issue.issues.refreshAuthoritative("a").catch(() => {}));
  await requestCount(2);
  await answer(1, 503);
  expect(list.error).toMatchObject({ status: 503 });
  await act(async () => container.querySelector("button")!.click());
  await requestCount(3);
  nerve.remove("a");
  await answer(2, 404);
  await requestCount(4);
  expect(tab.nerve.calls[3]).toMatchObject({ path: "/api/v0/projects/A/issues", query: { group_key: "A" } });
  await answer(3);
  expect([list.error, list.group("A")?.rows, list.group("A")?.stale]).toEqual([undefined, [], false]);
  await requestCount(4);
});
it("a retry has the group shown read again that went stale beside a work item nerve still cannot give", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  await mount(list, ["B"]);
  await act(async () => void tab.app.issue.issues.refreshAuthoritative("a").catch(() => {}));
  await requestCount(2);
  await answer(1, 503);
  await act(async () => changedElsewhere(tab, moved("b", "A")));
  await requestCount(2);
  await act(async () => container.querySelector("button")!.click());
  await requestCount(3);
  await answer(2, 503);
  await requestCount(4);
  expect(tab.nerve.calls[3]).toMatchObject({ path: "/api/v0/projects/A/issues", query: { group_key: "B" } });
  await answer(3);
  expect([list.group("B")?.rows, list.group("A")?.stale]).toEqual([[], true]);
  expect(list.error).toMatchObject({ status: 503 });
  await requestCount(4);
});
it("remountRetriesRefusedVerificationWhileAnotherWholeIsStillPending", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  await mount(list);
  const other = new IssueListBinding(tab.app.issue, {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    projectID: "A",
    query: { limit: 99 },
  });
  const slow = await requestedIssue(tab.nerve, () => other.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  let refusal!: Promise<void>;
  await act(async () => {
    refusal = expect(tab.app.issue.issues.refreshAuthoritative("a")).rejects.toMatchObject({ status: 403 });
    await until(() => tab.nerve.calls.length === 3, "authoritative read beside slow whole");
  });
  await answer(2, 403);
  await refusal;
  await mount(list);
  await requestCount(3);
  await act(async () => view.render(null));
  await mount(list);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(tab.nerve.calls).toHaveLength(4);
  expect(tab.nerve.calls[3]).toMatchObject({ method: "GET", path: "/api/v0/issues/a" });
  await act(async () => {
    // sent before the refusal, the other list's page may be too old: it is asked for once more
    const empty = { total: 0, data: [], next_cursor: null };
    slow.call.answer(json(200, empty));
    await until(() => tab.nerve.calls.length === 5, "the slow whole, once more");
    tab.nerve.calls[4]!.answer(json(200, empty));
    tab.nerve.calls[3]!.answer(json(200, { ...issueDetailOf("a"), ...listIssue("a", 10, { state_id: "A" }) }));
    await slow.promise;
  });
  expect([list.error, other.error]).toEqual([undefined, undefined]);
  await mount(list);
  await requestCount(5);
});
it("refusal stays stale without render loops and explicit retry starts one new read", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  changedElsewhere(tab, moved("a", "B"));
  await mount(list);
  await requestCount(2);
  await answer(1, 403);
  expect(list.group("A")?.stale).toBe(true);
  expect(binding.toast).toHaveBeenCalledTimes(1);
  await mount(list);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(tab.nerve.calls).toHaveLength(2);
  await act(async () => container.querySelector("button")!.click());
  await requestCount(3);
  await answer(2);
  expect(list.group("A")?.stale).toBe(false);
});
it("a refusal does not consume the first refresh of a group expanded before explicit retry", async () => {
  const list = tab.app.issue.projectIssues.currentList!;
  changedElsewhere(tab, moved("a", "B"));
  await mount(list);
  await requestCount(2);
  await answer(1, 403);
  await mount(list, ["A", "B"]);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  // A must not loop; the binding may defer B until the explicit recovery succeeds.
  expect(tab.nerve.calls.filter((call) => call.query.group_key === "A")).toHaveLength(1);
  await act(async () => container.querySelector("button")!.click());
  await requestCount(3);
  expect(tab.nerve.calls[2]!.query.group_key).toBe("A");
  await answer(2);
  expect(list.group("A")?.stale).toBe(false);
  expect(list.error).toBeUndefined();
  expect(tab.nerve.calls.map((call) => call.query.group_key)).toEqual([undefined, "A", "A", "B"]);
  await answer(3);
  await mount(list, ["A", "B"]);
  expect(list.group("B")?.stale).toBe(false);
  expect(tab.nerve.calls).toHaveLength(4);
});
it("switching binding or retiring its root suppresses old followers and new requests", async () => {
  const old = tab.app.issue.projectIssues.currentList!;
  changedElsewhere(tab, moved("a", "B"));
  await mount(old);
  await requestCount(2);
  const oldRetry = binding.retry!;
  await answered(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 20, query: { group_by: "state_id" } }),
    ["GET", "/api/v0/projects/A/issues"],
    {
      total: 2,
      groups: [{ key: "B", total: 2, data: [moved("a", "B"), page.groups[1]!.data[0]!], next_cursor: null }],
    },
    "other binding"
  );
  await mount(tab.app.issue.projectIssues.currentList!);
  await answer(1, 403);
  await oldRetry();
  expect(tab.nerve.calls).toHaveLength(3);
  expect(binding.toast).not.toHaveBeenCalled();
  await mount(tab.app.issue.projectIssues.currentList!, ["B"]);
  await act(async () => changedElsewhere(tab, moved("b", "A")));
  await requestCount(4);
  tab.app.dispose();
  await answer(3);
  await act(async () => container.querySelector("button")!.click());
  expect(tab.nerve.calls).toHaveLength(4);
  expect(binding.toast).not.toHaveBeenCalled();
});

it.each(["first", "next"])(
  "%s read refusal has no unhandled rejection and retries the exact request only explicitly",
  async (kind) => {
    const request = await requestedIssue(
      tab.nerve,
      () =>
        (kind === "first"
          ? tab.app.issue.projectIssues.fetchIssues("ws", "A", {
              limit: 11,
              query: { group_by: "state_id" },
            })
          : tab.app.issue.projectIssues.fetchNextIssues("ws", "A", "A")
        ).catch(() => undefined),
      ["GET", "/api/v0/projects/A/issues"]
    );
    const list = tab.app.issue.projectIssues.currentList!;
    await mount(list);
    await answer(1, 403);
    await request.promise;
    expect(binding.toast).toHaveBeenCalledTimes(1);
    expect(kind === "first" ? list.reconciled.value : list.group("A")?.rows.map((row) => row.id)).toEqual(
      kind === "first" ? undefined : ["a"]
    );
    await mount(list);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(tab.nerve.calls).toHaveLength(2);
    await act(async () => container.querySelector("button")!.click());
    await requestCount(3);
    expect(tab.nerve.calls[2]!.query).toEqual(request.call.query);
    await act(async () => {
      tab.nerve.calls[2]!.answer(
        json(
          200,
          kind === "first" ? page : { total: 2, data: [listIssue("tail", 20, { state_id: "A" })], next_cursor: null }
        )
      );
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(list.error).toBeUndefined();
  }
);
