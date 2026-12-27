/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { computed, makeObservable, observable, runInAction } from "mobx";
// types
import type { ApiClient, MemberUser, State, Label, Issue, ProjectIssueFilters } from "@nerve/api-client";
import { EIssuesStoreType } from "@nerve/types";
// store
import type { IIssueDetail } from "@/store/issue/issue-details/root.store";
import { IssueDetail } from "@/store/issue/issue-details/root.store";
import type { RootStore } from "@/store/root.store";
// issues data store
import type { IArchivedIssuesFilter, IArchivedIssues } from "./archived";
import { ArchivedIssuesFilter, ArchivedIssues } from "./archived";
import type { IIssueStore } from "./issue.store";
import { IssueStore } from "./issue.store";
import { IssueVerification } from "./issue-verification";
import type { ICalendarStore } from "./issue_calendar_view.store";
import { CalendarStore } from "./issue_calendar_view.store";
import type { IIssueKanBanViewStore } from "./issue_kanban_view.store";
import { IssueKanBanViewStore } from "./issue_kanban_view.store";
import type { IProfileIssuesFilter, IProfileIssues } from "./profile";
import { ProfileIssuesFilter, ProfileIssues } from "./profile";
import type { IProjectIssuesFilter, IProjectIssues } from "./project";
import { ProjectIssuesFilter, ProjectIssues } from "./project";
import { CycleIssues, type ICycleIssues } from "./cycle/issue.store";
import { CyclePriorityIssues } from "./cycle/priority-issues.store";
import { ModuleIssues, type IModuleIssues } from "./module/issue.store";
import { ProjectViewIssues } from "./project-view/issue.store";
import { ProjectViewIssuesFilter } from "./project-view/filter.store";
import { ViewDraftService } from "./helpers/view-draft.service";
import { PagePreferencesFilter, type IPagePreferencesFilter } from "./helpers/page-preferences-filter.store";
import { GlobalIssues } from "./workspace/issue.store";
import { GlobalIssuesFilter } from "./workspace/filter.store";
import type { IWorkspaceDraftIssues } from "./workspace-draft";
import { WorkspaceDraftIssues } from "./workspace-draft";
import { IssueWrites } from "./issue-writes";
import { Sends } from "./sends";
import { UnansweredChanges } from "./unanswered-changes";
import { membershipFields } from "./issue-write-fields";
import type { IIntakeStore } from "./intake/intake.store";
import { IntakeStore } from "./intake/intake.store";

import { IssueApiService } from "@/services/issue/issue-api.service";
import { IssueListService } from "@/services/issue/issue-list.service";
import { IssueSearchService, type IssueSearchQuery } from "@/services/issue/issue-search.service";
import { CyclePreferencesService } from "@/services/planning/cycle-preferences.service";
import { ModulePreferencesService } from "@/services/planning/module-preferences.service";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { toCycleFilters, toModuleFilters } from "@/lib/issue-list/issue-filters";
import type { PagePart } from "@/lib/issue-list/paged-groups";
import type { IssueListBinding } from "./helpers/issue-list-binding";
import { ListCatalog } from "./helpers/issue-list-catalog";
import { PermissionReads } from "./permission-reads";
import { DetailResource, type DetailRegistration } from "./issue-details/resource";
import { IssueRetention } from "./issue-retention";
import { IssueSearch } from "./issue-search";
import { IssueDetailService } from "@/services/issue/issue-detail.service";
import { IssueCommentService } from "@/services/issue/issue_comment.service";
import { WorkspaceDraftService } from "@/services/issue/workspace_draft.service";
import { WorkItemVersionService } from "@/services/issue/work_item_version.service";
import { IssueActivityService } from "@/services/issue/issue_activity.service";
import { IssueReactionService } from "@/services/issue/issue_reaction.service";
import { IntakeService } from "@/services/issue/intake.service";

export type IIssueRootStore = IssueRootStore;
export type IssueWriteScope = Readonly<{ workspaceSlug: string; projectID: string; workspaceID: string }>;
export type IssueReadToken = Readonly<{ owner: symbol; serial: number; permission: number; member: boolean }>;
/** What a page of a list was read of: a part of the list, or the whole of it (null). */
export type ListPageRead = Readonly<{ list: IssueListBinding; part: PagePart | null }>;

export class IssueRootStore {
  get currentUserId(): string | undefined {
    return this.rootStore.user?.data?.id;
  }
  get workspaceSlug(): string | undefined {
    return this.rootStore.router.workspaceSlug;
  }
  get projectId(): string | undefined {
    return this.rootStore.router.projectId;
  }
  get userId(): string | undefined {
    return this.rootStore.router.userId;
  }
  get stateMap(): Record<string, State> | undefined {
    return this.rootStore.state?.stateMap;
  }
  get labelMap(): Record<string, Label> | undefined {
    return this.rootStore.label?.labelMap;
  }
  get memberMap(): Record<string, MemberUser> | undefined {
    return this.rootStore.memberRoot?.memberMap;
  }

