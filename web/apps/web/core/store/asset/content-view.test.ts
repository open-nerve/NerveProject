/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IntakeStatus, IssueIntake, Project } from "@nerve/api-client";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { loadProject, loadProjects, projectOf } from "@/store/project/fake-projects";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { avatarTarget, contentAssetTab } from "./fake-assets";

const close: (() => void)[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  close.splice(0).forEach((dispose) => dispose());
});
async function fixture() {
  const tab = await contentAssetTab();
  close.push(() => tab.app.dispose());
  return tab;
}

it("permits a member's issue writes without imposing project cover administration", async () => {
  const tab = await fixture();
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 15 }]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 15 }]);
  await tab.readIssue();
  const view = tab.app.asset.openContent(tab.hosts.issue);
  expect(view.current).toBe(true);
  expect(view.canWrite("attachment")).toBe(true);
  expect(view.canWrite("description")).toBe(true);
});

it("a guest can comment on a loaded issue and edit their own comment but cannot edit the issue", async () => {
  const tab = await fixture();
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 5 }]);
  await tab.readIssue();
  await tab.readComments();
  const issue = tab.app.asset.openContent(tab.hosts.issue);
  expect(issue.current).toBe(true);
  expect(issue.canWrite("attachment")).toBe(false);
  expect(tab.app.asset.openContent(tab.hosts.new_comment).canWrite("attachment")).toBe(true);
  expect(tab.app.asset.openContent(tab.hosts.comment).canWrite("description")).toBe(true);
  expect(tab.app.asset.openContent(tab.hosts.draft).current).toBe(false);
});

it("only an admin of the project takes a file off another author's comment", async () => {
  const tab = await fixture();
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 15 }]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 15 }]);
  await tab.readIssue();
  await tab.readComments([{ ...tab.comment, actor_id: "someone-else" }]);
  const view = tab.app.asset.openContent(tab.hosts.comment);
  expect([view.current, view.canRemoveAttachment()]).toEqual([true, false]);
});

it("administration does not allow adding files to another author's comment", async () => {
  const tab = await fixture();
  await tab.readComments([{ ...tab.comment, actor_id: "someone-else" }]);
  const view = tab.app.asset.openContent(tab.hosts.comment);
  expect(view.current).toBe(true);
  expect(view.canWrite("attachment")).toBe(false);
  expect(view.canWrite("description")).toBe(false);
  expect(view.canRemoveAttachment()).toBe(true);
});

it.each(["issue", "project"])("keeps an archived %s readable but without content writes", async (kind) => {
  const tab = await fixture();
  if (kind === "issue")
    await tab.readIssue({ ...tab.issue, archived_at: "2026-11-05T00:00:00Z", updated_at: "2026-11-05T00:00:00Z" });
  else
    await loadProject(tab.nerve, tab.app.projectRoot.project, {
      ...tab.project,
      archived_at: "2026-11-05T00:00:00Z",
      updated_at: "2026-11-05T00:00:00Z",
    });
  const view = tab.app.asset.openContent(tab.hosts.issue);
  expect(view.current).toBe(true);
  expect(view.canWrite("description")).toBe(false);
  expect(tab.app.asset.openContent(tab.hosts.new_comment).canWrite("attachment")).toBe(false);
});

it("private drafts do not require project membership, including null and archived projects", async () => {
  const tab = await fixture();
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 15 }]);
  await loadProject(tab.nerve, tab.app.projectRoot.project, {
    ...tab.project,
    member_role: null,
    archived_at: "2026-11-05T00:00:00Z",
  });
  await tab.readDrafts();
  expect(tab.app.asset.openContent(tab.hosts.draft).canWrite("attachment")).toBe(true);
  await tab.readDrafts([{ ...tab.draft, project_id: tab.project.id, updated_at: "2026-11-05T00:00:01Z" }]);
  expect(tab.app.asset.openContent({ ...tab.hosts.draft, projectID: tab.project.id }).canWrite("description")).toBe(
    true
  );
});

it("project visibility alone cannot authorize an old issue detail", async () => {
  const tab = await fixture();
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: null }]);
  const view = tab.app.asset.openContent(tab.hosts.issue);
  expect(view.current).toBe(false);
  expect(view.signal.aborted).toBe(true);
  expect(() => tab.app.asset.createContentUpload(view, "attachment")).toThrow(SessionChangedError);
});

it.each(["issue", "comment", "draft"] as const)(
  "an unread $kind host has no capability and cannot later revive",
  async (kind) => {
    const tab = await fixture();
    const host =
      kind === "issue"
        ? { ...tab.hosts.issue, issueID: "missing" }
        : kind === "comment"
          ? { ...tab.hosts.comment, commentID: "missing" }
          : { ...tab.hosts.draft, draftID: "missing" };
    const view = tab.app.asset.openContent(host);
    expect(view.current).toBe(false);
    expect(() => tab.app.asset.createContentUpload(view, "attachment")).toThrow(SessionChangedError);
    expect(tab.nerve.calls).toHaveLength(0);
    if (kind === "issue") await tab.readIssue({ ...tab.issue, id: "missing" });
    if (kind === "comment") await tab.readComments([{ ...tab.comment, id: "missing" }]);
    if (kind === "draft") await tab.readDrafts([{ ...tab.draft, id: "missing" }]);
    expect(view.current).toBe(false);
    expect(tab.app.asset.openContent(host).current).toBe(true);
  }
);

