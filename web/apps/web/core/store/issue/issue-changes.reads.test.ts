/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The reads of a work item and of its lists beside its writes: which of them count as sent after a write, which one
// answer is shared by, and what an answer that comes late may still change (R31).
import { expect, it, vi } from "vitest";
import { toJS } from "mobx";
import { issueDetailOf, issueLinkOf, issueOf, issuePageOf, requestedIssue } from "./fake-issues";
import { wholeView } from "./fake-issue-tab";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { tab, version, accept, endpointOf, bindingOf, load, missingReplay } from "./fake-issue-writes";

it("a read of the work item sent before a write is not taken for one after it, though no list is held", async () => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5 });
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const link = root.issueDetail.link;
  tab.nerve.respond = (call) => {
    if (call.method === "POST" && call.path === "/api/v0/issues/x/links") call.answer(json(201, issueLinkOf("link")));
  };
  vi.spyOn(root.issueDetail.activity, "fetchActivities").mockResolvedValue([]);
  const write = track(link.createLink("ws", "A", "x", { url: "https://example.test/", title: "link" }));
  await vi.advanceTimersByTimeAsync(10);
  old.call.answer(json(200, { ...issueDetailOf("x"), name: "before the link", link_count: 5 }));
  await vi.advanceTimersByTimeAsync(10);
  const reads = tab.nerve.to("/api/v0/issues/x");
  expect.soft(reads).toHaveLength(2);
  expect.soft(root.issues.getIssueById("x")?.name, "the read sent before the link is not taken").toBe("x");
  if (reads[1]) reads[1].answer(json(200, { ...issueDetailOf("x"), link_count: 6, updated_at: version(2) }));
  await until(() => write.settled, "post-write count");
  expect(write.error).toBeUndefined();
  expect(root.issues.getIssueById("x")?.link_count).toBe(6);
  await old.promise;
});

it.each(["whole", "part", "get", "verify"] as const)(
  "subtreeDeletionInvalidatesUnknownDescendantReplies: %s",
  async (kind) => {
    const root = tab.app.issue;
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
      tab.project,
      projectOf("B", tab.workspace.id, { id: "B" }),
    ]);
    const parent = issueOf("parent");
    const child = { ...issueOf("child"), parent_id: "parent" };
    const grand = { ...issueOf("grand"), parent_id: "child", archived_at: version(1) };
    const unknown = { ...issueDetailOf("Y"), parent_id: "grand", archived_at: version(1) };
    [parent, child, grand].forEach(accept);
    const lists = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
    for (const [i, list] of lists.entries()) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, issuePageOf(i === 1 ? [grand] : [parent, child], "next"));
    }
    const other = bindingOf("project", false, "B");
    await load(other, issuePageOf([issueOf("other", "B")]));
    const stable = structuredClone(toJS(other.value));
    expect(root.issues.held("Y")).toBeUndefined();
    const pending = [];
    if (kind === "whole" || kind === "part") {
      for (const list of lists) {
        pending.push(
          // oxlint-disable-next-line no-await-in-loop
          await requestedIssue(
            tab.nerve,
            () => (kind === "whole" ? list.fetchFirst() : list.fetchNext()),
            endpointOf(list)
          )
        );
      }
    } else if (kind === "get") {
      pending.push(
        await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("Y"), ["GET", "/api/v0/issues/Y"])
      );
    } else {
      root.verification.require("Y");
      await until(() => tab.nerve.to("/api/v0/issues/Y").length === 1, "unknown verification");
    }
    const deleting = await requestedIssue(tab.nerve, () => root.writes.deleteIssue("parent", root.scope("ws", "A")), [
      "DELETE",
      "/api/v0/issues/parent",
    ]);
    deleting.call.answer(noContent());
    await deleting.promise;
    expect(root.issues.held("parent")).toBeNull();
    for (const id of ["parent", "child", "grand"]) expect(root.issues.getIssueById(id)).toBeUndefined();
    const afterDelete = tab.nerve.calls.length;
    pending.forEach((read) => read.call.answer(json(200, kind === "get" ? unknown : issuePageOf([unknown]))));
    if (kind === "verify") tab.nerve.to("/api/v0/issues/Y")[0]!.answer(json(200, unknown));
    // The next page the user asked for is asked for again, as it was not in.
    const again = kind === "part" ? lists.length : 0;
    await until(() => tab.nerve.calls.length === afterDelete + again, "what is asked for again");
    for (const call of tab.nerve.calls.slice(afterDelete)) {
      expect(call.query.cursor).toBe("next");
      call.answer(json(200, issuePageOf([])));
    }
    await Promise.all(pending.map((read) => read.promise.catch((error: unknown) => error)));
    await vi.advanceTimersByTimeAsync(10);
    expect(root.issues.held("Y")).toBeUndefined();
    for (const list of lists) {
      expect(list.group()?.rows).toEqual([]);
      expect(wholeView(list).due()).toEqual([null]);
    }
    expect(other.value).toEqual(stable);
    expect(tab.nerve.calls).toHaveLength(afterDelete + again);
  }
);

