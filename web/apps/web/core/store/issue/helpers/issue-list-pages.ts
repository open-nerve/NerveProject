/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";
import type { TLoader } from "@nerve/types";
import { mayShare } from "@/lib/issue-list/issue-membership";
import type { Send } from "@/lib/reconciled";
import { mergePages, wasToHave, type Group, type PageAnswer, type PagedGroups } from "@/lib/issue-list/paged-groups";
import { groupAt } from "@/lib/issue-list/paged-groups.counters";
import { pagePartKey, type PagePart } from "@/lib/issue-list/paged-groups.refs";
import { makeUpTheList } from "@/lib/issue-list/paged-groups.totals";
import type { IssueListBinding } from "./issue-list-binding";
import { PageOvertaken, readPage, type ReadRequest } from "./issue-list-read";

/** What a read from its start reads again when it is of no one part. */
const WHOLE = "whole";
const keyOf = (part: PagePart | null) => (part ? pagePartKey(part) : WHOLE);
/** The most rows of a group nerve gives in a page. */
const MOST = 100;

/**
 * Whether a group read to its end shows as many work items as nerve counts in it: it does not where someone else has
 * moved one over the place that one of its pages ends at, in or out before the next was read.
 */
const addsUp = (group: Group | undefined): boolean => group?.nextCursor !== null || group.rows.length === group.total;

/** A read's own answer, as nerve gave it: never a value it was merged into. */
export function pageAnswer(value: PagedGroups): PageAnswer {
  if (!value.read) throw new Error("Missing original page metadata");
  return { ...value, read: value.read };
}

