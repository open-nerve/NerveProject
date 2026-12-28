/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { computed, makeObservable, observable, runInAction } from "mobx";
import type { TLoader } from "@nerve/types";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { Reconciled } from "@/lib/reconciled";
import { markStale, type ListContext, type PagedGroups, type Group } from "@/lib/issue-list/paged-groups";
import { confirmGroups, type ConfirmedIssueChange } from "@/lib/issue-list/paged-groups.changes";
import { groupAt, rowParts } from "@/lib/issue-list/paged-groups.counters";
import { pagePartKey, type PagePart } from "@/lib/issue-list/paged-groups.refs";
import { replayGroups } from "@/lib/issue-list/paged-groups.replay";
import { listTotal } from "@/lib/issue-list/paged-groups.totals";
import { issueMembership, issuePlaces, mayShare, movedPlaces, samePlace } from "@/lib/issue-list/issue-membership";
import type { IIssueRootStore, IssueWriteScope } from "../root.store";
import { prepareListCatalog } from "./issue-list-catalog";
import { IssueListPages, pageAnswer } from "./issue-list-pages";
import { allowsRole, scopeRole, type IssueListScope } from "./issue-list-read";

/** A page asked for: the first of part, or of the whole list, or the one after where part ends as it is sent. */
type WantedPage = Readonly<{ part: PagePart | null; first: boolean }>;
const pageKey = ({ part, first }: WantedPage) => JSON.stringify([part && pagePartKey(part), first]);

