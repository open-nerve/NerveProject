/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssuePage } from "@nerve/api-client";
import { expect, it } from "vitest";
import { listContext, listIssue } from "@/store/issue/fake-issues";
import {
  decodePage,
  markStale,
  mergePages,
  type Boundary,
  type Group,
  type PageAnswer,
  type PagedGroups,
} from "./paged-groups";
import { confirmGroups, type ConfirmedIssueChange } from "./paged-groups.changes";
import { counters, counterValue, groupAt, rowParts } from "./paged-groups.counters";
import { heldCounterSources } from "./paged-groups.evidence";
import { counterKey, counterPlace, pagePartKey, partCounter, type PagePart } from "./paged-groups.refs";
import { replayGroups } from "./paged-groups.replay";
import { groupTotal, laneTotal, listTotal } from "./paged-groups.totals";
import type { ProjectIssueQuery } from "./queries";

// What a list shows after any story of it: its reads and the user's changes are out at once, nerve does each and
// answers it when it will, and the answers come in any order. Nerve is played by Nerve below, which works out every
// list plainly from all that it has. Once nothing is out, each place of the list shows what nerve has, or says that it
// is to be read again.

/** Numbers that a seed tells: the same story each time. */
function chances(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  return { next, pick, is: (share: number) => next() < share, some: <T>(list: T[]) => list.filter(() => next() < 0.4) };
}
type Chances = ReturnType<typeof chances>;

const STATES = ["A", "B", "C"];
const PRIORITIES = ["urgent", "high", "none"] as const;
/** The priorities in nerve's order: a place that a page ends at names its own by the number here. */
const LEVELS = ["none", "low", "medium", "high", "urgent"];
const LABELS = ["L1", "L2"];
const PEOPLE = ["U1", "U2"];
const ME = "00000000-0000-4000-8000-000000000001";
type Field = "state_id" | "priority" | "label_id" | "assignee_id";
const FIELDS: Field[] = ["state_id", "priority", "label_id", "assignee_id"];
const isShared = (field: unknown) => field === "label_id" || field === "assignee_id";

function randomQuery({ is, pick }: Chances, isTogether = false): ProjectIssueQuery {
  const group_by = isTogether ? pick(FIELDS.filter(isShared)) : is(0.8) ? pick(FIELDS) : undefined;
  const sub_group_by = group_by && is(0.4) ? pick(FIELDS.filter((field) => field !== group_by)) : undefined;
  return {
    order_by: pick(["sort_order", "sort_order", "-updated_at", "-priority"] as const),
    ...(group_by && { group_by }),
    ...(sub_group_by && { sub_group_by }),
    ...(is(0.35) && { priority: ["urgent", "high"] as const }),
    ...(is(0.2) && { state_id: ["A", "B"] }),
    ...(is(0.15) && { sub_issue: false }),
  } as ProjectIssueQuery;
}

const several = (ids: string[]) => (ids.length ? ids : ["none"]);
const KEYS: Record<Field, (issue: Issue) => string[]> = {
  state_id: (issue) => [issue.state_id],
  priority: (issue) => [issue.priority],
  label_id: (issue) => several(issue.label_ids),
  assignee_id: (issue) => several(issue.assignee_ids),
};

