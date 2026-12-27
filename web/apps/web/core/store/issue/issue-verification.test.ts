/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A work item held and read again by its ID, as a write that may have changed it asks for: it is shown as it is held
// until that read ends, and no more once nerve could not confirm it, not even while it is asked again, until nerve does.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import type { ProjectIssueQuery } from "@/services/issue/issue-list.service";
import { FakeIssueLists } from "./fake-issue-lists";
import { IssueListBinding } from "./helpers/issue-list-binding";
import { deletedIssue, issueDetailOf, issueOf, issueStoreTab, wholeView } from "./fake-issues";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));

const X = "/api/v0/issues/x";
const EARLIER = "2026-10-27T00:00:00Z";
const LATER = "2026-10-29T00:00:00Z";
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});
const root = () => tab.app.issue;
const holds = (issue = issueDetailOf("x")) => root().issues.acceptRead(issue, root().captureRead());
const shown = () => root().issues.getIssueById("x")?.name;
const list = (query: ProjectIssueQuery = {}, projectID = "A") =>
  new IssueListBinding(root(), {
    scope: "project",
    ...root().scope("ws", projectID),
    query: { order_by: "sort_order", ...query },
  });

const rowsOf = (one: IssueListBinding, group = "") => one.group(group)?.rows.map(({ id }) => id);
const dueOf = (one: IssueListBinding) => wholeView(one).due();

/** What reads the work item again: its own page, a write's confirmation, a list that needs to know where it is. */
const again: Record<string, () => Promise<unknown>> = {
  "its page": () => root().issues.refreshAuthoritative("x"),
  "a write of what hangs on it": () => root().issues.refreshAuthoritative("x", { afterWrite: true }),
  "a list": async () => root().verification.require("x"),
};
const readers = Object.keys(again);
/** The read again begun by reader, once nerve has it. */
async function readAgain(reader: string): Promise<{ call: Call; ended: ReturnType<typeof track> }> {
  const at = tab.nerve.to(X).length;
  const ended = track(again[reader]!());
  await until(() => tab.nerve.to(X).length > at, "the read again");
  return { call: tab.nerve.to(X)[at]!, ended };
}
/** The caller loses his place in the project and is given it again: nothing read before is proof of what he may see. */
const permissionRenewed = () => {
  for (const member_role of [null, 15] as const)
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role }));
};
/** The answers that do not confirm the work item held, and what is then said of it. */
const unconfirmed = [
  { says: "gone", answer: () => problem(404, "issue.not_found"), missing: true },
  { says: "refused", answer: () => problem(403, "forbidden"), missing: false },
  { says: "unavailable", answer: () => problem(503, "server_busy"), missing: false },
];

describe.each(readers)("read again for %s", (reader) => {
  it("a work item held stays shown until the answer, which then takes its place", async () => {
    holds();
    const { call } = await readAgain(reader);
    expect(shown()).toBe("x");
    expect(root().issues.getIssueDetailById("x")?.description_html).toBe("<p>Server detail</p>");
    call.answer(json(200, { ...issueDetailOf("x"), name: "renamed", updated_at: LATER }));
    await until(() => shown() === "renamed", "nerve's answer");
  });

  it.each(unconfirmed)("one nerve says is $says is shown no more", async ({ answer, missing }) => {
    holds();
    const { call } = await readAgain(reader);
    call.answer(answer());
    await until(() => shown() === undefined, "its withdrawal");
    expect(root().issues.held("x"), "kept to be shown again").toMatchObject({ name: "x" });
    expect(root().verification.isMissing("x")).toBe(missing);
    expect(root().verification.getError("x") !== undefined).toBe(!missing);
  });
});

describe.each(unconfirmed)("a work item nerve said is $says", ({ answer }) => {
  it.each(["its page", "a write of what hangs on it"] as const)(
    "is not shown while it is read again for %s, but once nerve gives it",
    async (reader) => {
      holds();
      const first = await readAgain("its page");
      first.call.answer(answer());
      await until(() => first.ended.settled, "the first answer");
      const { call, ended } = await readAgain(reader);
      expect(shown(), "asked again").toBeUndefined();
      call.answer(json(200, issueDetailOf("x")));
      await until(() => ended.settled, "the second answer");
      expect(shown()).toBe("x");
      expect(root().verification.getError("x")).toBeUndefined();
    }
  );
});