it("two deletions void the read of the list between them, and nothing of another project", async () => {
  const root = tab.app.issue;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  const a = bindingOf("project");
  const b = bindingOf("project", false, "B");
  await load(a, issuePageOf([issueOf("first"), issueOf("second")]));
  await load(b, issuePageOf([issueOf("other", "B")]));
  const first = await requestedIssue(tab.nerve, () => root.writes.deleteIssue("first", root.scope("ws", "A")), [
    "DELETE",
    "/api/v0/issues/first",
  ]);
  const second = await requestedIssue(tab.nerve, () => root.writes.deleteIssue("second", root.scope("ws", "A")), [
    "DELETE",
    "/api/v0/issues/second",
  ]);
  first.call.answer(noContent());
  await first.promise;
  const middle = await requestedIssue(tab.nerve, () => a.fetchFirst(), endpointOf(a));
  const other = await requestedIssue(tab.nerve, () => b.fetchFirst(), endpointOf(b));
  second.call.answer(noContent());
  await second.promise;
  middle.call.answer(json(200, issuePageOf([{ ...issueOf("Y"), parent_id: "second" }])));
  other.call.answer(json(200, issuePageOf([issueOf("other", "B")])));
  await Promise.all([middle.promise, other.promise]);
  expect(root.issues.held("Y")).toBeUndefined();
  expect([wholeView(a).due(), wholeView(b).due()]).toEqual([[null], []]);
  expect(a.group()?.rows).toEqual([]);
  expect(b.group()?.total).toBe(1);
  await load(a, issuePageOf([]));
  expect(wholeView(a).due()).toEqual([]);
});

it.each([404, 403, 500, "retired"] as const)(
  "a list that counted a move by inference is still to be read again once nerve says %s of the work item",
  async (status) => {
    const { first, second, archive, other, after, verify } = await missingReplay();
    const root = tab.app.issue;
    const token = root.captureRead();
    const archiveValue = structuredClone(toJS(archive.value));
    const otherValue = structuredClone(toJS(other.value));
    const at = tab.nerve.calls.length;
    if (status === "retired") tab.app.dispose();
    verify.answer(status === "retired" ? json(200, after) : problem(status, "refused"));
    await vi.advanceTimersByTimeAsync(10);
    expect(root.issues.getIssueById("x")).toBeUndefined();
    expect(root.issues.held("x")).not.toBeNull();
    expect([wholeView(first).due(), wholeView(second).due()], "the whole of both").toEqual([[null], [null]]);
    expect(archive.value).toEqual(archiveValue);
    expect(other.value).toEqual(otherValue);
    expect(tab.nerve.calls).toHaveLength(at);
    // That one work item is not there voids no read of the others.
    if (status !== "retired") expect(root.isReadCurrent(token, ["A"], "id-ws")).toBe(true);
    if (status === 403 || status === 500) {
      expect(first.error).toMatchObject({ status });
      expect(second.error).toMatchObject({ status });
      root.verification.require("x");
      await vi.advanceTimersByTimeAsync(20);
      expect(tab.nerve.calls).toHaveLength(at);
    }
    if (status === 404) {
      await load(first, issuePageOf([]));
      await load(second, issuePageOf([]));
      expect(first.group()?.total).toBe(0);
      expect([wholeView(first).due(), wholeView(second).due()]).toEqual([[], []]);
      expect(root.issues.getIssueById("x")).toBeUndefined();
      expect(root.issues.held("x")).toEqual(after);
      expect(other.value).toEqual(otherValue);
    }
  }
);