it("rejects caller-supplied parent mismatches without extra owner reads", async () => {
  const tab = await fixture();
  for (const host of [
    { ...tab.hosts.issue, projectID: "other-project" },
    { ...tab.hosts.issue, workspaceID: "other-workspace" },
    { ...tab.hosts.comment, issueID: "other-issue" },
    { ...tab.hosts.draft, projectID: "A" },
  ])
    expect(tab.app.asset.openContent(host).current).toBe(false);
  expect(tab.nerve.calls).toHaveLength(0);
});

it("retires a comment view on confirmed owner absence, even when the same ID returns", async () => {
  const tab = await fixture();
  const view = tab.app.asset.openContent(tab.hosts.comment);
  expect(view.current).toBe(true);
  await tab.readComments([]);
  expect(view.signal.aborted).toBe(true);
  await tab.readComments();
  expect(view.current).toBe(false);
  expect(tab.app.asset.openContent(tab.hosts.comment).current).toBe(true);
});

it("retires draft A-to-B-to-A views without requiring a project role", async () => {
  const tab = await fixture();
  const view = tab.app.asset.openContent(tab.hosts.draft);
  await tab.readDrafts([{ ...tab.draft, project_id: "A", updated_at: "2026-11-05T00:00:01Z" }]);
  expect(view.signal.aborted).toBe(true);
  await tab.readDrafts([{ ...tab.draft, updated_at: "2026-11-05T00:00:02Z" }]);
  expect(view.current).toBe(false);
  expect(tab.app.asset.openContent(tab.hosts.draft).current).toBe(true);
});

it("leaves the content of a draft, as of another project's work item, when a project goes; a draft's ends with the role in the workspace", async () => {
  const tab = await fixture();
  const peer = projectOf("peer", tab.workspace.id);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project, peer]);
  await tab.readIssue();
  await tab.readDrafts();
  const issueView = tab.app.asset.openContent(tab.hosts.issue);
  const draftView = tab.app.asset.openContent(tab.hosts.draft);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  expect([issueView.current, draftView.current]).toEqual([true, true]);
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]);
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]);
  await tab.readDrafts();
  expect([draftView.current, draftView.signal.aborted]).toEqual([false, true]);
  expect(tab.app.asset.openContent(tab.hosts.draft).current).toBe(true);
});

it("ignores another workspace's membership change", async () => {
  const tab = await fixture();
  const other = workspaceOf("other");
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, other]);
  const views = Object.values(tab.hosts).map((host) => tab.app.asset.openContent(host));
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, { ...other, role: 5 }]);
  expect(views.map((view) => view.current)).toEqual([true, true, true, true]);
});

it("does not lend a different root's view to the current upload service", async () => {
  const first = await fixture();
  const view = first.app.asset.openContent(first.hosts.issue);
  const second = await fixture();
  expect(() => second.app.asset.createContentUpload(view, "attachment")).toThrow(SessionChangedError);
  expect(second.nerve.calls).toHaveLength(0);
});

it("freezes the host identity and retires every view on root disposal", async () => {
  const tab = await fixture();
  const input = { ...tab.hosts.issue };
  const view = tab.app.asset.openContent(input);
  input.issueID = "another";
  expect(view.host).toMatchObject({ issueID: "issue-1" });
  tab.app.dispose();
  expect(view.current).toBe(false);
  expect(view.signal.aborted).toBe(true);
});

// A work item held in its project's intake (P5b spec 2.2, R9): its issue host is written by the intake's rule, the one
// predicate the intake detail reads (intakeEditableBy), for an image of its description and an attachment alike; once
// accepted, or never submitted (intake null), by the project's roles as before. The comment hosts keep their own rule,
// and removing an attachment follows canWrite. The caller is u-actor; the project's intake is on unless said. A caller
// without a role in the project holds no work item of it to write (nerve's read is a member's).
const INTAKE_AT = "2026-11-05T00:00:00Z";
const ROLES = { admin: 20, member: 15, guest: 5 } as const;
/** The tab holding issue-1 as its detail, in the intake as intake says, submitted by creator, the caller's role as who. */
async function heldInIntake(
  who: keyof typeof ROLES,
  intake: IssueIntake | null,
  creator = "u-other",
  project: Partial<Project> = {}
) {
  const tab = await fixture();
  const role = ROLES[who];
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role }]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...tab.project, intake_view: true, member_role: role, ...project },
  ]);
  await tab.readIssue({ ...tab.issue, intake, created_by_id: creator, updated_at: INTAKE_AT });
  return tab;
}
const intakeOf = (status: IntakeStatus, snoozedTill: string | null = null): IssueIntake => ({
  status,
  snoozed_till: snoozedTill,
  duplicate_to_id: null,
});
/** What the issue host, current, may write: an image of the description, an attachment. */
const writes = (tab: Awaited<ReturnType<typeof fixture>>) => {
  const view = tab.app.asset.openContent(tab.hosts.issue);
  expect(view.current).toBe(true);
  return [view.canWrite("description"), view.canWrite("attachment")];
};
/** Whether the issue host may remove an attachment. */
const removes = (tab: Awaited<ReturnType<typeof fixture>>) =>
  tab.app.asset.openContent(tab.hosts.issue).canRemoveAttachment();

