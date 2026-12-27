/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { reaction, when } from "mobx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answered, json, noContent, problem } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { heldChange } from "@/lib/auth/fake-tab";
import { deletedIssue } from "@/store/issue/fake-issues";
import { loadProjects } from "@/store/project/fake-projects";
import { attachmentOf, contentAssetOf, contentAssetTab } from "./fake-assets";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
const close: (() => void)[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  close.splice(0).forEach((done) => done());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function fixture(kind: "issue" | "comment" | "draft" = "draft") {
  const tab = await contentAssetTab();
  close.push(() => tab.app.dispose());
  const view = tab.app.asset.openContent(tab.hosts[kind]);
  const resource = tab.app.asset.attachments(view);
  const path =
    kind === "issue"
      ? `/api/v0/issues/${tab.issue.id}/attachments`
      : kind === "comment"
        ? `/api/v0/issue-comments/${tab.comment.id}/attachments`
        : `/api/v0/drafts/${tab.draft.id}/attachments`;
  const load = (data = [attachmentOf("a")], next_cursor: string | null = null) =>
    answered(tab.nerve, () => resource.load(), ["GET", path], { data, next_cursor }, "attachment page");
  return { ...tab, view, resource, confirmed: vi.fn(), path, load };
}
it.each(["issue", "comment", "draft"] as const)(
  "reads %s native attachment pages without signed URLs",
  async (kind) => {
    const tab = await fixture(kind);
    await tab.load();
    expect(tab.resource.rows).toEqual([attachmentOf("a")]);
    expect(tab.resource.nextCursor).toBeNull();
    expect(tab.nerve.calls[0]?.queryEntries).toEqual([["limit", "50"]]);
  }
);
it("keeps server UUID order across 51 files, coalesces one cursor and never calls a page a total", async () => {
  const tab = await fixture();
  const first = Array.from({ length: 50 }, (_, i) => ({
    ...attachmentOf(`id-${i.toString().padStart(2, "0")}`),
    name: `${50 - i}.txt`,
    created_at: new Date(1000 * (50 - i)).toISOString(),
  }));
  await tab.load(first, "page-2");
  expect(tab.resource.nextCursor).toBe("page-2");
  const more = tab.resource.more();
  const twice = tab.resource.more();
  await until(() => tab.nerve.to(tab.path).length === 2, "next page");
  expect(tab.nerve.to(tab.path)).toHaveLength(2);
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [first[49], attachmentOf("id-50")], next_cursor: null }));
  await Promise.all([more, twice]);
  expect(tab.resource.rows.map((row) => row.id)).toEqual([...first.map((row) => row.id), "id-50"]);
  expect(tab.resource.nextCursor).toBeNull();
  await tab.resource.more();
  expect(tab.nerve.to(tab.path)).toHaveLength(2);
});
it("a read takes the place of the one out, which ends neither its waiting nor its files", async () => {
  const tab = await fixture();
  const first = track(tab.resource.load());
  await until(() => tab.nerve.to(tab.path).length === 1, "the first read");
  const second = track(tab.resource.load());
  await until(() => first.settled && tab.nerve.to(tab.path).length === 2, "the second read");
  expect([first.error, tab.resource.error, tab.resource.loading]).toEqual([undefined, undefined, true]);
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("b")], next_cursor: null }));
  await until(() => second.settled, "the second answer");
  expect(tab.resource.rows).toEqual([attachmentOf("b")]);
  expect(tab.resource.loading).toBe(false);
});
it("a deletion is a change that nerve has yet to answer until it has, whatever is read after that", async () => {
  const tab = await fixture("issue");
  await tab.load();
  const { unanswered } = tab.app.issue;
  const deletion = track(tab.resource.remove("a", tab.confirmed));
  expect(unanswered.saving).toBe(true);
  await until(() => tab.nerve.to("/api/v0/assets/a").length === 1, "the deletion");
  expect(unanswered.saving).toBe(true);
  tab.nerve.to("/api/v0/assets/a")[0]!.answer(noContent());
  await until(() => tab.nerve.to(tab.path).length === 2, "the files, read again");
  expect([deletion.settled, unanswered.saving, tab.confirmed.mock.calls.length]).toEqual([false, false, 1]);
});
it("a new first page wins over an already received old page and its cursor", async () => {
  const tab = await fixture();
  await tab.load([attachmentOf("old")], "page-2");
  const gate = heldChange<Response>();
  let held: Response | undefined;
  tab.api.use({
    onResponse({ request, response }) {
      if (new URL(request.url).searchParams.get("cursor")) {
        held = response;
        return gate.sent;
      }
      return response;
    },
  });
  const more = track(tab.resource.more());
  await until(() => tab.nerve.to(tab.path).length === 2, "page sent");
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("stale")], next_cursor: "stale-cursor" }));
  await until(() => !!held, "page at boundary");
  await tab.load([attachmentOf("fresh")]);
  gate.answer(held!);
  await until(() => more.settled, "superseded page");
  expect(tab.resource.rows.map((row) => row.id)).toEqual(["fresh"]);
  expect(tab.resource.nextCursor).toBeNull();
  expect(more.error).toBeUndefined();
});
it("repeated cursors stop with a readable error and explicit first-page retry", async () => {
  const tab = await fixture();
  await tab.load([attachmentOf("a")], "loop");
  const result = await answered(
    tab.nerve,
    () => tab.resource.more(),
    ["GET", tab.path],
    { data: [attachmentOf("b")], next_cursor: "loop" },
    "repeated cursor"
  );
  expect(result.error).toBeInstanceOf(Error);
  expect(tab.resource.error).toBeInstanceOf(Error);
  expect(tab.resource.rows.map((row) => row.id)).toEqual(["a"]);
  const retry = await answered(
    tab.nerve,
    () => tab.resource.retryRead(),
    ["GET", tab.path],
    { data: [attachmentOf("c")], next_cursor: null },
    "retry first page"
  );
  expect(retry.error).toBeUndefined();
  expect(tab.resource.rows.map((row) => row.id)).toEqual(["c"]);
});
it("confirmed deletion survives an older first-page answer; refresh errors never replay DELETE", async () => {
  const tab = await fixture();
  await tab.load();
  const gate = heldChange<Response>();
  let held: Response | undefined;
  let hold = true;
  tab.api.use({
    onResponse({ request, response }) {
      if (hold && new URL(request.url).pathname === tab.path) {
        hold = false;
        held = response;
        return gate.sent;
      }
      return response;
    },
  });
  const old = track(tab.resource.load());
  await until(() => tab.nerve.to(tab.path).length === 2, "old page");
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("a")], next_cursor: null }));
  await until(() => !!held, "old read boundary");
  const command = track(tab.resource.remove("a", tab.confirmed));
  const double = track(tab.resource.remove("a", tab.confirmed));
  await until(() => tab.nerve.to("/api/v0/assets/a").length === 1, "delete");
  tab.nerve.to("/api/v0/assets/a")[0]!.answer(noContent());
  await until(() => tab.nerve.to(tab.path).length === 3, "confirmed refresh");
  expect(tab.confirmed, "said once, before the read after it").toHaveBeenCalledOnce();
  tab.nerve.to(tab.path)[2]!.answer(problem(503, "server_busy"));
  gate.answer(held!);
  await until(() => command.settled && double.settled && old.settled, "confirmation settled");
  expect(command.error).toBeUndefined();
  expect(double.error).toBeUndefined();
  expect(tab.resource.rows).toEqual([]);
  expect(tab.resource.error).toMatchObject({ status: 503 });
  await answered(
    tab.nerve,
    () => tab.resource.retryRead(),
    ["GET", tab.path],
    { data: [], next_cursor: null },
    "read only retry"
  );
  expect(tab.nerve.to("/api/v0/assets/a")).toHaveLength(1);
});
it.each(["issue", "draft"] as const)(
  "%s: the failure of the read after a change is not said of a read sent as soon as that was over",
  async (kind) => {
    const tab = await fixture(kind);
    await tab.load();
    const change = track(tab.resource.refreshConfirmed());
    await until(() => tab.nerve.to(tab.path).length === 2, "the read after it");
    when(
      () => !tab.resource.loading,
      () => void tab.resource.load()
    );
    tab.nerve.to(tab.path)[1]!.answer(problem(503, "server_busy"));
    await until(() => change.settled && tab.nerve.to(tab.path).length === 3, "the next read");
    expect(tab.resource.error).toBeUndefined();
    tab.nerve.to(tab.path)[2]!.answer(json(200, { data: [attachmentOf("c")], next_cursor: null }));
    await until(() => !tab.resource.loading, "its answer");
    expect([tab.resource.error, tab.resource.rows.map((row) => row.id)]).toEqual([undefined, ["c"]]);
  }
);
it("a refused delete keeps its row, confirms nothing and does not start a refresh", async () => {
  const tab = await fixture();
  await tab.load();
  const result = track(tab.resource.remove("a", tab.confirmed));
  await until(() => tab.nerve.to("/api/v0/assets/a").length === 1, "refused delete");
  tab.nerve.to("/api/v0/assets/a")[0]!.answer(problem(403, "forbidden"));
  await until(() => result.settled, "refusal");
  expect(result.error).toMatchObject({ status: 403 });
  expect(tab.resource.rows).toHaveLength(1);
  expect(tab.confirmed).not.toHaveBeenCalled();
  expect(tab.nerve.to(tab.path)).toHaveLength(1);
});
it("says that an upload is confirmed before the work item is read again, and lists it without waiting for that", async () => {
  const tab = await fixture("issue");
  await tab.load([]);
  tab.nerve.respond = (call) => {
    if (call.path.endsWith("/comments")) call.answer(json(200, { data: [tab.comment], next_cursor: null }));
  };
  const asset = contentAssetOf("a", tab.view.host, "attachment");
  const reads = () => [tab.path, `/api/v0/issues/${tab.issue.id}`].map((path) => tab.nerve.to(path).length);
  let whenConfirmed: unknown;
  const { resource } = tab;
  const work = track(
    resource.afterUpload(asset, () => {
      whenConfirmed = [tab.view.current, ...reads()];
    })
  );
  await until(() => work.settled || reads().join() === "2,1", "the files and the work item, read again");
  expect(whenConfirmed).toEqual([true, 1, 0]);
  expect(tab.view.current, "the work item is only being read again").toBe(true);
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("a")], next_cursor: null }));
  await until(() => resource.rows.length === 1, "the file listed, the work item not yet read");
  tab.nerve
    .to(`/api/v0/issues/${tab.issue.id}`)
    .at(-1)!
    .answer(json(200, { ...tab.issue, attachment_count: 71 }));
  await until(() => work.settled, "confirmed owner");
  expect(work.error).toBeUndefined();
  expect(resource.rows.map((row) => row.id)).toEqual(["a"]);
  expect(tab.app.issue.issues.getIssueDetailById(tab.issue.id)?.attachment_count).toBe(71);
  expect(tab.nerve.calls.filter((call) => call.method !== "GET")).toHaveLength(0);
});
it("an upload confirmed as another work item is deleted still reads the activity again", async () => {
  const tab = await fixture("issue");
  const core = `/api/v0/issues/${tab.issue.id}`;
  await answered(
    tab.nerve,
    () => tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", tab.issue.id),
    ["GET", `${core}/activities`],
    { data: [], next_cursor: null },
    "activity"
  );
  const work = track(tab.resource.afterUpload(contentAssetOf("a", tab.view.host, "attachment")));
  await until(() => tab.nerve.to(core).length === 1 || work.settled, "the work item read again");
  await deletedIssue(tab, "other");
  tab.nerve.to(tab.path)[0]!.answer(json(200, { data: [], next_cursor: null }));
  tab.nerve.respond = (call) =>
    call.answer(json(200, call.path === core ? tab.issue : { data: [], next_cursor: null }));
  tab.nerve.to(core)[0]!.answer(json(200, tab.issue));
  await until(() => work.settled, "the upload's follow-up");
  expect(work.error).toBeUndefined();
  expect(tab.nerve.to(`${core}/activities`)).toHaveLength(2);
});
it.each(["comment", "draft"] as const)("%s confirmation only rereads its own attachments", async (kind) => {
  const tab = await fixture(kind);
  const asset = contentAssetOf("a", tab.view.host, "attachment");
  const result = await answered(
    tab.nerve,
    () => tab.resource.afterUpload(asset, tab.confirmed),
    ["GET", tab.path],
    { data: [attachmentOf("a")], next_cursor: null },
    "bound attachment"
  );
  expect(result.error).toBeUndefined();
  expect(tab.confirmed).toHaveBeenCalledOnce();
  expect(tab.nerve.calls).toHaveLength(1);
});
it("retiring a view cancels pagination and permanently withdraws its rows", async () => {
  const tab = await fixture("issue");
  await tab.load([attachmentOf("a")], "later");
  const more = track(tab.resource.more());
  await until(() => tab.nerve.to(tab.path).length === 2, "pending page");
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  expect(tab.resource.rows).toEqual([]);
  expect(tab.nerve.to(tab.path)[1]!.aborted()).toBe(true);
  await until(() => more.settled, "retired read");
  expect(more.error).toBeUndefined();
  expect((await settle(tab.resource.load(), "retired load")).error).toBeDefined();
});
it("a retired pagination cannot poison a later complete refresh that legitimately reuses an opaque cursor", async () => {
  const tab = await fixture();
  await tab.load([attachmentOf("a")], "reused");
  const gate = heldChange<Response>();
  let held: Response | undefined;
  tab.api.use({
    onResponse({ request, response }) {
      if (new URL(request.url).searchParams.get("cursor") === "reused") {
        held = response;
        return gate.sent;
      }
      return response;
    },
  });
  const old = track(tab.resource.more());
  await until(() => tab.nerve.to(tab.path).length === 2, "old pagination");
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("b")], next_cursor: null }));
  await until(() => !!held, "old page held");
  const next = track(tab.resource.load());
  await until(() => tab.nerve.to(tab.path).length === 3, "fresh first page");
  tab.nerve.to(tab.path)[2]!.answer(json(200, { data: [attachmentOf("new-a")], next_cursor: "fresh" }));
  gate.answer(held!);
  await until(() => old.settled, "old page ignored");
  await until(() => tab.nerve.to(tab.path).length === 4, "the page that was asked for");
  tab.nerve.to(tab.path)[3]!.answer(json(200, { data: [attachmentOf("new-b")], next_cursor: "reused" }));
  await until(() => next.settled, "fresh pagination");
  expect(next.error).toBeUndefined();
  expect(tab.resource.rows.map((row) => row.id)).toEqual(["new-a", "new-b"]);
  expect(tab.resource.nextCursor).toBe("reused");
});
it("a short page with a server cursor is still incomplete", async () => {
  const tab = await fixture();
  await tab.load([attachmentOf("only-visible")], "next-visible");
  expect(tab.resource.rows).toHaveLength(1);
  expect(tab.resource.nextCursor).toBe("next-visible");
});