it.each(["the work item's own read", "a page with it", "a page without it"] as const)(
  "pages sent before nerve said that a work item is not there do not bring it back, and are asked for again: then %s",
  async (recovery) => {
    const root = tab.app.issue;
    const after = { ...issueDetailOf("x"), updated_at: version(2) };
    const first = bindingOf("project");
    const second = bindingOf("profile");
    await load(first, issuePageOf([after]));
    await load(second, issuePageOf([after]));
    const before = await requestedIssue(tab.nerve, () => first.fetchFirst(), endpointOf(first));
    const verify = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const during = await requestedIssue(tab.nerve, () => second.fetchFirst(), endpointOf(second));
    verify.call.answer(problem(404, "not_found"));
    await verify.promise;
    const sent = tab.nerve.calls.length;
    before.call.answer(json(200, issuePageOf([after])));
    during.call.answer(json(200, issuePageOf([after])));
    await until(() => tab.nerve.calls.length === sent + 2, "both pages, once more");
    expect(tab.nerve.calls.slice(sent).map(({ method, path }) => [method, path])).toEqual([
      endpointOf(first),
      endpointOf(second),
    ]);
    expect(root.issues.getIssueById("x")).toBeUndefined();
    expect(root.issues.held("x")).not.toBeNull();
    if (recovery === "the work item's own read") {
      const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
        "GET",
        "/api/v0/issues/x",
      ]);
      fresh.call.answer(json(200, after));
      await fresh.promise;
      expect(root.issues.getIssueById("x")).toEqual(after);
    } else {
      const rows = recovery === "a page with it" ? [after] : [];
      tab.nerve.calls.slice(sent).forEach((call) => call.answer(json(200, issuePageOf(rows))));
      await Promise.all([before.promise, during.promise]);
      expect([first.total, wholeView(first).due()]).toEqual([rows.length, []]);
      // The first's page brought it back while the second's, which might not have it, was out.
      const due = rows.length ? [{ group: "" }] : [];
      expect([second.total, wholeView(second).due()]).toEqual([rows.length, due]);
      expect(root.issues.getIssueById("x")).toEqual(rows[0]);
      expect(tab.nerve.calls).toHaveLength(sent + 2);
    }
    expect(root.issues.held("x")).toEqual(after);
  }
);

it.each([200, 404, 403, 500])(
  "a read overtaken by a newer one that is done changes nothing, whatever it answers: %s",
  async (status) => {
    const root = tab.app.issue;
    accept({ ...issueDetailOf("x"), link_count: 5 });
    const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x", { afterWrite: true }), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const after = { ...issueDetailOf("x"), link_count: 6, updated_at: version(2) };
    fresh.call.answer(json(200, after));
    await fresh.promise;
    old.call.answer(
      status === 200 ? json(200, { ...after, link_count: 5, updated_at: version(9) }) : problem(status, "old-refusal")
    );
    await old.promise;
    expect(root.issues.getIssueDetailById("x")).toEqual(after);
    expect(root.verification.isUnsettled("x")).toBe(false);
    expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(2);
  }
);

it.each([403, 404, 500])("an old answer does not clear the refusal of a newer read: %s", async (status) => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5 });
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x", { afterWrite: true }), [
    "GET",
    "/api/v0/issues/x",
  ]);
  fresh.call.answer(problem(status, "new-refusal"));
  await until(() => fresh.result.settled, "fresh refusal");
  old.call.answer(json(200, { ...issueDetailOf("x"), link_count: 5, updated_at: version(9) }));
  await old.promise;
  expect(root.issues.getIssueById("x")).toBeUndefined();
  expect(root.issues.held("x")?.updated_at).toBe(issueOf("x").updated_at);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(2);
  expect(fresh.result.error).toEqual(status === 404 ? undefined : expect.objectContaining({ status }));
});

