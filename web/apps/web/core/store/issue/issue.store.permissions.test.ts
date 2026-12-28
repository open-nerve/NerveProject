/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the stores keep and take of a work item as the user loses its project and gets it back, with reads and writes
// out meanwhile.
import { expect, it, vi } from "vitest";
import { autorun } from "mobx";
import { issueDetailOf, issueOf, issuePageOf, requestedIssue } from "./fake-issues";
import { wholeView } from "./fake-issue-tab";
import { json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { loadProject, loadProjects } from "@/store/project/fake-projects";
import { tab, version, accept } from "./fake-moved-issue";

it.each([200, 403, 404, 500])(
  "R06 authoritative retry after permission recovery does not join old in-flight GET (%s)",
  async (status) => {
    await loadProject(tab.nerve, tab.app.projectRoot.project, tab.project);
    accept(issueOf("x"));
    const old = await requestedIssue(tab.nerve, () => tab.app.issue.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    const before = tab.nerve.calls.length;
    const fresh = track(tab.app.issue.issues.refreshAuthoritative("x"));
    await vi.advanceTimersByTimeAsync(20);
    expect.soft(tab.nerve.calls.length).toBe(before + 1);
    if (tab.nerve.calls.length > before) {
      tab.nerve.calls.at(-1)!.answer(json(200, { ...issueDetailOf("x"), name: "fresh" }));
      await until(() => fresh.settled, "fresh verification");
    }
    old.call.answer(status === 200 ? json(200, { ...issueDetailOf("x"), name: "old" }) : problem(status, "refused"));
    await old.promise;
    expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  }
);

it("a fresh list row after permission recovery does not reveal an old detail description", async () => {
  accept(issueDetailOf("x"));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  accept(issueOf("x"));
  expect(tab.app.issue.issues.getIssueById("x")?.id).toBe("x");
  expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
});

it("a confirmed create sent under restored permission becomes visible", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const create = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.createIssue(
        { workspaceSlug: "ws", workspaceID: tab.workspace.id, projectID: "A" },
        { name: "new" }
      ),
    ["POST", "/api/v0/projects/A/issues"]
  );
  create.call.answer(json(201, issueDetailOf("new")));
  await create.promise;
  expect(tab.app.issue.issues.getIssueById("new")?.id).toBe("new");
});

it("an old in-flight write does not gain fresh permission proof, while a new confirmed update does", async () => {
  accept(issueOf("x"));
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  old.call.answer(json(200, { ...issueDetailOf("x"), name: "old-write", updated_at: version(2) }));
  await old.promise;
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  accept({ ...issueOf("x"), updated_at: version(2) });
  const fresh = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "fresh-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  fresh.call.answer(json(200, { ...issueDetailOf("x"), name: "fresh-write", updated_at: version(3) }));
  await fresh.promise;
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh-write");
});

it("does not start an authoritative read while the known issue's project is unavailable", async () => {
  accept(issueOf("x"));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  const before = tab.nerve.calls.length;
  const read = track(tab.app.issue.issues.refreshAuthoritative("x"));
  await vi.advanceTimersByTimeAsync(20);
  expect.soft(tab.nerve.calls).toHaveLength(before);
  expect.soft(read.settled).toBe(true);
  if (tab.nerve.calls.length > before) tab.nerve.calls.at(-1)!.answer(problem(403, "forbidden"));
});

it.each([
  { page: "of no project", projectId: undefined },
  { page: "of another project", projectId: "unknown" },
])("reads a work item not held on a page $page, and has it only if its own project is the user's", async (one) => {
  tab.app.router.setQuery({ workspaceSlug: "ws", projectId: one.projectId });
  const { issues } = tab.app.issue;
  for (const [id, project, isHis] of [
    ["mine", "A", true],
    ["theirs", "elsewhere", false],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- One after the other.
    const read = await requestedIssue(tab.nerve, () => issues.refreshAuthoritative(id), [
      "GET",
      `/api/v0/issues/${id}`,
    ]);
    read.call.answer(json(200, issueDetailOf(id, project)));
    // oxlint-disable-next-line no-await-in-loop
    expect((await read.promise)?.id).toBe(isHis ? id : undefined);
    expect(issues.getIssueById(id)?.id).toBe(isHis ? id : undefined);
  }
});

it("a verification queued before observed permission ABA does not issue a duplicate after recovery", async () => {
  accept(issueOf("x"));
  const old = track(tab.app.issue.issues.refreshAuthoritative("x"));
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }));
  const fresh = track(tab.app.issue.issues.refreshAuthoritative("x"));
  await vi.advanceTimersByTimeAsync(20);
  const reads = tab.nerve.to("/api/v0/issues/x");
  expect.soft(reads).toHaveLength(1);
  for (const read of reads) read.answer(json(200, issueDetailOf("x")));
  await until(() => old.settled && fresh.settled, "both verifications");
  expect(tab.app.issue.issues.getIssueDetailById("x")?.id).toBe("x");
});

