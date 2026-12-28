/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useMemo } from "react";
import type { Issue, IssueCreate } from "@nerve/api-client";
import type { IssueChange, TListPageType } from "@nerve/types";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { Outcomes } from "@/lib/settle-each";
import type { IssueDrop } from "@/store/issue/issue-writes";
import { useIssues } from "./store/use-issues";
import { LIST_PAGES, type ListWrite } from "./list-pages";
import { isPlanningPageStoreType, PLANNING_PAGE_DOMAINS } from "./planning-page-domains";
import { usePageAddress } from "./use-page-address";
import { usePageProgressFollow } from "./use-page-progress-follow";

type Project = string | undefined | null;
type ListWrites = {
  /**
   * A creation that has no fields, the quick add's, as the page makes it: a cycle's or a module's page's joins the page
   * while the page shows it taking work items as it is sent (P5b spec 2.5; P7a spec 2.6, R2). One in another project
   * is not the page's.
   */
  createIssue: (projectId: Project, data: IssueCreate) => Promise<Issue | undefined>;
  /**
   * A form's creation, as the form gives it (P7a spec 2.6, R2), nothing of the page added: the form shows the page's
   * cycle or module as its start (the domain's start), and what it holds is what is sent.
   */
  createIssueAsGiven: (projectId: Project, data: IssueCreate) => Promise<Issue | undefined>;
  updateIssue: (projectId: Project, issueId: string, change: IssueChange) => Promise<void>;
  /** A drop's change, made in the write's turn from the work item then held (P7b spec 2.7, R3). */
  dropIssue: (
    projectId: string,
    issueId: string,
    makeChange: (held: Issue) => IssueChange,
    drop: IssueDrop
  ) => Promise<void>;
  removeIssue: (projectId: Project, issueId: string) => Promise<void>;
  archiveIssue: (projectId: Project, issueId: string) => Promise<void>;
  restoreIssue: (projectId: Project, issueId: string) => Promise<void>;
  /**
   * Takes a work item of the page's project out of the page's cycle or module (P6b spec 2.2, 2.5); one of another
   * project is in none of its cycles or modules.
   */
  removeIssueFromView: (projectId: Project, issueId: string) => Promise<void>;
  /**
   * Adds existing work items of the page's project to the page (P7b spec 2.9, 2.11, R2, R6): one change of each, what
   * the caller gives (a calendar's day), on a cycle's or a module's page with its join, the modules worked out in its
   * write's turn from those the work item then holds; no more at once than nerve's write gate takes of a project; each
   * one's outcome.
   */
  addIssuesToView: (ids: readonly string[], extra?: IssueChange) => Promise<Outcomes>;
};
/** The writes that a page gives (LIST_PAGES): each gives the removal of a work item. */
export type GivenWrites = Partial<Omit<ListWrites, "removeIssue">> & Pick<ListWrites, "removeIssue">;
/** Each write by the way of it that a page gives (LIST_PAGES), but the removal, which each does. */
const GIVEN_AS: Record<Exclude<keyof ListWrites, "removeIssue">, ListWrite> = {
  createIssue: "createIssue",
  createIssueAsGiven: "createIssue",
  updateIssue: "updateIssue",
  dropIssue: "dropIssue",
  archiveIssue: "archiveIssue",
  restoreIssue: "restoreIssue",
  removeIssueFromView: "removeIssueFromView",
  addIssuesToView: "addIssuesToView",
};

/**
 * The writes that the page in the route gives, each into every list that shows its work item, the page's with them. The
 * workspace, the project and the page come from the route's params, never the router store. On a cycle's or a module's
 * page each reads the page's progress again once nerve confirms what the progress counts, a batch once
 * (usePageProgressFollow).
 */
export function useListWrites(type: TListPageType): GivenWrites {
  const { issues } = useIssues(type);
  const address = usePageAddress();
  const follow = usePageProgressFollow(type);
  return useMemo(() => {
    const { workspaceSlug, projectId: ownProject } = address;
    const domain = isPlanningPageStoreType(type) ? PLANNING_PAGE_DOMAINS[type] : undefined;
    const entityID = domain && address[domain.param];
    const page = ownProject && entityID ? { projectID: ownProject, entityID } : undefined;
    const { rootStore } = issues.rootIssueStore;
    /** A write of a work item in the project named; none without one, nor out of a workspace. */
    const inProject =
      <Args extends unknown[], T>(write: (slug: string, project: string, ...args: Args) => Promise<T>) =>
      async (project: Project, ...args: Args): Promise<T | undefined> => {
        if (!workspaceSlug || !project) return undefined;
        return follow(() => write(workspaceSlug, project, ...args));
      };

    const writes: ListWrites = {
      createIssue: async (project, data) => {
        if (!workspaceSlug || !project || (domain && !page)) return undefined;
        if (!domain || !page || page.projectID !== project || !domain.joinable(rootStore, page))
          return issues.createIssue(workspaceSlug, project, data);
        return follow(() => domain.create(rootStore, workspaceSlug, page, data));
      },
      createIssueAsGiven: async (project, data) => {
        if (!workspaceSlug || !project || (domain && !page)) return undefined;
        return follow(
          () => issues.createIssue(workspaceSlug, project, data),
          (issue) => !!domain && !!page && domain.holds(issue, page)
        );
      },
      updateIssue: inProject(issues.updateIssue),
      dropIssue: inProject(issues.dropIssue),
      removeIssue: inProject(issues.removeIssue),
      archiveIssue: inProject(issues.archiveIssue),
      restoreIssue: inProject(issues.restoreIssue),
      removeIssueFromView: async (project, id) => {
        if (!workspaceSlug || !domain || !page || project !== page.projectID) return;
        await follow(() => domain.remove(rootStore, workspaceSlug, page, id));
      },
      addIssuesToView: async (ids, extra = {}) => {
        if (!workspaceSlug || !ownProject || (domain && !page)) throw new SessionChangedError();
        const change = page ? { ...extra, ...domain?.join(page) } : extra;
        return follow(
          () => issues.updateEach(workspaceSlug, ownProject, ids, change),
          (outcome) => outcome.confirmedIds.length > 0
        );
      },
    };
    const { removeIssue, ...others } = writes;
    const { gives } = LIST_PAGES[type];
    const given = Object.entries(others).filter(([name]) => gives[GIVEN_AS[name as keyof typeof others]]);
    return { removeIssue, ...Object.fromEntries(given) };
  }, [type, issues, address, follow]);
}