it("a work item of which nerve keeps giving an older copy than the one held is shown no more, nor while it is asked again", async () => {
  holds({ ...issueDetailOf("x"), updated_at: LATER });
  const old = () => json(200, { ...issueDetailOf("x"), name: "old", updated_at: EARLIER });
  const { call, ended } = await readAgain("its page");
  call.answer(old());
  await until(() => ended.settled, "the answer");
  expect(shown()).toBeUndefined();
  const retry = await readAgain("its page");
  expect(shown()).toBeUndefined();
  retry.call.answer(json(200, { ...issueDetailOf("x"), updated_at: LATER }));
  await until(() => retry.ended.settled, "the retry");
  expect(shown()).toBe("x");
});

it("a work item refused to the caller is not said to be so while it is read under the permissions he has now", async () => {
  holds();
  const refused = await readAgain("its page");
  refused.call.answer(problem(403, "forbidden"));
  await until(() => refused.ended.settled, "the refusal");
  permissionRenewed();
  const { call, ended } = await readAgain("its page");
  expect(root().verification.getError("x")).toBeUndefined();
  expect([shown(), root().verification.isUnsettled("x")]).toEqual([undefined, true]);
  call.answer(json(200, issueDetailOf("x")));
  await until(() => ended.settled, "the answer to him");
  expect(shown()).toBe("x");
});

it("a work item not held yet is not shown while it is first read, and is neither gone nor refused", async () => {
  const { call, ended } = await readAgain("its page");
  expect(shown()).toBeUndefined();
  expect(root().verification.isUnsettled("x")).toBe(true);
  expect([root().verification.isMissing("x"), root().verification.getError("x")]).toEqual([false, undefined]);
  call.answer(json(200, issueDetailOf("x")));
  await until(() => ended.settled, "its first read");
  expect(shown()).toBe("x");
  expect(root().verification.isUnsettled("x")).toBe(false);
});

it("a deleted work item a list asks about is not read, and holds back no page of the list", async () => {
  holds();
  await deletedIssue(tab, "x");
  const asking = list();
  const page = track(asking.fetchFirst());
  await until(() => tab.nerve.to("/api/v0/projects/A/issues").length === 1, "the list's page");
  root().verification.require("x");
  tab.nerve
    .to("/api/v0/projects/A/issues")[0]!
    .answer(json(200, { total: 1, data: [issueOf("y")], next_cursor: null }));
  await until(() => page.settled, "the page's end");
  expect(asking.group()?.rows.map((row) => row.id)).toEqual(["y"]);
  expect(tab.nerve.to(X).filter(({ method }) => method === "GET")).toEqual([]);
  expect(root().verification.isUnsettled("x")).toBe(false);
});

it("a change of a work item whose turn comes while it is read again is sent, and stays shown though that read is older", async () => {
  holds();
  const { call, ended } = await readAgain("its page");
  const change = track(
    root().writes.updateIssue("x", () => ({ priority: "high" }), undefined, root().scope("ws", "A"))
  );
  const patch = () => tab.nerve.calls.find(({ method }) => method === "PATCH");
  await until(() => !!patch() || change.settled, "the change");
  expect(change.error).toBeUndefined();
  const changed = { ...issueDetailOf("x"), priority: "high" as const, updated_at: LATER };
  patch()!.answer(json(200, changed));
  await until(() => change.settled, "nerve's answer");
  const priority = () => root().issues.getIssueById("x")?.priority;
  expect(priority()).toBe("high");
  // nerve read the work item before it changed it: it is asked once more what it is now.
  call.answer(json(200, issueDetailOf("x")));
  await until(() => tab.nerve.to(X).filter(({ method }) => method === "GET").length === 2, "the read sent again");
  expect(priority()).toBe("high");
  tab.nerve.to(X).at(-1)!.answer(json(200, changed));
  await until(() => ended.settled, "the read's end");
  expect([priority(), ended.error, root().verification.getError("x")]).toEqual(["high", undefined, undefined]);
});