/** Nerve, of one list: all its work items, and the list worked out from them each time it is asked for. */
class Nerve {
  readonly issues = new Map<string, Issue>();
  /** Those that mention the caller, which no work item's fields tell. */
  readonly mentions = new Set<string>();
  private clock = 0;
  constructor(
    readonly query: ProjectIssueQuery,
    private readonly chance: Chances
  ) {}
  /** The time now, later than any before. */
  now(): string {
    return new Date(Date.UTC(2026, 9, 28) + ++this.clock).toISOString();
  }
  put(issue: Issue): Issue {
    this.issues.set(issue.id, issue);
    return issue;
  }
  /** Where a work item stands in the order: what the order goes by, then its ID. */
  place(issue: Issue): Boundary {
    const { order_by } = this.query;
    if (order_by === "-updated_at") return { key: issue.updated_at, id: issue.id };
    if (order_by === "-priority") return { key: LEVELS.indexOf(issue.priority), id: issue.id };
    return { key: issue.sort_order, id: issue.id };
  }
  private compare(a: Boundary, b: Boundary): number {
    const up = a.key === b.key ? (a.id < b.id ? -1 : Number(a.id > b.id)) : a.key! < b.key! ? -1 : 1;
    return this.query.order_by?.startsWith("-") ? -up : up;
  }
  /** Whether the work item stands no further down than the place. */
  reaches(place: Boundary | null, issue: Issue): boolean {
    return place !== null && this.compare(this.place(issue), place) <= 0;
  }
  /** Whether the answer has every work item that stands where this one does in the part: of the whole, all it leaves out. */
  gives({ read, ...answer }: PageAnswer, part: PagePart, issue: Issue): boolean {
    const range = read.ranges.get(pagePartKey(this.query.group_by ? part : { group: "" }));
    if (!range) return read.part === null && !groupAt(answer, part);
    return !this.reaches(range.lower, issue) && (range.complete || this.reaches(range.upper, issue));
  }
  keys(issue: Issue, field: string | undefined): string[] {
    return field === undefined ? [""] : KEYS[field as Field](issue);
  }
  lists(issue: Issue): boolean {
    const { priority, state_id, mention_id, sub_issue } = this.query;
    return (
      issue.archived_at === null &&
      (!priority || priority.includes(issue.priority)) &&
      (!state_id || state_id.includes(issue.state_id)) &&
      (!mention_id || this.mentions.has(issue.id)) &&
      (sub_issue !== false || issue.parent_id === null)
    );
  }
  isIn(issue: Issue, { group, subgroup }: Partial<PagePart>): boolean {
    const { group_by, sub_group_by } = this.query;
    return (
      (group === undefined || this.keys(issue, group_by).includes(group)) &&
      (subgroup === undefined || this.keys(issue, sub_group_by).includes(subgroup))
    );
  }
  /** The work items of the list, or of a group, a lane or a cell of it, in its order. */
  rows(of: Partial<PagePart> = {}): Issue[] {
    return [...this.issues.values()]
      .filter((issue) => this.lists(issue) && this.isIn(issue, of))
      .toSorted((a, b) => this.compare(this.place(a), this.place(b)));
  }
  /** The keys of the groups, or of the lanes, that have a work item. */
  among(field: string): string[] {
    return [...new Set(this.rows().flatMap((issue) => this.keys(issue, field)))].toSorted();
  }
  /** The places that a work item is shown in, of those that have rows of their own. */
  parts(): PagePart[] {
    const { group_by, sub_group_by } = this.query;
    if (!group_by) return [{ group: "" }];
    return this.among(group_by).flatMap((group) =>
      sub_group_by ? this.among(sub_group_by).map((subgroup) => ({ group, subgroup })) : [{ group }]
    );
  }
  /** A page of the list, or of a group or a cell of it, from after there. */
  private page(of: Partial<PagePart>, limit: number, after: Boundary | null = null) {
    const all = this.rows(of);
    const rest = all.filter((issue) => !this.reaches(after, issue));
    const key = of.subgroup ?? of.group ?? "";
    return { key, total: all.length, data: rest.slice(0, limit), next_cursor: rest.length > limit ? "more" : null };
  }
  /** What nerve answers a read of the part from after there, or of the whole list. */
  answer(part: PagePart | null, after: Boundary | null, limit: number): IssuePage {
    const { group_by, sub_group_by } = this.query;
    if (!group_by) return this.page({}, limit, after);
    if (part) {
      const { group, subgroup } = part;
      const beside = { group_total: this.rows({ group }).length, subgroup_total: this.rows({ subgroup }).length };
      return { ...this.page(part, limit, after), list_total: this.rows().length, ...(sub_group_by && beside) };
    }
    const groups = this.among(group_by).map((group) => {
      if (!sub_group_by) return this.page({ group }, limit);
      const cells = this.among(sub_group_by).map((subgroup) => this.page({ group, subgroup }, limit));
      // an empty cell may be left out, or be there
      const subgroups = cells.filter((cell) => cell.total > 0 || this.chance.is(0.3));
      return { key: group, total: this.rows({ group }).length, subgroups };
    });
    const lanes = sub_group_by
      ? this.among(sub_group_by).map((subgroup) => ({ key: subgroup, total: this.rows({ subgroup }).length }))
      : undefined;
    return { total: this.rows().length, groups, ...(lanes && { subgroup_totals: lanes }) } as IssuePage;
  }
}

