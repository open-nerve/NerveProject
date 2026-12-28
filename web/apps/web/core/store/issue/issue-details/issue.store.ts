/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
import type { Issue, IssueDetail } from "@nerve/api-client";
import { comparer } from "mobx";
import { computedFn } from "mobx-utils";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { IssueChange } from "@nerve/types";
import type { IssueReadToken } from "../root.store";
import { DetailResource, type DetailRead } from "./resource";
import type { IIssueDetail } from "./root.store";

export interface IIssueStore {
  fetchIssue: (workspaceSlug: string, projectId: string, issueId: string) => Promise<IssueDetail | undefined>;
  /** Gives nerve's answer: the work item as it is stored now. */
  updateIssue: (workspaceSlug: string, projectId: string, issueId: string, change: IssueChange) => Promise<IssueDetail>;
  removeIssue: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
  archiveIssue: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
  fetchIssueWithIdentifier: (workspaceSlug: string, identifier: string) => Promise<IssueDetail | undefined>;
  getIssueById: (issueId: string) => Issue | IssueDetail | undefined;
  getIssueDetailById: (issueId: string) => IssueDetail | undefined;
  getIssueIdByIdentifier: (issueIdentifier: string) => string | undefined;
  /** Whether this tab made the work item, and none since. */
  isMadeLast: (issueId: string) => boolean;
  fetchIssueCore: (workspaceSlug: string, projectId: string, issueId: string) => Promise<IssueDetail | undefined>;
}

