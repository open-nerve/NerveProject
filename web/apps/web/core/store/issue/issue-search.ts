/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { IssueSearchQuery } from "@/services/issue/issue-search.service";
import { DetailResource } from "./issue-details/resource";
import type { IssueReadToken, IssueRootStore } from "./root.store";

/**
 * One search of a workspace's work items (IssueRootStore.search), for as long as what asked for it shows its answer: the
 * ids found alone, as the entities and the permission generations belong to the session's issue root.
 */
export class IssueSearch {
  /** What the last read was made under: a choice among its ids is sent only while it holds. */
  proof?: IssueReadToken;
  private readonly found: DetailResource<readonly string[]>;
  constructor(
    private readonly root: IssueRootStore,
    private readonly workspace: { id: string; slug: string },
    private readonly query: IssueSearchQuery
  ) {
    this.found = new DetailResource(root, {
      workspaceID: workspace.id,
      projectIDs: query.project_id ? [query.project_id] : [],
      bringsIssues: true,
    });
  }
  get ids(): readonly string[] | undefined {
    return this.found.value;
  }
  get loading(): boolean {
    return this.found.loading;
  }
  get error(): unknown {
    return this.found.error;
  }
  /** Asks nerve; never rejects, as error says why it could not. */
  async read(): Promise<void> {
    const { root, workspace, query } = this;
    try {
      await this.found.fetch(
        async (read) => {
          this.proof = read.token;
          const answer = await root.searchApi.search(workspace.slug, query);
          const projects = [...new Set(answer.data.map((issue) => issue.project_id))];
          const current = () => {
            // The empty-project watermark also covers a workspace search while its projects were unknown.
            if (!read.isCurrent() || !read.isCurrent(projects)) throw new SessionChangedError();
          };
          current();
          if (
            answer.data.some(
              (issue) =>
                issue.workspace_id !== workspace.id ||
                (query.project_id !== undefined && issue.project_id !== query.project_id)
            )
          )
            throw new Error("Issue search returned a foreign scope");
          const directory = root.rootStore.projectRoot.project;
          await Promise.all(
            projects.map(async (id) => {
              current();
              if (!directory.getProjectById(id)) await directory.fetchProject(id);
              current();
              if (directory.getProjectById(id)?.workspace_id !== workspace.id) throw new SessionChangedError();
              root.assertProjectReadable(workspace.slug, id);
              const states = root.rootStore.state;
              if (states.getProjectStates(id) === undefined) await states.fetchProjectStates(id);
              current();
            })
          );
          current();
          if (answer.data.some((issue) => !root.canSeeIssue(issue))) throw new SessionChangedError();
          root.acceptListIssues(answer.data, read.token);
          return [...new Set(answer.data.map((issue) => issue.id))].filter((id) => !!root.issues.getIssueById(id));
        },
        (ids) =>
          ids.flatMap((id) => {
            const issue = root.issues.getIssueById(id);
            return issue ? [issue.project_id] : [];
          })
      );
    } catch {
      // the resource holds the error
    }
  }
  dispose(): void {
    this.found.dispose();
  }
}