describe.each(["first", "next"])("a list whose %s page failed as well as a work item of its project", (which) => {
  const LIST = "/api/v0/projects/A/issues";
  const page = (id: string, next_cursor: string | null = null) =>
    json(200, { total: 2, data: [issueOf(id)], next_cursor });
  /** The list, its page asked for and x, which it does not have, read again: nerve can give neither. */
  async function refusedBoth() {
    holds();
    const asked = list();
    tab.nerve.respond = (call) => {
      if (call.path === LIST) call.answer(page("y", "next"));
    };
    if (which === "next") await asked.fetchFirst();
    tab.nerve.respond = undefined;
    const at = tab.nerve.to(LIST).length;
    const failed = track(which === "next" ? asked.fetchNext() : asked.fetchFirst());
    await until(() => tab.nerve.to(LIST).length === at + 1, "the list's page");
    tab.nerve.to(LIST)[at]!.answer(problem(503, "server_busy"));
    await until(() => failed.settled, "the page's failure");
    const { call, ended } = await readAgain("its page");
    call.answer(problem(503, "server_busy"));
    await until(() => ended.settled, "the work item's failure");
    return { asked, wanted: tab.nerve.to(LIST)[at]!.query };
  }

  it("is read with it by one retry", async () => {
    const { asked, wanted } = await refusedBoth();
    const at = tab.nerve.to(LIST).length;
    const retry = track(wholeView(asked).retryFailed());
    await until(() => tab.nerve.to(X).length === 2, "the work item, once more");
    tab.nerve.to(X)[1]!.answer(json(200, issueDetailOf("x")));
    await until(() => tab.nerve.to(LIST).length === at + 1, "the page, once more");
    expect(tab.nerve.to(LIST)[at]!.query).toEqual(wanted);
    tab.nerve.to(LIST)[at]!.answer(page("z"));
    await until(() => retry.settled, "the retry");
    expect([retry.error, asked.error]).toEqual([undefined, undefined]);
    expect(asked.group()?.rows.map((row) => row.id)).toEqual(which === "next" ? ["y", "z"] : ["z"]);
  });

  it("is read by a retry though nerve still cannot give the work item, and is not asked for by the next", async () => {
    const { asked, wanted } = await refusedBoth();
    const at = tab.nerve.to(LIST).length;
    const retry = track(wholeView(asked).retryFailed());
    await until(() => tab.nerve.to(X).length === 2, "the work item, once more");
    tab.nerve.to(X)[1]!.answer(problem(503, "server_busy"));
    await until(() => tab.nerve.to(LIST).length === at + 1, "the page, once more");
    expect(tab.nerve.to(LIST)[at]!.query).toEqual(wanted);
    tab.nerve.to(LIST)[at]!.answer(page("z"));
    const rows = () => asked.group()?.rows.map((row) => row.id);
    await until(() => rows()?.at(-1) === "z", "the page");
    expect(rows()).toEqual(which === "next" ? ["y", "z"] : ["z"]);
    expect([retry.error, asked.error]).toEqual([
      expect.objectContaining({ status: 503 }),
      expect.objectContaining({ status: 503 }),
    ]);
    const last = track(wholeView(asked).retryFailed());
    await until(() => tab.nerve.to(X).length === 3, "the work item alone");
    tab.nerve.to(X)[2]!.answer(json(200, issueDetailOf("x")));
    await until(() => last.settled, "the last retry");
    expect([last.error, asked.error, tab.nerve.to(LIST).length]).toEqual([undefined, undefined, at + 1]);
  });

  it("still says that it could not be read once nerve gives the work item", async () => {
    const { asked } = await refusedBoth();
    const { call, ended } = await readAgain("its page");
    call.answer(json(200, issueDetailOf("x")));
    await until(() => ended.settled, "the work item");
    expect(asked.error).toMatchObject({ status: 503 });
  });
});

describe("a list, of a work item of its project that nerve could not give", () => {
  /** The work item's page has it read again, and nerve answers so. */
  async function answeredAgain(id: string, answer: Response) {
    const path = `/api/v0/issues/${id}`;
    const at = tab.nerve.to(path).length;
    const ended = track(root().issues.refreshAuthoritative(id));
    await until(() => tab.nerve.to(path).length > at, "the read again");
    tab.nerve.to(path)[at]!.answer(answer);
    await until(() => ended.settled, "its end");
  }

  it.each([
    ["nerve gives it", () => answeredAgain("x", json(200, issueDetailOf("x")))],
    ["nerve says that it is gone", () => answeredAgain("x", problem(404, "issue.not_found"))],
    ["the user has deleted it", () => deletedIssue(tab, "x")],
  ])("says so until %s", async (_, settled) => {
    holds();
    const asked = list();
    await answeredAgain("x", problem(503, "server_busy"));
    expect(asked.error).toMatchObject({ status: 503 });
    await settled();
    expect(asked.error).toBeUndefined();
  });

  it("says so still once nerve has given another that had failed after it", async () => {
    holds();
    holds(issueDetailOf("y"));
    const asked = list();
    await answeredAgain("x", problem(503, "server_busy"));
    await answeredAgain("y", problem(500, "internal"));
    expect(asked.error).toMatchObject({ status: 500 });
    await answeredAgain("y", json(200, issueDetailOf("y")));
    expect(asked.error).toMatchObject({ status: 503 });
  });

  it("says nothing of one of another project, nor of what the caller could not have before his permissions changed", async () => {
    holds();
    const [asked, other] = [list(), list({}, "B")];
    await answeredAgain("x", problem(403, "forbidden"));
    expect([asked.error, other.error]).toEqual([expect.objectContaining({ status: 403 }), undefined]);
    permissionRenewed();
    expect(asked.error).toBeUndefined();
  });
});