it("reads asked for at once share one request, sent or still to be sent", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const first = root.issues.refreshAuthoritative("x");
  const second = root.issues.refreshAuthoritative("x");
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "one GET");
  const third = root.issues.refreshAuthoritative("x");
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(1);
  tab.nerve.calls.at(-1)!.answer(json(200, issueDetailOf("x")));
  expect(await Promise.all([first, second, third])).toEqual([
    issueDetailOf("x"),
    issueDetailOf("x"),
    issueDetailOf("x"),
  ]);
});

it("those who ask after a write, before the read is sent, share that read", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const first = root.issues.refreshAuthoritative("x", { afterWrite: true });
  const second = root.issues.refreshAuthoritative("x", { afterWrite: true });
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "one future GET");
  tab.nerve.calls.at(-1)!.answer(json(200, issueDetailOf("x")));
  await Promise.all([first, second]);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(1);
});

it("the sub-work items' read of their parent shares the one that is out", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path === "/api/v0/issues/x/sub-issues") call.answer(json(200, { data: [] }));
    if (call.method === "GET" && call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
  };
  const read = track(root.issueDetail.subIssues.fetchSubIssues("ws", "A", "x"));
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(1);
  old.call.answer(json(200, issueDetailOf("x")));
  await until(() => read.settled, "ordinary subissue read");
  expect(read.error).toBeUndefined();
});

it.each(["whole", "part"] as const)(
  "permission identity isolates all copies and GET/verify from %s and other scope",
  async (kind) => {
    const root = tab.app.issue;
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
      tab.project,
      projectOf("B", tab.workspace.id, { id: "B" }),
    ]);
    const active = { ...issueOf("x"), updated_at: version(2) };
    const archived = { ...issueOf("archived"), archived_at: version(1), updated_at: version(2) };
    const lists = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
    for (const [i, list] of lists.entries()) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, issuePageOf(i === 1 ? [archived] : [active], "next"));
    }
    const other = bindingOf("project", false, "B");
    await load(other, issuePageOf([issueOf("other", "B")]));
    const old = [];
    for (const list of lists) {
      old.push(
        // oxlint-disable-next-line no-await-in-loop
        await requestedIssue(
          tab.nerve,
          () => (kind === "whole" ? list.fetchFirst() : list.fetchNext()),
          endpointOf(list)
        )
      );
    }
    const get = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    root.verification.require("x"); // Same identity: the real pending GET is shared.
    const otherRead = await requestedIssue(tab.nerve, () => other.fetchFirst(), endpointOf(other));
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }));
    expect(lists.every((list) => list.value === undefined)).toBe(true);
    expect(root.issues.getIssueById("x")).toBeUndefined();
    const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const recovered = { ...issueDetailOf("x"), name: "recovered", updated_at: version(1) };
    fresh.call.answer(json(200, recovered));
    await fresh.promise;
    get.call.answer(problem(404, "old-permission"));
    old.forEach((read, i) =>
      read.call.answer(json(200, issuePageOf([{ ...(i === 1 ? archived : active), updated_at: version(9) }])))
    );
    otherRead.call.answer(json(200, issuePageOf([{ ...issueOf("other", "B"), updated_at: version(3) }])));
    await Promise.all([
      get.promise,
      otherRead.promise,
      ...old.map((read) => read.promise.catch((error: unknown) => error)),
    ]);
    expect(root.issues.getIssueById("x")).toEqual(recovered);
    expect(lists.every((list) => list.value === undefined)).toBe(true);
    expect(other.group()?.stale).toBe(false);
    expect(other.group()?.rows[0]?.updatedAt, "of a project whose permissions are as they were").toBe(version(3));
    for (const [i, list] of lists.entries()) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, issuePageOf(i === 1 ? [archived] : [recovered]));
      expect(list.group()?.stale).toBe(false);
      expect(list.group()?.total).toBe(1);
      expect(list.group()?.rows[0]?.updatedAt).toBe(i === 1 ? version(2) : version(1));
    }
    expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(2);
  }
);

