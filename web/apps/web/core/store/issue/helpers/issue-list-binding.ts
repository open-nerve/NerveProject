/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { makeObservable, observable, runInAction } from "mobx";
import type { TLoader } from "@nerve/types";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { Reconciled } from "@/lib/reconciled";
import {
  confirmGroups,
  pagePartKey,
  type ConfirmedIssueChange,
  type ListContext,
  type PagePart,
  type PagedGroups,
  type Group,
} from "@/lib/paged-groups";
import { replayGroups } from "@/lib/paged-groups.replay";
import { listTotal } from "@/lib/paged-groups.totals";
import { issueParts } from "@/lib/issue-membership";
import type { VerificationRound } from "../issue-verification";
import type { IIssueRootStore, IssueWriteScope } from "../root.store";
import { listCatalog, prepareListCatalog } from "./issue-list-catalog";
import { IssueListPages, pageAnswer } from "./issue-list-pages";
import { allowsRole, scopeRole, type IssueListScope } from "./issue-list-read";

/** A page asked for: the first of part, or of the whole list, or the one after where part ends as it is sent. */
type WantedPage = Readonly<{ part: PagePart | null; first: boolean }>;

/** One immutable scope/query, retained when another list is selected. */
export class IssueListBinding {
  readonly reconciled = new Reconciled<PagedGroups>();
  private readonly pages = new IssueListPages(this);
  private permissionStale = false;
  private visibleParts: readonly PagePart[] = [];
  get isVisible(): boolean {
    return this.visibleParts.length > 0;
  }
  get verifying(): boolean {
    return !this.permissionStale && this.root.verification.isVerifying(this);
  }
  setVisibleParts(parts: readonly PagePart[]): void {
    this.visibleParts = parts;
  }
  private readonly failedReads = new Map<string, WantedPage>();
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
  private async fetch({ part, first }: WantedPage, refreshing?: VerificationRound): Promise<PagedGroups | undefined> {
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
    const wanted = JSON.stringify([part && pagePartKey(part), first]);
    try {
      const value = part && !first ? await this.pages.next(part, current) : await this.pages.first(part);
      if (value === undefined) return undefined;
      if (!refreshing) await this.root.verification.drain(this, round);
      if (!current()) return undefined;
      if (part === null) this.failedReads.clear();
      else this.failedReads.delete(wanted);
      runInAction(() => {
        if (part === null) this.permissionStale = false;
        if (!this.failedReads.size) this.error = undefined;
      });
      return value;
    } catch (error) {
      if (this.root.active && !(error instanceof SessionChangedError))
        runInAction(() => {
          this.failedReads.set(wanted, { part, first });
          this.error = error;
        });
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
  retryFailed = async (): Promise<void> => {
    this.root.assertActive();
    if (this.permissionStale) {
      await this.fetchFirst();
      return;
    }
    if (await this.root.verification.retry(this)) return;
    const wanted = [...this.failedReads.values()];
    if (!wanted.length) {
      await this.fetchFirst();
      return;
    }
    await Promise.all(
      wanted
        // A next page waits for the reads from a start that are out: those begin first.
        .toSorted((a, b) => Number(b.first) - Number(a.first))
        .filter(({ part, first }) => !this.pages.isAskedFor(part, first))
        .map((page) => this.fetch(page))
    );
  };
  /** Asks for part's next page, once however often it is asked before that is in. */
  fetchNext = (group = "", subgroup?: string) => {
    const part = { group, subgroup };
    if (!this.group(group, subgroup)?.nextCursor || this.pages.isAskedFor(part, false))
      return Promise.resolve(undefined);
    return this.fetch({ part, first: false });
  };
  refreshStale = async (visible?: readonly PagePart[]): Promise<void> => {
    const value = this.reconciled.value;
    if (!value) return;
    const parts = visible
      ? visible.filter((part) => this.group(part.group, part.subgroup)?.stale)
      : [...value.groups].flatMap(([group, data]) =>
          data.subgroups
            ? [...data.subgroups].filter(([, cell]) => cell.stale).map(([subgroup]) => ({ group, subgroup }))
            : data.stale
              ? [{ group }]
              : []
        );
    await Promise.all(parts.map((part) => this.fetch({ part, first: true })));
  };
  acceptConfirmed(change: ConfirmedIssueChange, heldSources: ReadonlySet<number>): void {
    if (!this.root.active || (this.scope.scope === "project" && this.scope.empty)) return;
    this.reconciled.confirm((value, raw) => {
      const result = raw
        ? replayGroups(value, change, pageAnswer(raw), this.context)
        : confirmGroups(value, change, this.context, heldSources);
      for (const id of result.verifyIds) this.root.verification.require(id, this);
      return result.value;
    });
  }
  refreshVerification(round: VerificationRound): Promise<PagedGroups | undefined> {
    return this.fetch({ part: null, first: true }, round);
  }
  markVerificationStale(id?: string, error?: unknown): void {
    if (!this.root.active) return;
    if (error)
      runInAction(() => {
        this.error = error;
      });
    const issue = id ? this.root.issues.held(id) : undefined;
    if (issue) this.markMembershipStale(issue, issue);
    else
      this.reconciled.confirm((value) => {
        const next = structuredClone(value);
        for (const group of next.groups.values()) {
          group.stale = true;
          for (const cell of group.subgroups?.values() ?? []) cell.stale = true;
        }
        return next;
      });
  }
  clearVerificationError(error: unknown): void {
    if (this.error !== error) return;
    this.failedReads.clear();
    runInAction(() => {
      this.error = undefined;
    });
  }
  markMembershipStale(before: Issue | undefined, after: Issue | undefined): void {
    this.reconciled.confirm((value) => {
      const next = structuredClone(value);
      for (const part of issueParts(before, this.context).concat(issueParts(after, this.context))) {
        const group = next.groups.get(part.group);
        const cell = part.subgroup === undefined ? group : group?.subgroups?.get(part.subgroup);
        if (cell) cell.stale = true;
      }
      return next;
    });
  }
  markUnavailable(error: unknown): void {
    this.failedReads.clear();
    this.reconciled.invalidate();
    runInAction(() => {
      this.error = error;
    });
    this.reconciled.confirm((value) => {
      const next = structuredClone(value);
      for (const group of next.groups.values()) {
        group.stale = true;
        for (const cell of group.subgroups?.values() ?? []) cell.stale = true;
      }
      return next;
    });
  }
  group(group = "", subgroup?: string): Group | undefined {
    const outer = this.value?.groups.get(group);
    return subgroup === undefined ? outer : outer?.subgroups?.get(subgroup);
  }
}