/** A change of the user's, sent; made once nerve has made it. */
type Write = {
  id: string;
  edit: (issue: Issue | undefined) => Issue | null;
  drop?: PagePart;
  before: ConfirmedIssueChange["beforeSnapshot"];
  sources: ReadonlySet<number>;
  made?: ConfirmedIssueChange;
  misled?: boolean;
};
/** A read, sent; answered once nerve has read it. Those changes confirmed since it was sent are made on its answer. */
type Read = {
  part: PagePart | null;
  first: boolean;
  lower: Boundary | null;
  since: ConfirmedIssueChange[];
  /** The last read answered as it was sent. */
  askedAfter: number;
  page?: IssuePage;
  /** Whether someone else has changed something since nerve answered it. */
  overtaken?: boolean;
};

/** What the stories did in all, so that none of what they check goes unseen. */
const seen = { sure: 0, unsure: 0, crossed: 0, dropped: 0, counted: 0 };

class Story {
  readonly chance: Chances;
  readonly nerve: Nerve;
  readonly limit: number;
  list!: PagedGroups;
  private source = 0;
  private made = 0;
  /** The work items as the tab last had them, by nerve's answers. */
  private readonly known = new Map<string, Issue>();
  private writes: Write[] = [];
  private reads: Read[] = [];
  /** Whether the tab has all that anyone else has changed: a read of the whole list since has brought it. */
  private isCurrent = false;
  /** Whether nerve has counted the whole list, for a page that is in, since anyone else last changed anything. */
  private isCounted = false;
  /** The counters of the places that are to be read again as their pages do not fit together (checkEnd). */
  private readonly apart = new Set<string>();
  /** Whether the list is as one read of all of it gave it, and the changes confirmed since left it. */
  private isOfOneRead = false;

  constructor(
    seed: number,
    /**
     * How often someone else changes a work item too, of which the tab hears nothing; whether the list is of those that
     * mention the caller; whether the user changes only those that the tab has; and whether the groups of the list may
     * share work items.
     */
    private readonly kind: { others?: number; mentions?: boolean; knownOnly?: boolean; together?: boolean } = {}
  ) {
    this.chance = chances(seed);
    const query = { ...randomQuery(this.chance, kind.together), ...(kind.mentions && { mention_id: [ME] }) };
    this.nerve = new Nerve(query, this.chance);
    this.limit = 1 + Math.floor(this.chance.next() * 4);
    for (let count = 4 + this.chance.next() * 10; count > 0; count--) this.nerve.put(this.newIssue());
    this.send({ part: null, first: true, lower: null });
    this.settle();
  }
  private get context() {
    return listContext(this.nerve.query);
  }
  private get order(): number {
    return Math.floor(this.chance.next() * 40);
  }
  private newIssue(): Issue {
    const { pick, is, some } = this.chance;
    const id = `i${this.made++}`;
    if (is(0.5)) this.nerve.mentions.add(id);
    return listIssue(id, this.order, {
      state_id: pick(STATES),
      priority: pick(PRIORITIES),
      label_ids: some(LABELS),
      assignee_ids: some(PEOPLE),
      parent_id: is(0.15) ? "parent" : null,
      updated_at: this.nerve.now(),
    });
  }