it.each([
  { who: "admin", status: "pending", writes: true },
  { who: "admin", status: "snoozed", writes: true },
  { who: "member", mine: true, status: "pending", writes: true },
  { who: "member", mine: true, status: "snoozed", writes: true },
  { who: "guest", mine: true, status: "pending", writes: true },
  { who: "guest", mine: true, status: "snoozed", writes: true },
  { who: "member", status: "pending", writes: false },
  { who: "guest", status: "pending", writes: false },
  { who: "admin", status: "declined", writes: false },
  { who: "admin", status: "duplicate", writes: false },
  { who: "member", mine: true, status: "declined", writes: false },
] as const)("an issue in the intake, $status, takes the files of the $who (his: $mine): $writes", async (cell) => {
  const tab = await heldInIntake(
    cell.who,
    intakeOf(cell.status, cell.status === "snoozed" ? "2099-01-01T00:00:00Z" : null),
    "mine" in cell ? "u-actor" : "u-other"
  );
  expect(writes(tab)).toEqual([cell.writes, cell.writes]);
});

it("an issue in the intake takes no files while the intake is off or the project archived, an admin's neither", async () => {
  const off = await heldInIntake("admin", intakeOf("pending"), "u-actor", { intake_view: false });
  expect(writes(off)).toEqual([false, false]);
  const archived = await heldInIntake("admin", intakeOf("pending"), "u-actor");
  await loadProject(archived.nerve, archived.app.projectRoot.project, {
    ...archived.project,
    intake_view: true,
    archived_at: INTAKE_AT,
    updated_at: INTAKE_AT,
  });
  expect(writes(archived)).toEqual([false, false]);
});

it("an issue snoozed as stored takes its submitter's files once its time has come, as nerve's CheckOpen reads it", async () => {
  const tab = await heldInIntake("member", intakeOf("snoozed", "2026-11-01T00:00:00Z"), "u-actor");
  expect(writes(tab)).toEqual([true, true]);
});

it("an accepted issue, or one never submitted, takes files by the project's roles as before", async () => {
  expect(writes(await heldInIntake("member", intakeOf("accepted")))).toEqual([true, true]);
  expect(writes(await heldInIntake("guest", intakeOf("accepted"), "u-actor"))).toEqual([false, false]);
  expect(writes(await heldInIntake("member", null))).toEqual([true, true]);
  expect(writes(await heldInIntake("guest", null, "u-actor"))).toEqual([false, false]);
});

it("the comment hosts of an issue declined in the intake keep their own rule", async () => {
  const tab = await heldInIntake("member", intakeOf("declined"));
  await tab.readComments();
  expect(tab.app.asset.openContent(tab.hosts.new_comment).canWrite("attachment")).toBe(true);
  expect(tab.app.asset.openContent(tab.hosts.comment).canWrite("description")).toBe(true);
  expect(tab.app.asset.openContent(tab.hosts.comment).canWrite("attachment")).toBe(true);
});

it("removing an attachment follows canWrite: an admin removes none of an issue declined in the intake", async () => {
  expect(removes(await heldInIntake("admin", intakeOf("pending")))).toBe(true);
  expect(removes(await heldInIntake("admin", intakeOf("declined")))).toBe(false);
});

it("nothing of the files is opened, read or sent once the session is over", async () => {
  const tab = await fixture();
  const { asset } = tab.app;
  const view = asset.openContent(tab.hosts.issue);
  tab.app.dispose();
  for (const open of [
    () => asset.openContent(tab.hosts.issue),
    () => asset.createUpload(avatarTarget),
    () => asset.createContentUpload(view, "attachment"),
    () => asset.attachments(view),
  ])
    expect(open).toThrow(SessionChangedError);
  for (const send of [
    asset.inspect(view, "image", "description"),
    asset.duplicateImage(view, "image", new AbortController().signal),
  ])
    // oxlint-disable-next-line no-await-in-loop -- each is refused at once
    await expect(send).rejects.toBeInstanceOf(SessionChangedError);
  expect(tab.nerve.calls).toHaveLength(0);
});

it("a role that changes cuts off at once what is under way for the work item", async () => {
  const tab = await fixture();
  const view = tab.app.asset.openContent(tab.hosts.issue);
  expect([view.current, view.signal.aborted]).toEqual([true, false]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 15 }]);
  expect([view.current, view.signal.aborted]).toEqual([false, true]);
});