  rootStore: RootStore;

  issues: IIssueStore;

  issueDetail: IIssueDetail;

  workspaceDraftIssues: IWorkspaceDraftIssues;

  profileIssuesFilter: IProfileIssuesFilter;
  profileIssues: IProfileIssues;

  projectIssuesFilter: IProjectIssuesFilter;
  projectIssues: IProjectIssues;

  /**
   * The cycle page's preferences (`/me/cycles/{id}/preferences`), by cycle id (P5b spec 2.4, P6b spec 2.2): no route
   * followed, the page passes the cycle of its route params on each call; it ends with this generation (assertActive)
   * as the project's.
   */
  cycleIssuesFilter: IPagePreferencesFilter;
  /** The cycle page's list, one binding per cycle, registered in this generation as every list is. */
  cycleIssues: ICycleIssues;
  /**
   * The cycles' priority work items of the card of the cycle in progress: their own list store, never the cycle
   * page's (P5b R7), the one of this generation (re-66 M4).
   */
  cyclePriorityIssues: CyclePriorityIssues;

  /**
   * The module page's preferences (`/me/modules/{id}/preferences`), by module id as the cycle page's (P6b spec 2.4): no
   * route followed; it ends with this generation (assertActive).
   */
  moduleIssuesFilter: IPagePreferencesFilter;
  /** The module page's list, one binding per module, with the module's creation and removal (P6b spec 2.5). */
  moduleIssues: IModuleIssues;
  /** A project's view's page's draft of the view, by view id, and its list (P6a spec 2.5, 2.6); no route followed. */
  projectViewIssuesFilter: ProjectViewIssuesFilter;
  projectViewIssues: ProjectViewIssues;
  /** A workspace's view's page's preferences, by page id, and its list (M7/P6b spec 2.3, 2.4); no route followed. */
  globalIssuesFilter: GlobalIssuesFilter;
  globalIssues: GlobalIssues;

  archivedIssuesFilter: IArchivedIssuesFilter;
  archivedIssues: IArchivedIssues;

  issueKanBanView: IIssueKanBanViewStore;
  issueCalendarView: ICalendarStore;

  /** The intakes of this generation's projects: each workspace's pending counts and each project's lists (P5a 2.3). */
  intake: IIntakeStore;

  readonly owner = Symbol("issue-root");
  active = true;
  readonly api: IssueApiService;
  readonly detailApi: IssueDetailService;
  readonly commentApi: IssueCommentService;
  readonly draftApi: WorkspaceDraftService;
  readonly versionApi: WorkItemVersionService;
  readonly activityApi: IssueActivityService;
  readonly reactionApi: IssueReactionService;
  readonly listApi: IssueListService;
  readonly searchApi: IssueSearchService;
  readonly intakeApi: IntakeService;
  private serial = 0;
  get readSerial(): number {
    return this.serial;
  }
  readonly verification = new IssueVerification(this);
  private readonly deletions = new Map<string, { serial: number; workspaceID: string }>();
  private readonly lists = new Set<IssueListBinding>();
  private readonly resources = new Set<DetailRegistration>();
  readonly permissionReads: PermissionReads;
  /** The states, labels, members, cycles and modules by which the lists of this generation place their rows. */
  readonly listCatalog: ListCatalog;
  /** The user's changes of this generation that nerve has yet to answer. */
  readonly unanswered = new UnansweredChanges();
  /** Of those, the presses that take no second until they are over. */
  readonly sends = new Sends();
  /** This generation's writes: the queues, the writes in flight, the confirmation and the commands (P6b R1). */
  readonly writes = new IssueWrites(this);
  /** Which of the work items read are still held. */
  readonly retention = new IssueRetention(this);
  /** The lists registered in this generation, read by the writes; never a second copy. */
  get registeredLists(): ReadonlySet<IssueListBinding> {
    return this.lists;
  }