  /** What someone does to a work item. */
  private randomEdit(): Write["edit"] {
    const { pick, some } = this.chance;
    const edits: ((issue: Issue) => Partial<Issue> | null)[] = [
      () => ({ state_id: pick(STATES) }),
      () => ({ priority: pick(PRIORITIES) }),
      () => ({ label_ids: some(LABELS) }),
      () => ({ assignee_ids: some(PEOPLE) }),
      () => ({ sort_order: this.order }),
      (issue) => ({ parent_id: issue.parent_id ? null : "parent" }),
      () => ({ name: "Another name" }),
      () => ({ archived_at: this.nerve.now() }),
      () => null,
    ];
    const edit = pick(edits);
    return (issue) => {
      const changes = issue && edit(issue);
      return changes ? { ...issue, ...changes, updated_at: this.nerve.now() } : null;
    };
  }
  /** Drags a work item to a place of the list: it takes the values of the place, and stands where it was let go. */
  private dropInto({ group, subgroup }: PagePart): Write["edit"] {
    const { group_by, sub_group_by } = this.nerve.query;
    const order = this.order;
    const given = (field: string | undefined, key: string | undefined): Partial<Issue> => {
      if (field === "state_id") return { state_id: key };
      if (field === "priority") return { priority: key as Issue["priority"] };
      if (field === "label_id") return { label_ids: key === "none" ? [] : [key!] };
      return field === "assignee_id" ? { assignee_ids: key === "none" ? [] : [key!] } : {};
    };
    return (issue) =>
      issue
        ? {
            ...issue,
            ...given(group_by, group),
            ...given(sub_group_by, subgroup),
            sort_order: order,
            updated_at: this.nerve.now(),
          }
        : null;
  }
  /** The user changes a work item, wherever he has it from; one at a time each. */
  write(): void {
    const { is, pick } = this.chance;
    const sources = heldCounterSources(this.list);
    if (is(0.12)) {
      const issue = this.newIssue();
      const edit = () => ({ ...issue, updated_at: this.nerve.now() });
      this.writes.push({ id: issue.id, edit, before: { kind: "absent" }, sources });
      return;
    }
    const all = this.kind.knownOnly ? this.known : this.nerve.issues;
    const free = [...all.keys()].filter((id) => !this.writes.some((write) => write.id === id));
    if (!free.length) return;
    const id = pick(free);
    const issue = this.known.get(id);
    const before = issue ? ({ kind: "known", issue } as const) : ({ kind: "unknown" } as const);
    const drop = is(0.2) && issue?.archived_at === null ? pick(rowParts(this.list)) : undefined;
    this.writes.push({ id, edit: drop ? this.dropInto(drop) : this.randomEdit(), drop, before, sources });
  }
  /** Someone else changes one, or makes one. */
  private meddle(): void {
    const { is, pick } = this.chance;
    this.isCurrent = false;
    this.isCounted = false;
    for (const read of this.reads) if (read.page) read.overtaken = true;
    if (is(0.2) || !this.nerve.issues.size) {
      this.nerve.put(this.newIssue());
      return;
    }
    // now and then what the user has just changed, which nerve has not yet said
    const mine = this.writes.map((write) => write.id).filter((one) => this.nerve.issues.has(one));
    const id = pick(mine.length && is(0.5) ? mine : [...this.nerve.issues.keys()]);
    const after = this.randomEdit()(this.nerve.issues.get(id));
    if (after) this.nerve.put(after);
    else this.nerve.issues.delete(id);
  }

  /** Whether places of the list may share a work item: a page of one then has the count of the whole list too. */
  private get isTogether(): boolean {
    const { group_by, sub_group_by } = this.nerve.query;
    return isShared(group_by) || isShared(sub_group_by);
  }
  private send(asked: Pick<Read, "part" | "first" | "lower">): void {
    const read: Read = { ...asked, since: [], askedAfter: this.source };
    // A read of the whole list takes over from all those out: their answers are not taken up.
    if (read.part === null) this.reads = [];
    this.reads.push(read);
  }
  /** Reads again what the list says is stale, or a part's next page, or the whole list: what the page may do then. */
  read(): void {
    const { is, pick } = this.chance;
    if (this.reads.some((read) => read.part === null)) return;
    const parts = rowParts(this.list).filter(
      (part) => !this.reads.some((read) => read.part && samePart(read.part, part))
    );
    const stale = parts.filter((part) => groupAt(this.list, part)?.stale);
    // Places that may share a work item are read again together: one read alone would not say how many there are.
    if (this.list.stale || (this.isTogether && stale.length) || is(this.kind.others ? 0.45 - this.kind.others : 0.15))
      return this.send({ part: null, first: true, lower: null });
    if (stale.length && is(0.8)) return this.send({ part: pick(stale), first: true, lower: null });
    const more = parts.filter((part) => groupAt(this.list, part)?.nextCursor);
    if (!more.length) return;
    this.sendNext(pick(more));
  }