export class IssueStore implements IIssueStore {
  /** The reads out, each with the ID it answers: IssueRootStore.issues owns the single entity. */
  private readonly reads = new Map<string, DetailResource<string>>();
  constructor(readonly rootIssueDetailStore: IIssueDetail) {}
  private get root() {
    return this.rootIssueDetailStore.rootIssueStore;
  }
  /**
   * The work item, the same object as long as it says the same: a read that found nothing new is no news of it. The one
   * the tab holds by then (root.issues.held) may be another object that says as much: do not compare the two by ===.
   */
  getIssueById = computedFn((id: string) => this.root.issues.getIssueById(id), { equals: comparer.structural });
  getIssueDetailById = computedFn((id: string) => this.root.issues.getIssueDetailById(id));
  getIssueIdByIdentifier = computedFn((identifier: string) => {
    const id = this.root.issues.getIssueIdByIdentifier(identifier);
    return id && this.root.issues.getIssueById(id) ? id : undefined;
  });
  isMadeLast = (id: string) => this.root.issues.madeLast === id;
  /**
   * The ID that the work item's own read answers, the newest out of those of the key. Its deletion here does not end the
   * read: opened again, nerve says that it is gone.
   */
  private async read(
    [workspaceID, projectIDs, key]: [workspaceID: string, projectIDs: string[], key: string],
    ...request: Parameters<DetailResource<string>["fetch"]>
  ): Promise<string> {
    const identity = JSON.stringify([workspaceID, projectIDs, key]);
    let resource = this.reads.get(identity);
    if (!resource) {
      resource = new DetailResource(this.root, { workspaceID, projectIDs, bringsIssues: true }, () =>
        this.reads.delete(identity)
      );
      this.reads.set(identity, resource);
    }
    try {
      const id = await resource.fetch(...request);
      if (!id) throw new SessionChangedError();
      return id;
    } finally {
      if (!resource.loading) resource.dispose();
    }
  }
  private async accept(issue: IssueDetail, read: DetailRead): Promise<string> {
    if (!read.isCurrent([issue.project_id])) throw new SessionChangedError();
    this.root.issues.acceptRead(issue, read.token);
    if (!this.root.issues.getIssueDetailById(issue.id)) await this.root.verification.refresh(issue.id, false);
    if (!read.isCurrent([issue.project_id])) throw new SessionChangedError();
    return issue.id;
  }
  fetchIssueCore = async (workspaceSlug: string, projectId: string, issueId: string) => {
    this.root.assertProjectReadable(workspaceSlug, projectId);
    const workspace = this.root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
    const project = this.root.rootStore.projectRoot.project.getProjectById(projectId);
    if (!workspace || project?.workspace_id !== workspace.id) throw new SessionChangedError();
    const id = await this.read([workspace.id, [projectId], issueId], async (read) => {
      const issue = await this.root.api.get(issueId);
      if (issue.id !== issueId || issue.project_id !== projectId || issue.workspace_id !== workspace.id)
        throw new SessionChangedError();
      return this.accept(issue, read);
    });
    return this.root.issues.getIssueDetailById(id);
  };
  private async loadIssueResources(workspaceSlug: string, issue: Issue, token: IssueReadToken): Promise<void> {
    const detail = this.rootIssueDetailStore;
    const { id, project_id: projectId } = issue;
    const scope = { workspaceSlug, projectID: projectId, workspaceID: issue.workspace_id };
    const current = () => this.root.assertPermitted(token, scope);
    const run = (request: () => Promise<unknown>) => {
      current();
      return request();
    };
    try {
      await Promise.all([
        run(() => detail.reaction.fetchReactions(workspaceSlug, projectId, id)),
        run(() => detail.link.fetchLinks(workspaceSlug, projectId, id)),
        ...(issue.parent_id ? [run(() => this.fetchIssueCore(workspaceSlug, projectId, issue.parent_id!))] : []),
      ]);
      current();
      await Promise.all([
        run(() => detail.activity.fetchActivities(workspaceSlug, projectId, id)),
        run(() => detail.comment.fetchComments(workspaceSlug, projectId, id)),
        run(() => detail.subIssues.fetchSubIssues(workspaceSlug, projectId, id)),
        run(() => detail.relation.fetchRelations(workspaceSlug, projectId, id)),
        run(() => this.root.rootStore.state.fetchProjectStates(projectId)),
      ]);
    } catch (error) {
      current();
      throw error;
    }
    current();
  }
  fetchIssue = async (workspaceSlug: string, projectId: string, issueId: string) => {
    const token = this.root.captureRead();
    const issue = await this.fetchIssueCore(workspaceSlug, projectId, issueId);
    if (!issue) return undefined;
    await this.loadIssueResources(workspaceSlug, issue, token);
    return this.root.issues.getIssueDetailById(issueId);
  };
  fetchIssueWithIdentifier = async (workspaceSlug: string, identifier: string) => {
    this.root.assertActive();
    const workspace = this.root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
    if (!workspace) throw new SessionChangedError();
    const token = this.root.captureRead();
    const id = await this.read(
      [workspace.id, [], identifier],
      async (read) => {
        const issue = await this.root.api.getByIdentifier(workspaceSlug, identifier);
        if (issue.workspace_id !== workspace.id || !read.isCurrent([issue.project_id])) throw new SessionChangedError();
        const directory = this.root.rootStore.projectRoot.project;
        // The server parses the identifier; unknown projects then need current directory proof.
        await directory.ensureProject(workspace.id, issue.project_id);
        if (!read.isCurrent([issue.project_id])) throw new SessionChangedError();
        const project = directory.getProjectById(issue.project_id);
        if (project?.workspace_id !== workspace.id) throw new SessionChangedError();
        this.root.assertProjectReadable(workspaceSlug, project.id);
        return this.accept(issue, read);
      },
      (resourceID) => {
        const issue = this.root.issues.getIssueById(resourceID);
        return issue ? [issue.project_id] : [];
      }
    );
    const issue = this.root.issues.getIssueDetailById(id);
    if (!issue) return undefined;
    await this.loadIssueResources(workspaceSlug, issue, token);
    this.root.issues.addIssueIdentifier(identifier, id);
    return this.root.issues.getIssueDetailById(id);
  };
  updateIssue = async (workspaceSlug: string, projectId: string, issueId: string, change: IssueChange) => {
    const scope = this.root.scope(workspaceSlug, projectId);
    const token = this.root.captureRead();
    const answer = await this.root.writes.changeIssue(issueId, change, scope);
    this.root.assertPermitted(token, scope);
    return answer;
  };
  removeIssue = async (workspaceSlug: string, projectId: string, issueId: string) =>
    this.root.writes.deleteIssue(issueId, this.root.scope(workspaceSlug, projectId));
  archiveIssue = async (workspaceSlug: string, projectId: string, issueId: string) => {
    await this.root.writes.archiveIssue(issueId, this.root.scope(workspaceSlug, projectId));
  };
}
