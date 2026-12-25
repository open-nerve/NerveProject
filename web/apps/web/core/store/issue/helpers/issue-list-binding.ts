/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { makeObservable, observable, runInAction } from "mobx";
import type { TLoader } from "@nerve/types";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { Reconciled } from "@/lib/reconciled";
import {
  confirmGroups,
  groupAt,
  pagePartKey,
  rowParts,
  type ConfirmedIssueChange,
  type ListContext,
  type PagePart,
  type PagedGroups,
  type Group,
} from "@/lib/paged-groups";
import { replayGroups } from "@/lib/paged-groups.replay";
import { listTotal } from "@/lib/paged-groups.totals";
import { issueMembership, issuePlaces, movedPlaces } from "@/lib/issue-membership";
import type { IIssueRootStore, IssueWriteScope } from "../root.store";
import { listCatalog, prepareListCatalog } from "./issue-list-catalog";
import { IssueListPages, pageAnswer } from "./issue-list-pages";
import { allowsRole, scopeRole, type IssueListScope } from "./issue-list-read";

/** A page asked for: the first of part, or of the whole list, or the one after where part ends as it is sent. */
type WantedPage = Readonly<{ part: PagePart | null; first: boolean }>;
const pageKey = ({ part, first }: WantedPage) => JSON.stringify([part && pagePartKey(part), first]);