  private sendNext(part: PagePart): void {
    this.send({ part, first: false, lower: groupAt(this.list, part)!.cursorBoundary });
  }

  /** Something out goes on: nerve does it, or its answer comes. */
  goOn(): void {
    const out = this.chance.pick([...this.writes, ...this.reads]);
    if (!out) return;
    if ("edit" in out) return out.made ? this.confirm(out, out.made) : this.make(out);
    if (out.page) return this.receive(out, out.page);
    out.page = structuredClone(this.nerve.answer(out.part, out.lower, this.limit));
  }
  private make(write: Write): void {
    const { id, before, drop } = write;
    // changed by someone else since the tab had it, it was elsewhere than the tab says: nothing tells the list so
    const misled = before.kind === "known" && before.issue.updated_at !== this.nerve.issues.get(id)?.updated_at;
    if (misled) write.misled = true;
    const after = write.edit(this.nerve.issues.get(id));
    if (after) this.nerve.put(after);
    else this.nerve.issues.delete(id);
    if (this.reads.length) seen.crossed++;
    // someone else has deleted it, or put it where it is not listed: nothing was dropped
    const dropped = drop && after && after.archived_at === null ? drop : undefined;
    write.made = { id, beforeSnapshot: before, after, ...(dropped && { drop: dropped }) };
  }
  private confirm(write: Write, change: ConfirmedIssueChange): void {
    this.writes = this.writes.filter((one) => one !== write);
    const { value, verifyIds } = confirmGroups(this.list, change, this.context, write.sources);
    this.checkHidden(this.list, value, change);
    this.checkPast(this.list, value, change);
    this.list = verifyIds.length ? { ...value, stale: true } : value;
    if (write.misled) this.isCurrent = this.isCounted = false;
    for (const read of this.reads) {
      read.since.push(change);
      if (write.misled) read.overtaken = true;
    }
    if (change.after) this.known.set(change.id, change.after);
    else this.known.delete(change.id);
    if (change.drop && !this.list.stale) this.checkDropped(change);
  }
  private receive(read: Read, page: IssuePage): void {
    const { part, first, lower, since, askedAfter } = read;
    this.reads = this.reads.filter((one) => one !== read);
    const held = this.list as PagedGroups | undefined;
    const lanes = part ? [] : [...(held?.subgroupTotals?.keys() ?? [])];
    const answer: PageAnswer = decodePage(
      page,
      {
        sourceID: ++this.source,
        askedAfter,
        part: this.nerve.query.group_by ? part : null,
        first,
        rowParts: held && !part ? rowParts(held) : [],
        resetCounters: lanes.map((subgroup) => ({ kind: "subgroup", subgroup })),
        ranges: new Map(part ? [[pagePartKey(part), { lower, upper: null, complete: false }]] : []),
      },
      this.context
    );
    let value = held ? mergePages(held, answer, this.context) : answer;
    let settled = true;
    for (const change of since) {
      const again = replayGroups(value, change, answer, this.context);
      if (since.find(({ id }) => id === change.id) === change) this.checkUntold(value, again.value, change, answer);
      value = again.value;
      settled &&= again.verifyIds.length === 0;
    }
    if (held) this.checkRead(held, value, read, page);
    this.list = settled ? value : { ...value, stale: true };
    this.checkEnd(part);
    if (part === null) this.isCurrent = !read.overtaken;
    if (!read.overtaken) this.isCounted = true;
    this.isOfOneRead = part === null;
    for (const issue of rowsOf(page))
      if ((this.known.get(issue.id)?.updated_at ?? "") < issue.updated_at) this.known.set(issue.id, issue);
  }

  /**
   * A place read to its end that shows another number of work items than nerve counts there is read again, as the store
   * has it (IssueListPages): one has come to where the user had read already, past the page that would have had it.
   */
  private checkEnd(part: PagePart | null): void {
    if (!part) return this.apart.clear();
    const { nextCursor, rows, total } = groupAt(this.list, part)!;
    // without groups, the page counts the whole list too
    const theirs = [partCounter(part), ...(this.nerve.query.group_by ? [] : [{ kind: "outer" } as const])].map(
      counterKey
    );
    for (const key of theirs) this.apart.delete(key);
    if (nextCursor !== null || rows.length === total) return;
    for (const key of theirs) this.apart.add(key);
    this.list = markStale(this.list, [part]);
  }