it("a list read under new permissions is shown as soon as it is in, while a work item is still read again", async () => {
  const asked = list();
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues")
      call.answer(json(200, { total: 1, data: [issueOf("y")], next_cursor: null }));
  };
  await asked.fetchFirst();
  permissionRenewed();
  expect(asked.value, "nothing of it is shown under those before").toBeUndefined();
  holds();
  const { call, ended } = await readAgain("a write of what hangs on it");
  const read = track(asked.fetchFirst());
  await vi.advanceTimersByTimeAsync(10);
  expect(asked.group()?.rows.map((row) => row.id)).toEqual(["y"]);
  expect(read.settled, "before the work item is in").toBe(false);
  call.answer(json(200, issueDetailOf("x")));
  await until(() => read.settled && ended.settled, "both reads");
});

it.each([
  ["that mention the caller is to be read again where it has one", { mention_id: ["me"] }, [{ group: "state" }]],
  ["that the caller follows is to be read again where it has one", { subscriber_id: ["me"] }, [{ group: "state" }]],
  ["of a priority, which its fields tell, is not", { priority: ["none"] }, []],
])("a list of the work items %s, once nerve has given that one again unchanged", async (_, by, due) => {
  const nerve = new FakeIssueLists([issueOf("x"), { ...issueOf("y"), state_id: "other" }]);
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues") nerve.answer(call);
  };
  const asking = list({ group_by: "state_id", ...by });
  await asking.fetchFirst();
  const { call, ended } = await readAgain("its page");
  call.answer(json(200, issueDetailOf("x")));
  await until(() => ended.settled, "the work item");
  expect(wholeView(asking).due()).toEqual(due);
});

it("a list keeps the row of a work item it has read again, and drops it from what it shows once nerve does not give it", async () => {
  const rows = () => list0.group()?.rows.map((row) => root().issues.getIssueById(row.id)?.name);
  const list0 = list();
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues")
      call.answer(json(200, { total: 2, data: [issueOf("x"), issueOf("y")], next_cursor: null }));
  };
  await list0.fetchFirst();
  const { call } = await readAgain("a write of what hangs on it");
  expect(rows()).toEqual(["x", "y"]);
  call.answer(problem(503, "server_busy"));
  await until(() => rows()?.[0] === undefined, "its withdrawal");
  expect(rows()).toEqual([undefined, "y"]);
});

describe("a work item nerve said is not there, once it gives it again", () => {
  let nerve: FakeIssueLists;
  /** The project's lists by state and without groups, read again since without x, which was of the state "state". */
  async function without() {
    nerve = new FakeIssueLists([issueOf("x"), { ...issueOf("y"), state_id: "other" }]);
    tab.nerve.respond = (call) => {
      if (call.path === "/api/v0/projects/A/issues") nerve.answer(call);
    };
    const lists = [list({ group_by: "state_id" }), list({ limit: 50 })] as const;
    await Promise.all(lists.map((one) => one.fetchFirst()));
    const { call, ended } = await readAgain("its page");
    nerve.remove("x");
    call.answer(problem(404, "issue.not_found"));
    await until(() => ended.settled, "nerve's word that it is not there");
    await Promise.all(lists.map((one) => wholeView(one).refreshStale()));
    expect([rowsOf(lists[0], "state"), rowsOf(lists[1]), lists.map(dueOf)]).toEqual([[], ["y"], [[], []]]);
    return lists;
  }
  it.each([
    ["as it was", {}, "state"],
    ["in another state", { state_id: "other", updated_at: LATER }, "other"],
  ])("is to be read again in the lists where it is now, %s", async (_, now, group) => {
    const [byState, flat] = await without();
    nerve.set({ ...issueOf("x"), ...now });
    const { call, ended } = await readAgain("its page");
    call.answer(json(200, { ...issueDetailOf("x"), ...now }));
    await until(() => ended.settled, "the work item");
    expect([dueOf(byState), dueOf(flat)]).toEqual([[{ group }], [{ group: "" }]]);
    await wholeView(byState).refreshStale();
    expect([rowsOf(byState, group)?.includes("x"), dueOf(byState)]).toEqual([true, []]);
  });

  it("is in the list whose page brings it, and to be read again in the other", async () => {
    const [byState, flat] = await without();
    nerve.set(issueOf("x"));
    await flat.fetchFirst();
    expect([rowsOf(flat), dueOf(flat), dueOf(byState)]).toEqual([["x", "y"], [], [{ group: "state" }]]);
  });
});