it("what a deletion voids and what a permission lost voids are told apart", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const beforePermission = root.captureRead();
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }));
  expect(root.isReadCurrent(beforePermission, ["A"], "id-ws")).toBe(false);
  accept(issueDetailOf("x"));
  const beforeMissing = root.captureRead();
  const verify = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
    "GET",
    "/api/v0/issues/x",
  ]);
  verify.call.answer(problem(404, "missing"));
  await verify.promise;
  expect(root.isReadCurrent(beforeMissing, ["A"], "id-ws")).toBe(true);
  expect(root.verification.canAccept("x", beforeMissing)).toBe(false);
  expect(root.verification.canAccept("other", beforeMissing)).toBe(true);
  const beforeDelete = root.captureRead();
  expect(root.verification.canAccept("x", beforeDelete)).toBe(true);
  const removal = await requestedIssue(
    tab.nerve,
    () => root.writes.deleteIssue("unknown-parent", root.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/unknown-parent"]
  );
  removal.call.answer(noContent());
  await removal.promise;
  expect(root.isReadCurrent(beforeDelete, ["A"], "id-ws")).toBe(false);
  expect(root.verification.canAccept("x", beforeDelete)).toBe(true);
  expect(root.issues.held("unknown-parent")).toBeNull();
  expect(root.issues.held("x")).not.toBeNull();
});

it("a list that counted a move by inference is read again once, as is the work item, however often it is asked", async () => {
  const { first, verify } = await missingReplay();
  const at = tab.nerve.calls.length;
  const again = track(wholeView(first).refreshStale());
  await until(() => tab.nerve.calls.length === at + 1, "the list, read again");
  const repeated = track(wholeView(first).refreshStale());
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.calls).toHaveLength(at + 1);
  tab.nerve.calls[at]!.answer(json(200, issuePageOf([])));
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.calls.filter((call) => call.method === "GET" && call.path === "/api/v0/issues/x")).toHaveLength(1);
  expect(again.settled, "before nerve has said what the work item is").toBe(false);
  verify.answer(problem(403, "forbidden"));
  await until(() => again.settled && repeated.settled, "the refusal");
  expect(again.error).toMatchObject({ status: 403 });
  expect(repeated.error).toBeUndefined(); // It had nothing left to read.
  expect(first.error).toMatchObject({ status: 403 });
  expect([first.total, wholeView(first).due()]).toEqual([0, []]);
});

it.each([2, 3])(
  "a list read after a write keeps what it says though the write is answered later, version=%s",
  async (readVersion) => {
    const root = tab.app.issue;
    const list = bindingOf("project");
    const before = { ...issueDetailOf("x"), sort_order: 10, updated_at: version(1) };
    await load(list, issuePageOf([before]));
    const write = await requestedIssue(
      tab.nerve,
      () => root.writes.updateIssue("x", () => ({ sort_order: 20 }), undefined, root.scope("ws", "A")),
      ["PATCH", "/api/v0/issues/x"]
    );
    const after = { ...before, sort_order: 20, updated_at: version(2) };
    const latest = { ...after, sort_order: readVersion * 10, updated_at: version(readVersion) };
    await load(list, issuePageOf([latest]));
    write.call.answer(json(200, after));
    await write.promise;
    expect(root.issues.getIssueById("x")).toEqual(latest);
    expect(list.value?.total).toBe(1);
    expect(list.group()).toEqual({
      total: 1,
      rows: [{ id: "x", key: latest.sort_order, updatedAt: latest.updated_at }],
      nextCursor: null,
      boundary: { id: "x", key: latest.sort_order },
      cursorBoundary: { id: "x", key: latest.sort_order },
      stale: false,
    });
    expect(root.verification.isUnsettled("x")).toBe(false);
    expect(tab.nerve.calls).toHaveLength(3);
  }
);