  /** All that is out goes on to its end. */
  settle(): void {
    while (this.writes.length || this.reads.length) this.goOn();
  }
  tell(steps: number): void {
    for (let step = 0; step < steps; step++) {
      const roll = this.chance.next();
      if (roll < 0.3) this.write();
      else if (roll < 0.45) this.read();
      else if (roll < 0.95) this.goOn();
      else {
        this.settle();
        this.check();
      }
      if (this.kind.others && this.chance.is(this.kind.others)) this.meddle();
    }
    this.settle();
    this.check();
    // read again as a whole, it is right, whatever has come between
    this.send({ part: null, first: true, lower: null });
    this.settle();
    expect(isStale(this.list)).toBe(false);
    this.check();
  }

  /**
   * The next page of every place that has one is asked for at once, or the whole list where it is stale or read to its
   * end; the user changes something meanwhile, or someone else does; and all is answered, in any order.
   */
  readAtOnce(): void {
    const { is } = this.chance;
    const more = isStale(this.list) ? [] : rowParts(this.list).filter((part) => groupAt(this.list, part)?.nextCursor);
    for (const part of more) this.sendNext(part);
    if (!more.length) this.send({ part: null, first: true, lower: null });
    while (this.writes.length || this.reads.length) {
      if (is(0.1)) this.write();
      if (is(0.1)) this.meddle();
      this.goOn();
    }
    this.check();
  }

