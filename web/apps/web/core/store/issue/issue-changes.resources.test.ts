/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A write of what hangs on a work item (a comment, a link, a relation…) has it read once more, for its counts.
import { expect, it, vi } from "vitest";
import { issueDetailOf, issueLinkOf, issueOf, requestedIssue } from "./fake-issues";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { tab, version, accept } from "./fake-issue-writes";

const resources = [
  "createLink",
  "removeLink",
  "createSubIssues",
  "removeSubIssue",
  "deleteSubIssue",
  "triage",
] as const;

async function resourceOperation(kind: (typeof resources)[number], refuse = false): Promise<() => Promise<unknown>> {
  const root = tab.app.issue;
  const detail = root.issueDetail;
  vi.spyOn(detail.activity, "fetchActivities").mockResolvedValue([]);
  const response = <T>(value: T) => (refuse ? Promise.reject(new Error("resource refused")) : Promise.resolve(value));
  if (kind === "createLink" || kind === "removeLink") {
    if (kind === "removeLink") {
      const read = await requestedIssue(tab.nerve, () => detail.link.fetchLinks("ws", "A", "x"), [
        "GET",
        "/api/v0/issues/x/links",
      ]);
      read.call.answer(json(200, { data: [issueLinkOf("link")] }));
      await read.promise;
    }
    tab.nerve.respond = (call) => {
      if (call.method === "POST" && call.path === "/api/v0/issues/x/links")
        call.answer(refuse ? problem(403, "forbidden") : json(201, issueLinkOf("link")));
      if (call.method === "DELETE" && call.path === "/api/v0/issue-links/link")
        call.answer(refuse ? problem(403, "forbidden") : noContent());
    };
    return () =>
      kind === "createLink"
        ? detail.link.createLink("ws", "A", "x", { url: "https://example.test/", title: "link" })
        : detail.link.removeLink("ws", "A", "x", "link");
  }
  if (kind === "createSubIssues") {
    tab.nerve.respond = (call) => {
      if (call.method === "POST" && call.path === "/api/v0/issues/x/sub-issues")
        call.answer(
          refuse ? problem(403, "forbidden") : json(200, { data: [{ ...issueOf("new-child"), parent_id: "x" }] })
        );
      if (call.method === "GET" && call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
    };
    return () => detail.subIssues.createSubIssues("ws", "A", "x", ["new-child"]);
  }
  if (kind === "removeSubIssue" || kind === "deleteSubIssue") {
    accept({ ...issueOf("child"), parent_id: "x" });
    tab.nerve.respond = (call) => {
      if (call.method === "GET" && call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
    };
    return () =>
      kind === "removeSubIssue"
        ? detail.subIssues.removeSubIssue("ws", "A", "x", "child")
        : detail.subIssues.deleteSubIssue("ws", "A", "x", "child");
  }
  vi.spyOn(root.intakeApi, "triage").mockImplementation(() =>
    response({ ...issueDetailOf("x"), intake: { status: "accepted", snoozed_till: null, duplicate_to_id: null } })
  );
  return () => root.writes.triageIntake("x", { status: "accepted" }, root.scope("ws", "A"));
}

it.each(resources)("resource %s success takes new evidence after a pre-write GET", async (kind) => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5, sub_issues_count: 5 });
  const operateResource = await resourceOperation(kind);
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const write = track(operateResource());
  await vi.advanceTimersByTimeAsync(10);
  if (kind === "removeSubIssue" || kind === "deleteSubIssue") {
    const call = tab.nerve.to("/api/v0/issues/child")[0]!;
    call.answer(kind === "deleteSubIssue" ? noContent() : json(200, { ...issueDetailOf("child"), parent_id: null }));
    await vi.advanceTimersByTimeAsync(10);
  }
  const reads = tab.nerve.to("/api/v0/issues/x");
  expect(reads).toHaveLength(2);
  old.call.answer(json(200, { ...issueDetailOf("x"), name: "before", link_count: 5, sub_issues_count: 5 }));
  await old.promise;
  expect(root.issues.getIssueById("x")?.name, "the read sent before the write is not taken").toBe("x");
  reads[1]!.answer(json(200, { ...issueDetailOf("x"), link_count: 6, sub_issues_count: 6, updated_at: version(2) }));
  await until(() => write.settled, "resource confirmation");
  expect(write.error).toBeUndefined();
  expect(root.issues.getIssueById("x")).toMatchObject({ link_count: 6, sub_issues_count: 6, updated_at: version(2) });
});

it.each(resources)("resource %s rejection does not start post-write evidence", async (kind) => {
  accept(issueDetailOf("x"));
  const operateResource = await resourceOperation(kind, true);
  const write = track(operateResource());
  await vi.advanceTimersByTimeAsync(10);
  if (kind === "removeSubIssue" || kind === "deleteSubIssue")
    tab.nerve.to("/api/v0/issues/child")[0]!.answer(problem(403, "forbidden"));
  await until(() => write.settled, "resource rejection");
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(0);
  expect(tab.app.issue.issues.getIssueById("x")).toEqual(issueDetailOf("x"));
});