it.each([false, true])(
  "old write after a recovered read keeps proof bound to the selected value (older=%s)",
  async (older) => {
    accept(issueOf("x"));
    const old = await requestedIssue(
      tab.nerve,
      () =>
        tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
      ["PATCH", "/api/v0/issues/x"]
    );
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    const fresh = await requestedIssue(
      tab.nerve,
      () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
      ["GET", "/api/v0/projects/A/issues"]
    );
    fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(older ? 2 : 1) }])));
    await fresh.promise;
    expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
    const observed: (string | undefined)[] = [];
    const dispose = autorun(() => observed.push(tab.app.issue.issues.getIssueDetailById("x")?.description_html));
    old.call.answer(
      json(200, {
        ...issueDetailOf("x"),
        name: "old-write",
        updated_at: version(1),
        description_html: "<p>old permission detail</p>",
      })
    );
    try {
      await old.promise;
      expect(observed).not.toContain("<p>old permission detail</p>");
    } finally {
      dispose();
    }
    expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
    expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  }
);

it.each([1, 2, 3])("retains the recovered whole and its usable list after an old write (version=%s)", async (n) => {
  accept(issueOf("x"));
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  const projectList = tab.app.issue.projectIssues;
  old.call.answer(
    json(200, { ...issueDetailOf("x"), name: "old-write", updated_at: version(n), description_html: "old detail" })
  );
  await old.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect.soft(projectList.getIssueIds()).toEqual(["x"]);
  expect.soft(projectList.total).toBe(1);
  expect.soft(projectList.getPaginationData()?.rows.map((row) => row.id)).toEqual(["x"]);
  expect.soft(projectList.getPaginationData()?.stale).toBe(false);
  expect.soft(projectList.currentList!.error).toBeUndefined();
  expect.soft(projectList.currentList!.verifying).toBe(false);
  const before = tab.nerve.calls.length;
  await wholeView(projectList.currentList!).refreshStale();
  await vi.advanceTimersByTimeAsync(100);
  expect.soft(tab.nerve.calls).toHaveLength(before);
  expect.soft(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  const current = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue(
        "x",
        () => ({ name: "current-write" }),
        undefined,
        tab.app.issue.scope("ws", "A")
      ),
    ["PATCH", "/api/v0/issues/x"]
  );
  current.call.answer(
    json(200, {
      ...issueDetailOf("x"),
      name: "current-write",
      updated_at: version(4),
      description_html: "current detail",
    })
  );
  await current.promise;
  expect(tab.app.issue.issues.getIssueDetailById("x")?.description_html).toBe("current detail");
});

it("a current whole replaces an unproved newer stale write when the old write arrives first", async () => {
  accept({ ...issueOf("x"), updated_at: version(3) });
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  old.call.answer(
    json(200, { ...issueDetailOf("x"), name: "old-write", updated_at: version(3), description_html: "old detail" })
  );
  await old.promise;
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect.soft(tab.app.issue.projectIssues.getIssueIds()).toEqual(["x"]);
  expect.soft(tab.app.issue.projectIssues.total).toBe(1);
  expect.soft(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
});

it("an old write cannot move a recovered list using unproved membership fields", async () => {
  accept(issueOf("x"));
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  old.call.answer(json(200, { ...issueDetailOf("x"), updated_at: version(3), archived_at: "2026-10-29T00:00:00Z" }));
  await old.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.projectIssues.getIssueIds()).toEqual(["x"]);
  expect.soft(tab.app.issue.projectIssues.total).toBe(1);
});

it.each([false, true])("rechecks write permission after waiting for list directories (reject=%s)", async (reject) => {
  const first = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  first.call.answer(json(200, issuePageOf([issueOf("x")])));
  await first.promise;
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  let release!: () => void;
  const waiting = new Promise<void>((resolve, fail) => {
    release = () => (reject ? fail(new Error("directory refused")) : resolve());
  });
  const prepare = vi
    .spyOn(tab.app.issue.projectIssues.currentList!, "prepareCatalog")
    .mockImplementationOnce(() => waiting);
  old.call.answer(json(200, { ...issueDetailOf("x"), archived_at: "2026-10-29T00:00:00Z", updated_at: version(3) }));
  await until(() => prepare.mock.calls.length > 0, "write waiting for directory");
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  release();
  await old.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.projectIssues.getIssueIds()).toEqual(["x"]);
  expect.soft(tab.app.issue.projectIssues.total).toBe(1);
  expect.soft(tab.app.issue.projectIssues.currentList!.error).toBeUndefined();
});
