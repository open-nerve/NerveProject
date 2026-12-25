/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { makeObservable, observable, runInAction } from "mobx";
import type { TLoader } from "@nerve/types";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { Reconciled } from "@/lib/reconciled";
import {
  confirmGroups,
  mergePages,
  pagePartKey,
  type ConfirmedIssueChange,
  type ListContext,
  type PageAnswer,
  type PagePart,
  type PagedGroups,
  type Group,
} from "@/lib/paged-groups";
import { replayGroups } from "@/lib/paged-groups.replay";
import { issueParts } from "@/lib/issue-membership";
import type { VerificationRound } from "../issue-verification";
import type { IIssueRootStore, IssueWriteScope } from "../root.store";
import { listCatalog, prepareListCatalog } from "./issue-list-catalog";
import { allowsRole, readPage, scopeRole, type IssueListScope, type ReadRequest } from "./issue-list-read";

/** What a read from its start reads again when it is of no one part. */
const WHOLE = "whole";
/** A page asked for: the first of part, or of the whole list, or the one after where part ends as it is sent. */
type WantedPage = Readonly<{ part: PagePart | null; first: boolean }>;
const keyOf = (part: PagePart | null) => (part ? pagePartKey(part) : WHOLE);

/** One immutable scope/query, retained when another list is selected. */
export class IssueListBinding {
  readonly reconciled = new Reconciled<PagedGroups>();
  /** The newest read out from the start of each part, or of the whole list: a promise that it has ended, either way. */
  private readonly starting = observable.map<string, Promise<void>>({}, { deep: false });
  /** How many reads from a start have begun: each voids the next page of what it reads again. */
  private starts = 0;
  /** The parts whose next page is asked for, from the asking until the page is in or has failed. */
  private readonly continuing = observable.map<string, symbol>();
  private permissionStale = false;
  private source = 0;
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
      this.starting.clear();
      this.continuing.clear();
    });
  }
  get value(): PagedGroups | undefined {
    return this.permissionStale ? undefined : this.reconciled.value;
  }
  private read(request: ReadRequest): Promise<PageAnswer> {
    return readPage(this, request, () => ++this.source);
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
    const wanted = JSON.stringify([keyOf(part), first]);
    try {
      const value = part && !first ? await this.readOn(part, current) : await this.readStart(part);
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
  /** Reads part, or the whole list, from its start. */
  private async readStart(part: PagePart | null): Promise<PagedGroups | undefined> {
    const key = keyOf(part);
    let end!: () => void;
    const ended = new Promise<void>((resolve) => {
      end = resolve;
    });
    ++this.starts;
    runInAction(() => this.starting.set(key, ended));
    const sent = this.root.readSerial;
    try {
      const read = () => this.read({ part, first: true, cursor: null, lower: null });
      const unread = this.reconciled.value === undefined || this.permissionStale;
      if (part === null && !unread) this.reconciled.invalidate();
      const value = await (part === null && unread
        ? this.reconciled.fetch(read)
        : this.reconciled.fetchPart(key, read, this.merge));
      if (value !== undefined) return value;
      // Voided by a deletion alone, a first page is sent again while it is still wanted, as nobody asks twice for a
      // stale part, nor for a list that shows nothing yet.
      const wanted = part ? this.group(part.group, part.subgroup)?.stale : this.value === undefined;
      const newest = this.root.active && this.starting.get(key) === ended;
      return wanted && newest && this.deletedSince(sent) ? await this.readStart(part) : undefined;
    } finally {
      if (this.root.active && this.starting.get(key) === ended) runInAction(() => this.starting.delete(key));
      end();
    }
  }
  /**
   * Reads part on from where it ends; gives the list as it is when part has no page more. A read of it from its start
   * replaces what it ends with: a page asked for while one is out, or overtaken by one, is sent once that has ended,
   * from where part ends then.
   */
  private async readOn(part: PagePart, current: () => boolean): Promise<PagedGroups | undefined> {
    const key = keyOf(part);
    const asked = Symbol(key);
    runInAction(() => this.continuing.set(key, asked));
    const send = async (): Promise<PagedGroups | undefined> => {
      if (!current()) return undefined;
      const start = this.starting.get(WHOLE) ?? this.starting.get(key);
      if (start) {
        await start;
        return send();
      }
      const held = this.group(part.group, part.subgroup);
      if (!held?.nextCursor) return this.value;
      const { starts } = this;
      const sent = this.root.readSerial;
      const request: ReadRequest = { part, first: false, cursor: held.nextCursor, lower: held.cursorBoundary };
      const value = await this.reconciled.fetchPart(key, () => this.read(request), this.merge);
      return value === undefined && (this.starts > starts || this.deletedSince(sent)) ? send() : value;
    };
    try {
      return await send();
    } finally {
      if (this.root.active && this.continuing.get(key) === asked) runInAction(() => this.continuing.delete(key));
    }
  }
  private readonly merge = (held: PagedGroups, answer: PagedGroups): PagedGroups =>
    mergePages(held, this.answer(answer), this.context);
  private deletedSince(serial: number): boolean {
    return this.root.deletedSince(serial, this.projectIDs, this.scope.workspaceID);
  }
  private answer(value: PagedGroups): PageAnswer {
    if (!value.read) throw new Error("Missing original page metadata");
    return { ...value, read: value.read };
  }
  /** Whether part is being read from its start, by itself or with the whole list. */
  isReading(part: PagePart): boolean {
    return this.starting.has(WHOLE) || this.starting.has(keyOf(part));
  }
  /**
   * What the list, or one part of it, is being read for: "init-loader", while the list has nothing to show; "mutation",
   * read again under what it shows; "pagination", the part's next page. A work item read again meanwhile is none of it.
   */
  loader(part?: PagePart): TLoader {
    if (!part) return this.starting.size ? (this.value ? "mutation" : "init-loader") : undefined;
    const key = keyOf(part);
    return this.continuing.has(key) ? "pagination" : this.starting.has(key) ? "mutation" : undefined;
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
        .filter(({ part, first }) => !(first ? this.starting : this.continuing).has(keyOf(part)))
        .map((page) => this.fetch(page))
    );
  };
  /** Asks for part's next page, once however often it is asked before that is in. */
  fetchNext = (group = "", subgroup?: string) => {
    const part = { group, subgroup };
    if (!this.group(group, subgroup)?.nextCursor || this.continuing.has(keyOf(part))) return Promise.resolve(undefined);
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
        ? replayGroups(value, change, this.answer(raw), this.context)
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