it.each(resources)("retirement during %s post-write evidence stops legacy followups", async (kind) => {
  accept(issueDetailOf("x"));
  const operateResource = await resourceOperation(kind);
  const write = track(operateResource());
  await vi.advanceTimersByTimeAsync(10);
  if (kind === "removeSubIssue" || kind === "deleteSubIssue")
    tab.nerve
      .to("/api/v0/issues/child")[0]!
      .answer(kind === "deleteSubIssue" ? noContent() : json(200, issueDetailOf("child")));
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "post-write GET");
  const activity = tab.app.issue.issueDetail.activity.fetchActivities;
  tab.app.issue.retire();
  tab.nerve.calls.at(-1)!.answer(json(200, issueDetailOf("x")));
  await until(() => write.settled, "retired resource");
  expect(activity).not.toHaveBeenCalled();
  expect(write.error).toBeInstanceOf(SessionChangedError);
});

it.each(
  (["createLink", "removeLink"] as const).flatMap((kind) =>
    (["permission", "superseded", "missing"] as const).map((outcome) => ({ kind, outcome }))
  )
)("legacy $kind $outcome invalid evidence stops activity while retaining write success", async ({ kind, outcome }) => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const operateResource = await resourceOperation(kind);
  const write = track(operateResource());
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "resource evidence");
  const evidence = tab.nerve.to("/api/v0/issues/x")[0]!;
  if (outcome === "permission")
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  const replacement =
    outcome === "superseded"
      ? await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x", { afterWrite: true }), [
          "GET",
          "/api/v0/issues/x",
        ])
      : undefined;
  evidence.answer(outcome === "missing" ? problem(404, "missing") : json(200, issueDetailOf("x")));
  await until(() => write.settled, "invalid evidence completes");
  if (replacement) {
    replacement.call.answer(json(200, { ...issueDetailOf("x"), link_count: 6, updated_at: version(2) }));
    await replacement.promise;
  }
  expect(root.active).toBe(true);
  if (outcome === "permission") expect(write.error).toBeInstanceOf(SessionChangedError);
  else expect(write.error).toBeUndefined();
  expect(root.issueDetail.activity.fetchActivities).not.toHaveBeenCalled();
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(outcome === "superseded" ? 2 : 1);
  expect(root.issueDetail.link.getLinksByIssueId("x")).toEqual(
    outcome === "permission" ? undefined : kind === "createLink" ? ["link"] : []
  );
});

it.each([false, true])(
  "R32 link publication retains ordered IDs after repeated success; initially loaded=%s",
  async (loaded) => {
    accept(issueDetailOf("x"));
    const root = tab.app.issue;
    const operateResource = await resourceOperation("createLink");
    if (loaded) {
      const reading = await requestedIssue(tab.nerve, () => root.issueDetail.link.fetchLinks("ws", "A", "x"), [
        "GET",
        "/api/v0/issues/x/links",
      ]);
      reading.call.answer(json(200, { data: [issueLinkOf("old")] }));
      await reading.promise;
    }
    let creates = 0;
    tab.nerve.respond = (call) => {
      if (call.method !== "POST" || call.path !== "/api/v0/issues/x/links") return;
      const id = ["one", "two"][creates++];
      call.answer(id ? json(201, { ...issueLinkOf(id), title: id }) : problem(403, "forbidden"));
    };
    const expected = loaded ? ["old"] : [];
    for (const [i, id] of ["one", "two"].entries()) {
      const write = track(operateResource());
      // oxlint-disable-next-line no-await-in-loop
      await until(() => tab.nerve.to("/api/v0/issues/x").length === i + 1, "native link count read");
      const countRead = tab.nerve.to("/api/v0/issues/x")[i]!;
      countRead.answer(json(200, { ...issueDetailOf("x"), link_count: i + 1, updated_at: version(i + 1) }));
      // oxlint-disable-next-line no-await-in-loop
      await until(() => write.settled, "confirmed native link");
      expected.push(id);
      expect(write.value).toMatchObject({ id, title: id });
      expect(root.issueDetail.link.getLinksByIssueId("x")).toEqual(expected);
      expect(root.issueDetail.link.getLinkById("x", id)).toMatchObject({ id, title: id });
    }
    const at = tab.nerve.calls.length;
    await expect(operateResource()).rejects.toMatchObject({ status: 403 });
    expect(root.issueDetail.link.getLinksByIssueId("x")).toEqual(expected);
    expect(root.issueDetail.link.getLinkById("x", "one")).toBeDefined();
    expect(root.issueDetail.link.getLinkById("x", "two")).toBeDefined();
    expect(tab.nerve.calls).toHaveLength(at + 1);
    expect(creates).toBe(3);
  }
);