/** The pages of one list: which are read, from where, and what comes of one that another read overtakes. */
export class IssueListPages {
  /** The newest read out from the start of each part, or of the whole list: a promise that it has ended, either way. */
  private readonly starting = observable.map<string, Promise<void>>({}, { deep: false });
  /** How many reads from a start have begun: each voids the next page of what it reads again. */
  private starts = 0;
  /** The parts whose next page is asked for, from the asking until the page is in or has failed. */
  private readonly continuing = observable.map<string, symbol>();
  /** The number of the last page of the list to come (PageReadMeta.sourceID). */
  private readonly sources = { last: 0 };
  constructor(private readonly list: IssueListBinding) {}
  /** Nothing sent so far is waited for: the caller's permissions have changed, or the store keeps the list no longer. */
  forget(): void {
    runInAction(() => {
      this.starting.clear();
      this.continuing.clear();
    });
  }
  private read(request: ReadRequest): Promise<PageAnswer> {
    return readPage(this.list, request, this.sources);
  }
  /** Reads part, or the whole list, from its start. */
  async first(part: PagePart | null): Promise<PagedGroups | undefined> {
    const { list } = this;
    const key = keyOf(part);
    let end!: () => void;
    const ended = new Promise<void>((resolve) => {
      end = resolve;
    });
    ++this.starts;
    runInAction(() => this.starting.set(key, ended));
    const sent = list.root.readSerial;
    const held = part ? this.rows(part) : [];
    try {
      const unread = list.value === undefined;
      if (part === null && !unread) list.reconciled.invalidate();
      const value = await (part === null && unread
        ? list.reconciled.fetch(() => this.read({ part, first: true, cursor: null, lower: null }))
        : list.reconciled.fetchPages(key, (send, soFar) => this.toWhereItWas(part, send, soFar), this.merge));
      if (value !== undefined) {
        // Only the whole list says where to; read whole, a list has nothing left to say, and this ends there.
        if (part && this.hasLost(part, held, value)) list.markStale();
        return value;
      }
      // Voided by a deletion, the read of a list that shows nothing yet is sent again, as nobody asks for that twice;
      // a list that shows something is stale since the deletion, and read again for that.
      const newest = list.root.active && this.starting.get(key) === ended;
      return list.value === undefined && newest && list.deletedSince(sent) ? await this.first(part) : undefined;
    } catch (error) {
      // Asked for again at once, as nobody else will; begun anew, as what came before is in what nerve gives now.
      if (error instanceof PageOvertaken) return await this.first(part);
      // In the same turn as the read ends: a stale part neither being read nor refused is read again by itself.
      list.fail(error, { part, first: true });
      throw error;
    } finally {
      if (list.root.active && this.starting.get(key) === ended) runInAction(() => this.starting.delete(key));
      end();
    }
  }
  /** The IDs of the work items that part shows. */
  private rows({ group, subgroup }: PagePart): readonly string[] {
    return this.list.group(group, subgroup)?.rows.map(({ id }) => id) ?? [];
  }
  /**
   * Whether part, one of the list's groups, has been read again without one of the work items it held, and nobody has
   * told this tab why: someone else has moved it, and no other group is stale for it.
   */
  private hasLost(part: PagePart, held: readonly string[], value: PagedGroups): boolean {
    const { root, scope, context } = this.list;
    if (!scope.query.group_by) return false;
    const read = new Set(groupAt(value, part)?.rows.map(({ id }) => id));
    return held.some((id) => {
      const issue = read.has(id) ? undefined : root.issues.held(id);
      return !!issue && !root.verification.isMissing(id) && wasToHave(value, part, issue, context);
    });
  }
  /**
   * Reads part, or the whole list, from its start down to where the user has read, each of its parts on by itself. A
   * part whose pages do not fit together, as someone else has moved a work item over the place one ends at, is read
   * once more: once only, for it may change again however often it is read.
   */
  private async toWhereItWas(
    part: PagePart | null,
    send: Send<PagedGroups>,
    soFar: () => PagedGroups | undefined
  ): Promise<void> {
    const first = await send(() => this.readStart(part));
    // Given in one page, a part is of one piece, and has no more.
    const further = pageAnswer(first).read.rowParts.filter((one) => groupAt(first, one)?.nextCursor);
    const made = await this.readOn(further, send, soFar);
    const apart = further.filter((one) => made && !addsUp(groupAt(made, one)));
    if (!apart.length) return;
    await Promise.all(apart.map((one) => send(() => this.readStart(one))));
    await this.readOn(further, send, soFar);
  }
  /**
   * The first page of part, or of the whole list: a grouped list's own one of each group, but of one part as many rows as
   * it shows, if a page may hold them.
   */
  private readStart(part: PagePart | null): Promise<PageAnswer> {
    const { group_by, limit: own } = this.list.scope.query;
    const only = part ?? (group_by ? undefined : { group: "" });
    const limit = only && own !== undefined ? Math.max(own, Math.min(MOST, this.rows(only).length)) : own;
    return this.read({ part, first: true, cursor: null, lower: null, limit });
  }
  /**
   * Reads the parts on from their first pages to as many rows as they show the user; gives what the list would then
   * show. The rows read are those it would show by now, counted again once those missing have come: a page may give what
   * the user has moved away since it was asked for.
   */
  private async readOn(
    parts: readonly PagePart[],
    send: Send<PagedGroups>,
    soFar: () => PagedGroups | undefined
  ): Promise<PagedGroups | undefined> {
    for (;;) {
      const made = soFar();
      const further = parts.flatMap((part) => {
        const read = made && groupAt(made, part);
        const missing = this.rows(part).length - (read?.rows.length ?? 0);
        return read?.nextCursor && missing > 0 ? [this.readRows(part, read, missing, send)] : [];
      });
      if (!further.length) return made;
      // oxlint-disable-next-line no-await-in-loop -- How many are missing still is known once these are in.
      await Promise.all(further);
    }
  }
  /** Reads so many rows of part from where a page of it ends, by nerve's cursors, however few each page comes with. */
  private async readRows(part: PagePart, from: Group, count: number, send: Send<PagedGroups>): Promise<void> {
    let page: Group | undefined = from;
    let missing = count;
    while (page?.nextCursor && missing > 0) {
      const { nextCursor: cursor, cursorBoundary: lower } = page;
      const limit = Math.min(MOST, missing);
      // oxlint-disable-next-line no-await-in-loop -- Each page begins where the one before it ends.
      page = groupAt(await send(() => this.read({ part, first: false, cursor, lower, limit })), part);
      missing -= page?.rows.length ?? 0;
    }
  }
  /**
   * Reads part on from where it ends; gives the list as it is when part has no page more. A read of it from its start
   * replaces what it ends with: a page asked for while one is out, or overtaken by one, is sent once that has ended,
   * from where part ends then.
   */
  async next(part: PagePart, current: () => boolean): Promise<PagedGroups | undefined> {
    const { list } = this;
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
      const held = list.group(part.group, part.subgroup);
      if (!held?.nextCursor) return list.value;
      const { starts } = this;
      const sent = list.root.readSerial;
      const request: ReadRequest = { part, first: false, cursor: held.nextCursor, lower: held.cursorBoundary };
      let counted: number | undefined;
      const read = async () => {
        const answer = await this.read(request);
        counted = list.group(part.group, part.subgroup)?.total;
        return answer;
      };
      const value = await list.reconciled.fetchPart(key, read, this.merge);
      if (value === undefined) return this.starts > starts || list.deletedSince(sent) ? send() : undefined;
      const group = groupAt(value, part);
      const { query } = list.scope;
      // Somebody else has changed the cell, whose column and lane were counted before that, or a part that is not read.
      const isBehind =
        mayShare(query) && ((part.subgroup !== undefined && group?.total !== counted) || !makeUpTheList(value, query));
      // Read again from its start, which ends there whatever that brings (toWhereItWas).
      if (isBehind || !addsUp(group)) list.markStale(part);
      return value;
    };
    try {
      return await send();
    } catch (error) {
      if (error instanceof PageOvertaken) return await this.next(part, current);
      list.fail(error, { part, first: false });
      throw error;
    } finally {
      if (list.root.active && this.continuing.get(key) === asked) runInAction(() => this.continuing.delete(key));
    }
  }
  private readonly merge = (held: PagedGroups, answer: PagedGroups): PagedGroups =>
    mergePages(held, pageAnswer(answer), this.list.context);
  /** Whether part, or the whole list (null), is being read from its start: a part by itself or with the whole list. */
  isReading(part: PagePart | null): boolean {
    return this.starting.has(WHOLE) || this.starting.has(keyOf(part));
  }
  /** Whether a read that brings the first page of part, or of the whole list, is out already, or part's next page. */
  isAskedFor(part: PagePart | null, first: boolean): boolean {
    return first ? this.isReading(part) : this.continuing.has(keyOf(part));
  }
  /**
   * What the list is being read for: any of it, one part of it, or the list as a whole (null). "init-loader", while it
   * has nothing to show; "mutation", read again under what it shows; "pagination", the part's next page. A work item
   * read again meanwhile is none of it.
   */
  loader(part?: PagePart | null): TLoader {
    if (part && this.continuing.has(keyOf(part))) return "pagination";
    const out = part === undefined ? this.starting.size > 0 : this.starting.has(keyOf(part));
    return out ? (this.list.value ? "mutation" : "init-loader") : undefined;
  }
}