/** One immutable scope/query, kept for a while when another list is selected (KeptLists). */
export class IssueListBinding {
  readonly reconciled = new Reconciled<PagedGroups>();
  private readonly pages = new IssueListPages(this);
  private permissionStale = false;
  get verifying(): boolean {
    return !this.permissionStale && this.root.verification.isVerifying(this);
  }
  /** The pages nerve did not give, each with why, until it does: only an explicit retry asks for them again. */
  private readonly failedReads = observable.map<string, WantedPage & Readonly<{ error: unknown }>>({}, { deep: false });
  private readonly unregister: () => void;
  constructor(
    readonly root: IIssueRootStore,
    readonly scope: IssueListScope
  ) {
    makeObservable<this, "permissionStale">(this, { permissionStale: observable, total: computed });
    for (const value of Object.values(scope.query)) if (Array.isArray(value)) Object.freeze(value);
    Object.freeze(scope.query);
    Object.freeze(scope);
    this.unregister = root.registerList(this);
  }
  /**
   * The store keeps the list no longer: nothing more is counted into it, read for it or asked for. What it holds stays,
   * by which a drop made on it finds its place in its turn.
   */
  release(): void {
    this.unregister();
    this.reconciled.invalidate();
    this.pages.forget();
  }
  get context(): ListContext {
    return { ...this.scope, currentUserID: this.root.currentUserId ?? "", catalog: this.root.listCatalog };
  }
  covers(scope: IssueWriteScope): boolean {
    return (
      this.scope.workspaceID === scope.workspaceID &&
      (this.scope.scope === "project"
        ? this.scope.projectID === scope.projectID
        : !this.scope.query.project_id?.length || this.scope.query.project_id.includes(scope.projectID))
    );
  }
  /** Whether the work item is of the list's projects, in the list or not. */
  coversIssue(issue: Issue): boolean {
    const { workspaceSlug } = this.scope;
    return this.covers({ workspaceSlug, workspaceID: issue.workspace_id, projectID: issue.project_id });
  }
  invalidatePermission(): void {
    this.reconciled.invalidate();
    runInAction(() => {
      this.permissionStale = true;
      this.failedReads.clear();
      this.pages.forget();
    });
  }
  get value(): PagedGroups | undefined {
    return this.permissionStale ? undefined : this.reconciled.value;
  }
  /** Why nerve did not give a page of the list, the last of those. */
  get pageError(): unknown {
    return [...this.failedReads.values()].at(-1)?.error;
  }
  /** Why the list is not shown in full, or not as new as it should be: a page nerve did not give, or a work item. */
  get error(): unknown {
    return this.pageError ?? this.root.verification.refusal(this);
  }
  /** How many work items the list holds, those it does not show yet among them: news as it changes, not as they do. */
  get total(): number | undefined {
    return this.value && listTotal(this.value, this.scope.query);
  }
  prepareCatalog(issues: Issue[]): Promise<void> {
    return prepareListCatalog(this.root, this.scope, issues);
  }
  /** The caller's permissions in the list's projects as the root last saw them. */
  private get identity(): string {
    const { scope } = this;
    return this.root.permissionReads.identity(scope.workspaceID, this.projectIDs, scope.scope === "member");
  }
  private get projectIDs(): string[] {
    return this.scope.scope === "project" ? [this.scope.projectID] : (this.scope.query.project_id ?? []);
  }
  private async fetch(page: WantedPage): Promise<PagedGroups | undefined> {
    const { part, first } = page;
    this.root.assertActive();
    if (this.scope.scope === "project" && this.scope.empty) {
      // This is a synchronous logical result, not a server read: no token/source/answer is minted.
      if (!allowsRole(this.scope, scopeRole(this.root, this.scope))) return undefined;
      this.reconciled.invalidate();
      const value: PagedGroups = { total: 0, groups: new Map() };
      runInAction(() => {
        this.reconciled.value = value;
        this.permissionStale = false;
      });
      return value;
    }
    const { identity } = this;
    const current = () => this.root.active && this.root.registeredLists.has(this) && this.identity === identity;
    const key = pageKey(page);
    const failed = this.failedReads.get(key);
    const round = this.root.verification.begin();
    try {
      const value = part && !first ? await this.pages.next(part, current) : await this.pages.first(part);
      // What failed before stands no more: the page is in, or overtaken by another read or a deletion, which leaves the
      // list stale. One that has failed since does.
      if (this.failedReads.get(key) === failed) runInAction(() => this.failedReads.delete(key));
      if (value === undefined || !current()) return undefined;
      // Shown from now on, whatever work item of it is still being read again.
      if (part === null)
        runInAction(() => {
          this.failedReads.clear();
          this.permissionStale = false;
        });
      await this.root.verification.drain(this, round);
      return current() ? value : undefined;
    } finally {
      this.root.verification.end(round);
    }
  }
  /** Whether nerve confirmed a deletion in the list's projects after serial: a page sent by then may be too old. */
  deletedSince(serial: number): boolean {
    return this.root.deletedSince(serial, this.projectIDs, this.scope.workspaceID);
  }
  loader(part?: PagePart | null): TLoader {
    return this.pages.loader(part);
  }
  fetchFirst = () => this.fetch({ part: null, first: true });
  /**
   * Asks again for all that failed: the work items first, as a page sent before nerve has answered for them is not
   * taken, then the pages; and then for what is due of the parts given, which has waited for this. All of it even where
   * nerve still cannot give one of the work items.
   */
  retryFailed = async (visible: readonly PagePart[]): Promise<void> => {
    this.root.assertActive();
    const verifying = this.root.verification.retry(this);
    await verifying.catch(() => undefined);
    const pages = [...this.failedReads.values()]
      // A next page waits for the reads from a start that are out: those begin first.
      .toSorted((a, b) => Number(b.first) - Number(a.first))
      .filter(({ part, first }) => !this.pages.isAskedFor(part, first))
      .map((page) => this.fetch(page));
    await Promise.allSettled(pages);
    await Promise.all([verifying, ...pages, this.refreshStale(visible)]);
  };
  /** Asks for part's next page, once however often it is asked before that is in. */
  fetchNext = (group = "", subgroup?: string) => {
    const part = { group, subgroup };
    if (!this.group(group, subgroup)?.nextCursor || this.pages.isAskedFor(part, false))
      return Promise.resolve(undefined);
    return this.fetch({ part, first: false });
  };
  /**
   * What is to be asked for of the parts the user sees: the whole list (null), if a read of its parts would not bring
   * all that has changed, as it never does where parts may share work items (mayShare): they are not counted together
   * then; else those of them that are stale. Not what is being read, nor what nerve has refused: only a retry asks for
   * that again.
   */
  due(visible: readonly PagePart[]): readonly (PagePart | null)[] {
    const { value } = this;
    if (!value) return [];
    const isStale = (part: PagePart) => !!groupAt(value, part)?.stale;
    const whole = value.stale || (mayShare(this.scope.query) && rowParts(value).some(isStale));
    const stale = whole ? [null] : visible.filter(isStale);
    return stale.filter((part) => !this.pages.isReading(part) && !this.failedReads.has(pageKey({ part, first: true })));
  }
  refreshStale = async (visible: readonly PagePart[]): Promise<void> => {
    await Promise.all(this.due(visible).map((part) => this.fetch({ part, first: true })));
  };
  acceptConfirmed(change: ConfirmedIssueChange, heldSources: ReadonlySet<number>): void {
    if (!this.root.active || (this.scope.scope === "project" && this.scope.empty)) return;
    this.reconciled.confirm((value, raw) => {
      const { value: changed, verifyIds } = raw
        ? replayGroups(value, change, pageAnswer(raw), this.context)
        : confirmGroups(value, change, this.context, heldSources);
      // Counted by inference, of a page that came while the write was out: only nerve's own count settles it.
      for (const id of verifyIds) this.root.verification.require(id);
      return verifyIds.length ? { ...changed, stale: true } : changed;
    });
  }
  /**
   * A read found a work item to be as after that was as before, null for one nerve does not give: where the list has it
   * elsewhere now it is to be read again, but for what the read was of, a part of the list or the whole (null): that is
   * as nerve has it.
   */
  observeRead(before: Issue | null, after: Issue | null, of?: PagePart | null): void {
    if (of === null) return;
    const moved = movedPlaces(before, after, this.context);
    this.markPlacesStale(of ? moved.filter((place) => !samePlace(place, of)) : moved);
  }
  /** A read of its own gave a work item: what its fields do not tell, whether it is in the list, only the list does. */
  observeConfirmed(issue: Issue): void {
    const { context } = this;
    if (issueMembership(issue, context) === undefined) this.markPlacesStale(issuePlaces(issue, context));
  }
  /** nerve did not give the page. */
  fail(error: unknown, page: WantedPage): void {
    if (!this.root.active || error instanceof SessionChangedError) return;
    runInAction(() => this.failedReads.set(pageKey(page), { ...page, error }));
  }
  /** The places are to be read again; the whole list for one it has never had, which no read of its parts brings. */
  private markPlacesStale(places: readonly (PagePart | null)[]): void {
    if (places.length) this.reconciled.confirm((value) => markStale(value, places));
  }
  /** The part is to be read again, once; the whole of the list if none is given: what has changed may be anywhere. */
  markStale(part: PagePart | null = null): void {
    this.markPlacesStale([part]);
  }
  /** The list cannot be told of a change, as what places its rows could not be read: the whole is to be asked for. */
  markUnavailable(error: unknown): void {
    this.reconciled.invalidate();
    this.fail(error, { part: null, first: true });
    this.markStale();
  }
  group(group = "", subgroup?: string): Group | undefined {
    const outer = this.value?.groups.get(group);
    return subgroup === undefined ? outer : outer?.subgroups?.get(subgroup);
  }
}