  constructor(rootStore: RootStore, api: ApiClient) {
    this.api = new IssueApiService(api);
    this.detailApi = new IssueDetailService(api);
    this.commentApi = new IssueCommentService(api);
    this.draftApi = new WorkspaceDraftService(api);
    this.versionApi = new WorkItemVersionService(api);
    this.activityApi = new IssueActivityService(api);
    this.reactionApi = new IssueReactionService(api);
    this.listApi = new IssueListService(api);
    this.searchApi = new IssueSearchService(api);
    this.intakeApi = new IntakeService(api);
    makeObservable(this, {
      active: observable,
      currentUserId: computed,
      workspaceSlug: computed,
      projectId: computed,
      userId: computed,
      stateMap: computed,
      labelMap: computed,
      memberMap: computed,
    });

    this.rootStore = rootStore;
    this.permissionReads = new PermissionReads(rootStore, (workspaceID, projectID, memberOnly) => {
      for (const resource of this.resources)
        if (resource.affects(workspaceID, projectID, memberOnly)) resource.invalidate();
      for (const list of this.lists)
        if (
          list.scope.workspaceID === workspaceID &&
          (!memberOnly || list.scope.scope === "member") &&
          (!projectID || list.covers({ workspaceID, projectID, workspaceSlug: list.scope.workspaceSlug }))
        )
          list.invalidatePermission();
    });

    this.listCatalog = new ListCatalog(this);

    this.issues = new IssueStore(this);

    this.issueDetail = new IssueDetail(this);

    this.profileIssuesFilter = new ProfileIssuesFilter(this);
    this.profileIssues = new ProfileIssues(this, this.profileIssuesFilter);

    this.workspaceDraftIssues = new WorkspaceDraftIssues(this);

    this.projectIssuesFilter = new ProjectIssuesFilter(this, api);
    this.projectIssues = new ProjectIssues(this, this.projectIssuesFilter);

    const cycleService = new CyclePreferencesService(api);
    this.cycleIssuesFilter = new PagePreferencesFilter(this, cycleService, toCycleFilters, EIssuesStoreType.CYCLE);
    this.cycleIssues = new CycleIssues(this, this.cycleIssuesFilter);
    this.cyclePriorityIssues = new CyclePriorityIssues(this);

    const moduleService = new ModulePreferencesService(api);
    this.moduleIssuesFilter = new PagePreferencesFilter(this, moduleService, toModuleFilters, EIssuesStoreType.MODULE);
    this.moduleIssues = new ModuleIssues(this, this.moduleIssuesFilter);

    const drafts = new ViewDraftService<ProjectIssueFilters>(rootStore.views.fetchView, (filters) => filters);
    this.projectViewIssuesFilter = new ProjectViewIssuesFilter(this, drafts);
    this.projectViewIssues = new ProjectViewIssues(this, this.projectViewIssuesFilter);
    this.globalIssuesFilter = new GlobalIssuesFilter(this, rootStore.views.fetchView);
    this.globalIssues = new GlobalIssues(this, this.globalIssuesFilter);

    this.archivedIssuesFilter = new ArchivedIssuesFilter(this);
    this.archivedIssues = new ArchivedIssues(this, this.archivedIssuesFilter);

    this.issueKanBanView = new IssueKanBanViewStore();
    this.issueCalendarView = new CalendarStore(this);

    this.intake = new IntakeStore(this);
  }
  assertActive(): void {
    if (!this.active) throw new SessionChangedError();
  }
  retire(): void {
    if (!this.active) return;
    this.permissionReads.retire();
    this.issueCalendarView.dispose();
    runInAction(() => {
      this.active = false;
    });
    for (const resource of this.resources) resource.dispose();
  }
  /** From now on the list is told of every write and every read that may concern it, until it is taken off again. */
  registerList(list: IssueListBinding): () => void {
    this.assertActive();
    this.lists.add(list);
    return () => {
      this.lists.delete(list);
    };
  }
  /** A search of a workspace's work items, which who asks for it reads, and disposes of with what shows it. */
  search(workspace: { id: string; slug: string }, query: IssueSearchQuery): IssueSearch {
    return new IssueSearch(this, workspace, query);
  }
  /** What hangs on the work items (their comments, links, relations and so on), by work item. */
  resourcesByIssue(): Map<string, DetailResource<unknown>[]> {
    const found = new Map<string, DetailResource<unknown>[]>();
    for (const resource of this.resources) {
      const issueID = resource instanceof DetailResource ? resource.scope.issueID : undefined;
      if (issueID) found.set(issueID, [...(found.get(issueID) ?? []), resource as DetailResource<unknown>]);
    }
    return found;
  }
  registerResource(resource: DetailRegistration): () => void {
    this.assertActive();
    this.resources.add(resource);
    return () => {
      this.resources.delete(resource);
    };
  }
  captureRead(member = false): IssueReadToken {
    this.assertActive();
    return Object.freeze({
      owner: this.owner,
      serial: ++this.serial,
      permission: this.permissionReads.capture(),
      member,
    });
  }
  /** A workspace owner's write uses the same permission history, without project or issue deletion watermarks. */
  captureWorkspaceWrite(workspaceID: string): () => boolean {
    const permission = this.permissionReads.capture();
    return () => this.active && this.permissionReads.currentWorkspace(permission, workspaceID);
  }
  /** Whether the session and the caller's permissions are still those the token was taken under. */
  isPermitted(token: IssueReadToken, projectIDs: string[], workspaceID?: string): boolean {
    return (
      this.active &&
      token.owner === this.owner &&
      this.permissionReads.current(token.permission, workspaceID, projectIDs, token.member)
    );
  }
  /** Whether nerve confirmed a deletion in the projects, or in the workspace for none named, after serial. */
  deletedSince(serial: number, projectIDs: string[], workspaceID?: string): boolean {
    return projectIDs.length
      ? projectIDs.some((id) => (this.deletions.get(id)?.serial ?? 0) > serial)
      : [...this.deletions.values()].some(
          (deletion) => (workspaceID === undefined || deletion.workspaceID === workspaceID) && deletion.serial > serial
        );
  }
  /**
   * Whether the work items a read brings may be taken: not once nerve confirmed a deletion after the read was sent, as
   * it may have taken along sub-work items this tab knows nothing of. What only hangs on a work item asks isPermitted.
   */
  isReadCurrent(token: IssueReadToken, projectIDs: string[], workspaceID?: string): boolean {
    return (
      this.isPermitted(token, projectIDs, workspaceID) && !this.deletedSince(token.serial, projectIDs, workspaceID)
    );
  }
  /**
   * What a command or a load does after nerve's answer goes on only under the session and the permissions it began
   * with. The deletion of another work item does not count: nerve has made the write, so its answer is confirmed.
   */
  assertPermitted(
    token: IssueReadToken,
    scope: IssueWriteScope | Pick<IssueWriteScope, "workspaceSlug" | "workspaceID">,
    projectIDs: string[] = []
  ): void {
    const own = "projectID" in scope ? [scope.projectID] : [];
    if (!this.isPermitted(token, [...own, ...projectIDs], scope.workspaceID)) throw new SessionChangedError();
    for (const id of own) this.assertProjectReadable(scope.workspaceSlug, id);
  }
  scope(workspaceSlug: string, projectID: string): IssueWriteScope {
    const workspaceID =
      this.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug)?.id ??
      this.rootStore.projectRoot.project.getProjectById(projectID)?.workspace_id;
    if (!workspaceID) throw new Error("Issue workspace is not loaded");
    return { workspaceSlug, projectID, workspaceID };
  }
  assertProjectReadable(workspaceSlug: string, projectID: string): void {
    this.assertActive();
    if (
      this.rootStore.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectID) === undefined
    )
      throw new SessionChangedError();
  }
  canSeeIssue(issue: Issue): boolean {
    if (!this.active) return false;
    const workspace = this.rootStore.workspaceRoot.workspaces?.find((item) => item.id === issue.workspace_id);
    return (
      !!workspace &&
      this.rootStore.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspace.slug, issue.project_id) !==
        undefined
    );
  }
  /** Takes the work items a read brought; from says of what list it was a page, which then shows them as they are. */
  acceptListIssues(issues: Issue[], token: IssueReadToken, from?: ListPageRead): void {
    for (const issue of issues) this.issues.acceptRead(issue, token, from);
  }
  listsForIssue(id: string): IssueListBinding[] {
    const issue = this.issues.held(id);
    return issue ? [...this.lists].filter((list) => list.coversIssue(issue)) : [];
  }
  /** A related command may have changed an unread old parent in any covered group. */
  markScopeListsStale(scope: IssueWriteScope): void {
    for (const list of this.lists) if (list.covers(scope)) list.markStale();
  }
  /**
   * A read gave a work item that was held as before, null for one that nerve had said is not there: the lists it has
   * another place in are to be read again there.
   */
  observeRead(before: Issue | null | undefined, after: Issue, from?: ListPageRead): void {
    const pending = this.writes.observePendingRead(after);
    if (pending || before === undefined) return;
    if (before?.updated_at === after.updated_at && membershipFields(before) === membershipFields(after)) return;
    for (const list of this.lists)
      if ((before && list.coversIssue(before)) || list.coversIssue(after))
        list.observeRead(before, after, from?.list === list ? from.part : undefined);
  }
  /** nerve confirmed a deletion: a read sent before it brings in no work item of the project, whose lists are stale. */
  invalidateProjectReads(projectID: string, workspaceID: string): void {
    this.deletions.set(projectID, { serial: ++this.serial, workspaceID });
    for (const list of this.lists)
      if (list.covers({ projectID, workspaceID, workspaceSlug: list.scope.workspaceSlug })) {
        list.reconciled.invalidate();
        list.markStale();
      }
  }
}