describe("the files read again after a change of them, when there is more than a page", () => {
  /** nerve's files, three to a page. */
  async function pages(kind: "issue" | "draft", files: string[]) {
    const tab = await fixture(kind);
    tab.nerve.respond = (call) => {
      if (call.method === "DELETE") {
        files.splice(files.indexOf(call.path.split("/").at(-1)!), 1);
        return call.answer(noContent());
      }
      if (call.path !== tab.path)
        return call.answer(json(200, call.path.endsWith("/comments") ? { data: [], next_cursor: null } : tab.issue));
      const after = call.queryEntries.find(([name]) => name === "cursor")?.[1] ?? "";
      const rest = files.filter((id) => id > after);
      const data = rest.slice(0, 3).map(attachmentOf);
      return call.answer(json(200, { data, next_cursor: rest.length > 3 ? data[2]!.id : null }));
    };
    const { resource } = tab;
    const upload = (id: string) => {
      files.push(id);
      return resource.afterUpload(contentAssetOf(id, tab.view.host, "attachment"));
    };
    await settle(resource.load(), "the first page");
    /** What the list shows, each time that changes. */
    const shown: string[] = [];
    close.push(
      reaction(
        () => resource.rows.map((row) => row.id).join(""),
        (rows) => shown.push(rows)
      )
    );
    return { ...tab, upload, shown, rows: () => resource.rows.map((row) => row.id).join("") };
  }
  it.each(["issue", "draft"] as const)(
    "%s: goes as far as the user has, and takes nothing away meanwhile",
    async (kind) => {
      const { resource, upload, shown, rows } = await pages(kind, [..."abcdefghijk"]);
      await settle(resource.more(), "the second page");
      expect(shown).toEqual(["abcdef"]);
      await settle(upload("l"), "the upload");
      expect([rows(), resource.nextCursor]).toEqual(["abcdef", "f"]);
      await settle(resource.remove("b"), "the deletion");
      expect(shown, "the next file takes the place").toEqual(["abcdef", "acdef", "acdefg"]);
      await settle(resource.retryRead(), "asked for");
      expect([rows(), resource.nextCursor]).toEqual(["acdefg", "g"]);
    }
  );
  it("goes to the end once the user has reached it: what was uploaded is there", async () => {
    const { resource, upload, shown } = await pages("issue", [..."abcdef"]);
    await settle(resource.more(), "the last page");
    expect(resource.nextCursor).toBeNull();
    await settle(upload("g"), "the upload");
    expect([shown, resource.nextCursor]).toEqual([["abcdef", "abcdefg"], null]);
  });
  it("brings the page the user has asked for, whatever changes until it does", async () => {
    const { resource, upload, shown } = await pages("issue", [..."abcdefghijk"]);
    const asked = track(resource.more());
    const [first, second] = [track(upload("l")), track(resource.remove("b"))];
    await until(() => asked.settled && first.settled && second.settled, "all of it");
    expect([asked.error, first.error, second.error]).toEqual([undefined, undefined, undefined]);
    expect([shown.at(-1), resource.nextCursor]).toEqual(["acdefg", "g"]);
  });
  it("leaves what is shown as it is when a page of it fails, and goes as far the next time", async () => {
    const tab = await pages("issue", [..."abcdefghijk"]);
    await settle(tab.resource.more(), "the second page");
    const { respond } = tab.nerve;
    tab.nerve.respond = (call) =>
      call.path === tab.path && call.queryEntries.length > 1
        ? call.answer(problem(503, "server_busy"))
        : respond!(call);
    await settle(tab.upload("l"), "the upload");
    expect([tab.rows(), tab.resource.error]).toEqual(["abcdef", expect.objectContaining({ status: 503 })]);
    tab.nerve.respond = respond;
    await settle(tab.resource.retryRead(), "asked for");
    expect([tab.shown, tab.resource.error]).toEqual([["abcdef"], undefined]);
  });
});