  /** A work item dropped in a place is shown there, however far down the place has been read. */
  private checkDropped({ id, after, drop }: ConfirmedIssueChange): void {
    const group = groupAt(this.list, drop!);
    // unless it has been changed again since, or is one that the list leaves out
    if (!group || group.stale || !after || this.nerve.issues.get(id) !== after) return;
    if (!this.nerve.lists(after) || !this.nerve.isIn(after, drop!)) return;
    seen.dropped++;
    expect(group.rows.map((row) => row.id)).toContain(id);
  }
  /** Where the list has the work item as someone else has left it since, the change is past: it changes nothing. */
  private checkPast(before: PagedGroups, after: PagedGroups, { id, after: issue }: ConfirmedIssueChange): void {
    const isPast = (part: PagePart) =>
      !!issue && groupAt(before, part)!.rows.some((row) => row.id === id && row.updatedAt > issue.updated_at);
    const past = rowParts(before).filter(isPast);
    const evidence = (list: PagedGroups, part: PagePart) => list.counterEvidence?.get(counterKey(partCounter(part)));
    for (const part of past) {
      expect(groupAt(after, part)).toEqual(groupAt(before, part));
      expect(evidence(after, part)).toEqual(evidence(before, part));
    }
    if (past.length && this.isOfOneRead) expect(after).toBe(before);
  }
  /** A change hides no other work item, nor its own where that stays in its place. */
  private checkHidden(before: PagedGroups, after: PagedGroups, { id, after: issue }: ConfirmedIssueChange): void {
    const place = issue && this.nerve.place(issue);
    for (const part of rowParts(before)) {
      const shown = groupAt(after, part)!.rows.map((row) => row.id);
      const stays = (key: unknown) =>
        !!issue && place?.key === key && this.nerve.lists(issue) && this.nerve.isIn(issue, part);
      const due = groupAt(before, part)!.rows.filter((row) => row.id !== id || stays(row.key));
      expect(shown, `the rows of ${pagePartKey(part)} after a change of ${id}`).toEqual(
        expect.arrayContaining(due.map((row) => row.id))
      );
    }
  }
  /**
   * Where a read's answer does not show the work item of the first change made on it, the change moves no other row, and
   * puts that one only where nerve has it by then, takes it only from where nerve does not. It moves none at all where
   * the place is stale for it, but for an answer that would have shown the work item there: nerve gave it before that.
   */
  private checkUntold(before: PagedGroups, after: PagedGroups, change: ConfirmedIssueChange, answer: PageAnswer): void {
    const { nerve } = this;
    const { id, after: issue } = change;
    if (this.kind.others || rowParts(answer).some((part) => groupAt(answer, part)!.rows.some((row) => row.id === id)))
      return;
    const isIn = (part: PagePart) => !!issue && nerve.lists(issue) && nerve.isIn(issue, part);
    const others = ({ rows }: Group) => rows.filter((row) => row.id !== id);
    const isTold = [...rowParts(answer), ...rowParts(after)].some(
      (part) => isIn(part) && nerve.gives(answer, part, issue!)
    );
    for (const part of rowParts(before)) {
      const [was, is] = [groupAt(before, part)!, groupAt(after, part)!];
      if (is.stale && !was.stale && !isTold) expect(is.rows, `the rows of ${pagePartKey(part)}`).toEqual(was.rows);
      expect(others(is), `the other rows of ${pagePartKey(part)} after a change of ${id}`).toEqual(others(was));
      const isShown = is.rows.length > others(is).length;
      if (isShown === was.rows.length > others(was).length) continue;
      // the place shows as far as it has been read, or as a work item has been dropped in it
      const isDue = isIn(part) && (is.nextCursor === null || nerve.reaches(is.boundary, issue!));
      expect(isShown, `${id} in ${pagePartKey(part)}`).toBe(isDue);
    }
  }
  /** What a read says is of its part alone; no place that the list has had is gone; none is stale that need not be. */
  private checkRead(before: PagedGroups, after: PagedGroups, { part, first, since }: Read, page: IssuePage): void {
    const grouped = this.nerve.query.group_by !== undefined;
    for (const other of rowParts(before)) {
      const group = groupAt(after, other);
      expect(group, `${pagePartKey(other)} after a read`).toBeDefined();
      if (part && grouped && !samePart(part, other)) expect(group).toEqual(groupAt(before, other));
    }
    for (const lane of before.subgroupTotals?.keys() ?? []) expect(after.subgroupTotals?.has(lane)).toBe(true);
    if (part && grouped) {
      // the counts of what it is in too, where those of its groups do not tell them
      const total = this.isTogether ? page.list_total : before.total;
      if (!since.length) expect(after.total).toBe(total);
      if (since.length || !this.isTogether || part.subgroup === undefined) return;
      expect(after.groups.get(part.group)!.total).toBe(page.group_total);
      expect(after.subgroupTotals!.get(part.subgroup)).toBe(page.subgroup_total);
      return;
    }
    // it shows each work item changed meanwhile, as it was or as it is
    const told = since.every(
      (change) => change.beforeSnapshot.kind === "known" && rowsOf(page).some((row) => row.id === change.id)
    );
    if (first && told && !this.kind.mentions && !this.kind.others) expect(isStale(after)).toBe(false);
  }
  /** Each place shows what nerve has, or is stale; and what is counted together, unless one of its places is. */
  check(): void {
    const { list, nerve } = this;
    // Whatever else has changed since each of the places was read, the page of any of them has counted this after it.
    if (this.isTogether && this.isCounted && !isStale(list)) {
      seen.counted++;
      expect(list.total, "nerve's own count of the list").toBe(nerve.rows().length);
    }
    if (this.kind.others && !this.isCurrent) return;
    const { query } = nerve;
    // Each count, shown or not, is nerve's of all but those that what it was counted by does not tell of: of these it
    // has counted any or none. That of a place whose pages do not fit together says nothing until it is read again.
    for (const ref of this.kind.mentions || list.stale ? [] : counters(list)) {
      if (this.apart.has(counterKey(ref))) continue;
      const facts = [...(list.counterEvidence?.get(counterKey(ref))?.confirmed ?? [])];
      const untold = facts.flatMap(([id, fact]) => (fact.member === undefined ? [id] : []));
      const told = nerve.rows(query.group_by ? counterPlace(ref) : {}).filter((issue) => !untold.includes(issue.id));
      const more = counterValue(list, ref) - told.length;
      expect(more >= 0 && more <= untold.length, `${counterKey(ref)}: ${more} more, ${untold.length} untold`).toBe(
        true
      );
    }
    const parts = [
      ...rowParts(list),
      ...nerve.parts().filter((part) => !groupAt(list, part) && nerve.rows(part).length),
    ];
    const isSure = (part: PagePart) => !list.stale && !!groupAt(list, part) && !groupAt(list, part)!.stale;
    if (list.stale) return void seen.unsure++;
    for (const part of parts) {
      const group = groupAt(list, part);
      // a place that the list does not have says that it has nothing there
      expect(group ?? "no work item", pagePartKey(part)).not.toBe("no work item");
      if (!group || group.stale) {
        seen.unsure++;
        continue;
      }
      seen.sure++;
      const theirs = nerve.rows(query.group_by ? part : {});
      expect(group.total, `the count of ${pagePartKey(part)}`).toBe(theirs.length);
      const shown = group.rows.map((row) => row.id);
      const due = group.nextCursor === null ? theirs : theirs.filter((row) => nerve.reaches(group.cursorBoundary, row));
      // beside those read, only work items dropped there, each in its place
      const ids = theirs.filter((row) => due.includes(row) || shown.includes(row.id)).map((row) => row.id);
      expect(shown, `the rows of ${pagePartKey(part)}`).toEqual(ids);
    }
    if (!parts.every(isSure)) return;
    expect(listTotal(list, query), "the count of the list").toBe(nerve.rows().length);
    if (!query.sub_group_by) return;
    for (const group of new Set(parts.map((part) => part.group)))
      expect(groupTotal(list.groups.get(group)!, query), `the count of ${group}`).toBe(nerve.rows({ group }).length);
    for (const lane of new Set(parts.map((part) => part.subgroup!)))
      expect(laneTotal(list, lane, query), `the count of the lane ${lane}`).toBe(nerve.rows({ subgroup: lane }).length);
  }
}
const isStale = (list: PagedGroups) => !!list.stale || rowParts(list).some((part) => groupAt(list, part)?.stale);
const samePart = (one: PagePart, other: PagePart) => pagePartKey(one) === pagePartKey(other);
const rowsOf = (page: IssuePage): Issue[] =>
  (page.groups ?? [page]).flatMap((group) =>
    "subgroups" in group && group.subgroups ? group.subgroups.flatMap((cell) => cell.data) : (group.data ?? [])
  );