/** One immutable scope/query, retained when another list is selected. */
export class IssueListBinding {
  readonly reconciled = new Reconciled<PagedGroups>();
  private readonly pages = new IssueListPages(this);
  private permissionStale = false;
  get verifying(): boolean {
    return !this.permissionStale && this.root.verification.isVerifying(this);
  }
  /** The pages nerve did not give, each with why, until it does: only an explicit retry asks for them again. */
  private readonly failedReads = new Map<string, WantedPage & Readonly<{ error: unknown }>>();
  /** Why the list is not shown in full, or not as new as it should be: the last thing that failed of it. */
  error: unknown;
  constructor(
    readonly root: IIssueRootStore,
    readonly scope: IssueListScope
  ) {
    makeObservable<this, "permissionStale">(this, { error: observable.ref, permissionStale: observable });
    for (const value of Object.values(scope.query)) if (Array.isArray(value)) Object.freeze(value);
    Object.freeze(scope.query);
    Object.freeze(scope);
    root.registerList(this);
  }
  get context(): ListContext {
    return {
      ...this.scope,
      currentUserID: this.root.currentUserId ?? "",
      pendingIDs: this.root.writes.pendingIDs,
      catalog: listCatalog(this.root),
    };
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
    this.failedReads.clear();
    runInAction(() => {
      this.permissionStale = true;
      this.error = undefined;
      this.pages.forget();
    });
  }
  get value(): PagedGroups | undefined {
    return this.permissionStale ? undefined : this.reconciled.value;
  }
  /** How many work items the list holds, those it does not show yet among them. */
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
        this.error = undefined;
      });
      return value;
    }
    const { identity } = this;
    const current = () => this.root.active && this.identity === identity;
    const round = this.root.verification.begin();
    try {
      const value = part && !first ? await this.pages.next(part, current) : await this.pages.first(part);
      if (value === undefined || !current()) return undefined;
      // Shown from now on, whatever work item of it is still being read again.
      if (part === null) {
        this.failedReads.clear();
        runInAction(() => {
          this.permissionStale = false;
        });
      } else this.failedReads.delete(pageKey(page));
      await this.root.verification.drain(this, round);
      if (!current()) return undefined;
      if (!this.failedReads.size)
        runInAction(() => {
          this.error = undefined;
        });
      return value;
    } catch (error) {
      // A page has said so itself as its read ended; a work item of the list, read again, has not.
      this.fail(error);
      throw error;
    } finally {
      this.root.verification.end(round);
    }
  }
  /** Whether nerve confirmed a deletion in the list's projects after serial: a page sent by then may be too old. */
  deletedSince(serial: number): boolean {
    return this.root.deletedSince(serial, this.projectIDs, this.scope.workspaceID);
  }
  isReading(part: PagePart): boolean {
    return this.pages.isReading(part);
  }
  loader(part?: PagePart): TLoader {
    return this.pages.loader(part);
  }
  fetchFirst = () => this.fetch({ part: null, first: true });
  /**
   * Asks again for all that failed: the work items first, as a page sent before nerve has answered for them is not
   * taken, then the pages, even where nerve still cannot give one of the work items.
   */
  retryFailed = async (): Promise<void> => {
    this.root.assertActive();
    if (this.permissionStale) {
      await this.fetchFirst();
      return;
    }
    const verifying = this.root.verification.retry(this);
    await verifying.catch(() => undefined);
    const failed = [...this.failedReads.values()];
    const [verified] = await Promise.all([
      verifying,
      ...failed
        // A next page waits for the reads from a start that are out: those begin first.
        .toSorted((a, b) => Number(b.first) - Number(a.first))
        .filter(({ part, first }) => !this.pages.isAskedFor(part, first))
        .map((page) => this.fetch(page)),
    ]);
    if (!verified && !failed.length) await this.fetchFirst();
  };
  /** Asks for part's next page, once however often it is asked before that is in. */
  fetchNext = (group = "", subgroup?: string) => {
    const part = { group, subgroup };
    if (!this.group(group, subgroup)?.nextCursor || this.pages.isAskedFor(part, false))
      return Promise.resolve(undefined);
    return this.fetch({ part, first: false });
  };
  /**
   * What is to be read again of the parts given, or of them all, and is not being read: the whole list (null), if a
   * read of its parts would not bring all that has changed; else those of them that are stale.
   */
  due(visible?: readonly PagePart[]): readonly (PagePart | null)[] {
    const { value } = this;
    if (!value) return [];
    if (value.stale) return this.pages.isAskedFor(null, true) ? [] : [null];
    return (visible ?? rowParts(value)).filter((part) => groupAt(value, part)?.stale && !this.pages.isReading(part));
  }
  refreshStale = async (visible?: readonly PagePart[]): Promise<void> => {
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
   * A read gave a work item that was held as before: where that moved it in the list, the list is to be read again, but
   * for what the read was of, a part of the list or the whole (null): that is as nerve has it now.
   */
  observeRead(before: Issue, after: Issue, of?: PagePart | null): void {
    if (of === null) return;
    const moved = movedPlaces(before, after, this.context);
    this.markPlacesStale(of ? moved.filter((place) => !place || pagePartKey(place) !== pagePartKey(of)) : moved);
  }
  /** A read of its own gave a work item: what its fields do not tell, whether it is in the list, only the list does. */
  observeConfirmed(issue: Issue): void {
    const { context } = this;
    if (issueMembership(issue, context) === undefined) this.markPlacesStale(issuePlaces(issue, context));
  }
  /** nerve no longer gives a work item, which the list still counts. */
  observeMissing(issue: Issue): void {
    this.markPlacesStale(issuePlaces(issue, this.context));
  }
  /** Nerve did not give the page or, without one, could not say what some work item of the list is. */
  fail(error: unknown, page?: WantedPage): void {
    if (!this.root.active || error instanceof SessionChangedError) return;
    if (page) this.failedReads.set(pageKey(page), { ...page, error });
    runInAction(() => {
      this.error = error;
    });
  }
  /** nerve has said what the work item is that failed for that reason; what else failed still stands. */
  clearVerificationError(error: unknown): void {
    if (this.error === error)
      runInAction(() => {
        this.error = [...this.failedReads.values()].at(-1)?.error;
      });
  }
  /** The places are to be read again; the whole list for one it has never had, which no read of its parts brings. */
  private markPlacesStale(places: readonly (PagePart | null)[]): void {
    if (!places.length) return;
    this.reconciled.confirm((value) => {
      const next = structuredClone(value);
      for (const place of places) (place ? (groupAt(next, place) ?? next) : next).stale = true;
      return next;
    });
  }
  /** The whole of it is to be read again, once: what has changed may be anywhere in it. */
  markStale(): void {
    this.reconciled.confirm((value) => ({ ...value, stale: true }));
  }
  markUnavailable(error: unknown): void {
    this.failedReads.clear();
    this.reconciled.invalidate();
    this.fail(error);
    this.markStale();
  }
  group(group = "", subgroup?: string): Group | undefined {
    const outer = this.value?.groups.get(group);
    return subgroup === undefined ? outer : outer?.subgroups?.get(subgroup);
  }
}
