/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, reaction, runInAction } from "mobx";
import { EUserPermissions } from "@nerve/constants";
import type { RootStore } from "@/store/root.store";
import type { DetailRegistration } from "@/store/issue/issue-details/resource";
import { inIntake, intakeEditableBy } from "@/lib/intake/status";
export type ContentHost =
  | { kind: "issue" | "new_comment"; workspaceID: string; projectID: string; issueID: string }
  | { kind: "comment"; workspaceID: string; projectID: string; issueID: string; commentID: string }
  | { kind: "draft"; workspaceID: string; projectID: string | null; draftID: string };
export type ContentUse = "attachment" | "description";
/** Identity comes from canonical owners; permission generations belong only to IssueRootStore. */
export class ContentView implements DetailRegistration {
  private readonly controller = new AbortController();
  private ended = false;
  private readonly permission: number;
  private readonly actor: string | undefined;
  private readonly unregister: () => void;
  private readonly stopOwner: () => void;
  readonly host: Readonly<ContentHost>;
  constructor(
    private readonly root: RootStore,
    host: ContentHost
  ) {
    this.host = Object.freeze({ ...host });
    this.permission = root.issue.permissionReads.capture();
    this.actor = root.issue.currentUserId;
    makeObservable<ContentView, "ended">(this, { ended: observable });
    this.unregister = root.issue.registerResource(this);
    this.stopOwner = reaction(
      () => this.ownerMatches(),
      (matches) => {
        if (!matches) this.dispose();
      }
    );
    if (!this.current) this.dispose();
  }
  get signal() {
    return this.controller.signal;
  }
  get current(): boolean {
    if (this.ended || !this.root.issue.active || !this.ownerMatches()) return false;
    const { workspaceID, projectID, kind } = this.host;
    return kind === "draft"
      ? this.root.issue.permissionReads.currentWorkspace(this.permission, workspaceID)
      : this.root.issue.permissionReads.current(this.permission, workspaceID, [projectID], true);
  }
  private workspace() {
    return this.root.workspaceRoot.workspaces?.find((row) => row.id === this.host.workspaceID);
  }
  private ownerMatches(): boolean {
    const workspace = this.workspace();
    if (!workspace || !this.actor || this.root.issue.currentUserId !== this.actor) return false;
    const host = this.host;
    if (host.kind === "draft") {
      const draft = this.root.issue.workspaceDraftIssues.getIssueById(host.draftID, workspace.slug);
      return !!draft && draft.workspace_id === host.workspaceID && draft.project_id === host.projectID;
    }
    const issue = this.root.issue.issues.getIssueDetailById(host.issueID);
    if (!issue || issue.workspace_id !== host.workspaceID || issue.project_id !== host.projectID) return false;
    if (host.kind !== "comment") return true;
    return this.root.issue.issueDetail.comment.getCommentById(host.issueID, host.commentID)?.issue_id === host.issueID;
  }
  canWrite(_use: ContentUse): boolean {
    if (!this.current) return false;
    const host = this.host;
    if (host.kind === "draft") return true;
    const issue = this.root.issue.issues.getIssueDetailById(host.issueID);
    const project = this.root.projectRoot.project.getProjectById(host.projectID);
    if (!issue || issue.archived_at || !project || project.archived_at) return false;
    switch (host.kind) {
      case "comment":
        return (
          this.root.issue.issueDetail.comment.getCommentById(host.issueID, host.commentID)?.actor_id === this.actor
        );
      case "new_comment":
        return true;
      case "issue": {
        const role = this.projectRole(host.projectID);
        // A work item held in its project's intake takes files by the intake's rule, the intake detail's (P5b spec 2.2).
        if (inIntake(issue)) return intakeEditableBy(issue, project, role, this.actor);
        return role === EUserPermissions.MEMBER || role === EUserPermissions.ADMIN;
      }
      default:
        return host satisfies never;
    }
  }
  private projectRole(projectID: string) {
    const workspace = this.workspace();
    return workspace && this.root.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspace.slug, projectID);
  }
  canRemoveAttachment(): boolean {
    if (this.canWrite("attachment")) return true;
    const host = this.host;
    if (!this.current || host.kind !== "comment") return false;
    const issue = this.root.issue.issues.getIssueDetailById(host.issueID);
    const project = this.root.projectRoot.project.getProjectById(host.projectID);
    return (
      !!issue &&
      !issue.archived_at &&
      !!project &&
      !project.archived_at &&
      this.projectRole(host.projectID) === EUserPermissions.ADMIN
    );
  }
  affects(workspaceID: string, projectID?: string): boolean {
    return this.host.workspaceID === workspaceID && (!projectID || this.host.projectID === projectID);
  }
  invalidate(): void {
    // A private draft rests on its workspace alone, whatever changes in the project it names.
    if (!this.current) this.dispose();
  }
  dispose(): void {
    if (this.ended) return;
    runInAction(() => {
      this.ended = true;
    });
    this.stopOwner();
    this.unregister();
    this.controller.abort();
  }
}