/** Tells the stories of so many seeds, each named by its own where it fails. */
function tell(from: number, count: number, story: (seed: number) => void) {
  for (let seed = from; seed < from + count; seed++)
    try {
      story(seed);
    } catch (error) {
      throw new Error(`The story of seed ${seed}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
}

it("shows what nerve has, or says that it is stale, however the user's changes and the reads cross", () => {
  tell(1, 300, (seed) => new Story(seed).tell(80));
  expect(seen.sure).toBeGreaterThan(seen.unsure);
  expect(Math.min(seen.crossed, seen.dropped)).toBeGreaterThan(300);
});
it("shows what nerve has, or says that it is stale, where the fields of a work item do not tell if it is in", () => {
  tell(1001, 100, (seed) => new Story(seed, { mentions: true }).tell(80));
});
it.each([0.05, 0.4])("shows what someone else has changed (%f) from the next read of the whole list on", (others) => {
  // among these are the few where the user moves the last one out that nerve has counted, and then one more
  tell(2_001_401, 400, (seed) => new Story(seed, { others }).tell(80));
});
it("is never stale where nothing crosses: each change is confirmed before the next is sent or anything is read", () => {
  tell(3001, 100, (seed) => {
    const story = new Story(seed, { knownOnly: true });
    for (let step = 0; step < 60; step++) {
      if (story.chance.is(0.7)) story.write();
      else story.read();
      story.settle();
      expect(isStale(story.list)).toBe(false);
      story.check();
    }
  });
});
it("has the whole list's count as nerve last counted it, whichever of the pages that brought it is in last", () => {
  tell(4001, 300, (seed) => {
    const story = new Story(seed, { others: 0.1, together: true });
    for (let round = 0; round < 25; round++) story.readAtOnce();
  });
  expect(seen.counted).toBeGreaterThan(1000);
});
