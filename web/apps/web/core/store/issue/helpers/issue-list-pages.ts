/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";
import type { TLoader } from "@nerve/types";
import { mergePages, pagePartKey, type PageAnswer, type PagePart, type PagedGroups } from "@/lib/paged-groups";
import type { IssueListBinding } from "./issue-list-binding";
import { readPage, type ReadRequest } from "./issue-list-read";

/** What a read from its start reads again when it is of no one part. */
const WHOLE = "whole";
const keyOf = (part: PagePart | null) => (part ? pagePartKey(part) : WHOLE);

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
  private source = 0;
  constructor(private readonly list: IssueListBinding) {}
  /** The caller's permissions have changed: nothing sent under the ones before is waited for. */
  forget(): void {
    runInAction(() => {
      this.starting.clear();
      this.continuing.clear();
    });
  }
  private read(request: ReadRequest): Promise<PageAnswer> {
    return readPage(this.list, request, () => ++this.source);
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
    try {
      const read = () => this.read({ part, first: true, cursor: null, lower: null });
      const unread = list.value === undefined;
      if (part === null && !unread) list.reconciled.invalidate();
      const value = await (part === null && unread
        ? list.reconciled.fetch(read)
        : list.reconciled.fetchPart(key, read, this.merge));
      if (value !== undefined) return value;
      // Voided by a deletion alone, a first page is sent again while it is still wanted, as nobody asks twice for a
      // stale part, nor for a list that shows nothing yet.
      const wanted = part ? list.group(part.group, part.subgroup)?.stale : list.value === undefined;
      const newest = list.root.active && this.starting.get(key) === ended;
      return wanted && newest && list.deletedSince(sent) ? await this.first(part) : undefined;
    } finally {
      if (list.root.active && this.starting.get(key) === ended) runInAction(() => this.starting.delete(key));
      end();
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
      const value = await list.reconciled.fetchPart(key, () => this.read(request), this.merge);
      return value === undefined && (this.starts > starts || list.deletedSince(sent)) ? send() : value;
    };
    try {
      return await send();
    } finally {
      if (list.root.active && this.continuing.get(key) === asked) runInAction(() => this.continuing.delete(key));
    }
  }
  private readonly merge = (held: PagedGroups, answer: PagedGroups): PagedGroups =>
    mergePages(held, pageAnswer(answer), this.list.context);
  /** Whether part is being read from its start, by itself or with the whole list. */
  isReading(part: PagePart): boolean {
    return this.starting.has(WHOLE) || this.starting.has(keyOf(part));
  }
  /** Whether the first page of part or of the whole list, or part's next one, is asked for already. */
  isAskedFor(part: PagePart | null, first: boolean): boolean {
    return (first ? this.starting : this.continuing).has(keyOf(part));
  }
  /**
   * What the list, or one part of it, is being read for: "init-loader", while the list has nothing to show; "mutation",
   * read again under what it shows; "pagination", the part's next page. A work item read again meanwhile is none of it.
   */
  loader(part?: PagePart): TLoader {
    if (!part) return this.starting.size ? (this.list.value ? "mutation" : "init-loader") : undefined;
    const key = keyOf(part);
    return this.continuing.has(key) ? "pagination" : this.starting.has(key) ? "mutation" : undefined;
  }
}
