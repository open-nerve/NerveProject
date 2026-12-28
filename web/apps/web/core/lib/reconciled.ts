/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getObserverTree, makeObservable, observable, runInAction } from "mobx";
// lib
import { SessionChangedError } from "@/lib/auth/token-manager";

/**
 * A change nerve confirmed, as it makes a value: an idempotent function of the value (made on a value that has it
 * already, it changes nothing), so it can be made again on a fetch's answer, which may have it or not.
 * On replay, answered is the untouched read result, before merging or making any changes; direct confirmation
 * supplies only value. A partial read's proof therefore never includes values retained from other parts.
 */
export type Change<V> = (value: V, answered?: V) => V;

/** Sends one of the requests of a read that takes several, and gives its answer once the read has taken it up. */
export type Send<V> = (request: () => Promise<V>) => Promise<V>;

/** A read of one part, out. */
type PartRead<V> = {
  /** What it makes of the value held as it ends: each answer merged, and each change confirmed since the first. */
  readonly steps: ((value: V) => V)[];
  /** The changes confirmed while a request is out, for each request that is: they are made again on its answer. */
  readonly out: Set<Change<V>[]>;
};

/** The answers written so far, of every Reconciled value: each fetch's answer written takes the next number. */
let answersWritten = 0;

/**
 * One value a store shows of what nerve holds (a list, a map, a document), reconciled between its fetches and the
 * changes nerve confirmed (v0 design 7.7): only the newest fetch writes, and the changes nerve confirmed while it was
 * out are made again on its answer, in the order nerve confirmed them, as the answer may have been read before them.
 * A change to a value not fetched yet changes nothing: the fetch brings the whole value. Nothing here queues: a store
 * sends its changes one at a time (one-at-a-time.ts), and confirms each once nerve has answered it.
 */
export class Reconciled<V> {
  /** The value, once fetched. */
  value: V | undefined = undefined;
  /**
   * When nerve's answer the value shows was written, as the order of the answers written (0 until fetched): of two
   * values holding the same thing (a project in its list and in its own read), the greater was answered last.
   */
  answeredAt = 0;
  /** The sequence number of the newest fetch, the one fetch that may write. */
  private newestFetch = 0;
  /**
   * The changes nerve confirmed while the newest fetch is out, in the order confirmed; undefined once it has ended (an
   * older fetch still out writes nothing).
   */
  private changesDuringFetch: Change<V>[] | undefined = undefined;
  /** The newest read of each part, while it is out: the one read of the part that may write. */
  private readonly parts = new Map<string, PartRead<V>>();

  constructor() {
    makeObservable(this, { value: observable.ref, answeredAt: observable });
  }

  /**
   * Fetches the value with read, and shows it with the changes nerve confirmed meanwhile; gives what it shows. A fetch
   * that a newer one overtook gives undefined whatever its answer, a failure too, and writes nothing: the newer fetch
   * decides what the store shows. A change of session while it is out is no failure either: the new session's stores
   * fetch their own (store-provider.tsx), and this one gives undefined. Any other failure of the newest fetch fails
   * it, and the value stays as it was.
   */
  async fetch(read: () => Promise<V>): Promise<V | undefined> {
    this.invalidate();
    const sequence = this.newestFetch;
    const changes: Change<V>[] = [];
    this.changesDuringFetch = changes;
    try {
      const fetched = await read();
      if (sequence !== this.newestFetch) return undefined;
      const value = changes.reduce<V>((made, change) => change(made, fetched), fetched);
      runInAction(() => {
        this.value = value;
        this.answeredAt = ++answersWritten;
      });
      return value;
    } catch (error) {
      if (sequence !== this.newestFetch || error instanceof SessionChangedError) return undefined;
      throw error;
    } finally {
      if (sequence === this.newestFetch) this.changesDuringFetch = undefined;
    }
  }

  /**
   * Reads one part of an already fetched value in one request. The newest read of each part owns its changes;
   * independent parts merge into the value held when they answer, then replay their confirmations with the original
   * read as proof. A whole fetch or invalidate supersedes every older part, including its failures.
   */
  fetchPart(part: string, read: () => Promise<V>, merge: (held: V, answer: V) => V): Promise<V | undefined> {
    return this.fetchPages(part, (send) => send(read), merge);
  }

  /**
   * Reads one part in as many requests as read sends, and shows it once read has ended: what is shown is then what it
   * would be had each answer been written as it came (fetchPart), the changes confirmed in between made on it. Read can
   * ask what that is so far, to tell whether its answers fit together. Nothing is sent, nor written, once another read
   * or invalidate has taken over.
   */
  async fetchPages(
    part: string,
    read: (send: Send<V>, soFar: () => V | undefined) => Promise<unknown>,
    merge: (held: V, answer: V) => V
  ): Promise<V | undefined> {
    if (this.value === undefined) return undefined;
    const reading: PartRead<V> = { steps: [], out: new Set() };
    this.parts.set(part, reading);
    const current = () => this.parts.get(part) === reading;
    const send: Send<V> = async (request) => {
      if (!current()) throw new Error("Another read has taken over");
      const changes: Change<V>[] = [];
      reading.out.add(changes);
      let answer: V;
      try {
        answer = await request();
      } finally {
        reading.out.delete(changes);
      }
      // In the same turn as the changes stop being gathered: one confirmed from now on is a step after this one.
      reading.steps.push((value) => changes.reduce<V>((made, change) => change(made, answer), merge(value, answer)));
      return answer;
    };
    const soFar = () =>
      this.value === undefined ? undefined : reading.steps.reduce<V>((made, step) => step(made), this.value);
    try {
      await read(send, soFar);
      const value = current() ? soFar() : undefined;
      if (value === undefined) return undefined;
      runInAction(() => {
        this.value = value;
        this.answeredAt = ++answersWritten;
      });
      return value;
    } catch (error) {
      if (!current() || error instanceof SessionChangedError) return undefined;
      throw error;
    } finally {
      if (current()) this.parts.delete(part);
    }
  }

  /** Supersedes outstanding whole/part reads without fetching, changing the held value, or clearing its stale flag. */
  invalidate(): void {
    ++this.newestFetch;
    this.changesDuringFetch = undefined;
    this.parts.clear();
  }

  /** A confirmed change applies to the held value and is saved for every current whole/part read's answer. */
  confirm(change: Change<V>): void {
    runInAction(() => {
      if (this.value !== undefined) this.value = change(this.value);
    });
    this.keep(change);
  }

  /** Accept an independent answer, retaining the same merge during every outstanding read. */
  receive(answer: V, choose: (held: V | undefined, answer: V) => V): V {
    const merge = (held: V | undefined) => choose(held, answer);
    const value = merge(this.value);
    runInAction(() => {
      this.value = value;
      this.answeredAt = ++answersWritten;
    });
    this.keep(merge);
    return value;
  }

  /** Saves a change made on the held value for every read out, whose answers may have been given before it. */
  private keep(change: Change<V>): void {
    this.changesDuringFetch?.push(change);
    for (const { steps, out } of this.parts.values()) {
      for (const changes of out) changes.push(change);
      if (steps.length) steps.push((value) => change(value));
    }
  }
}

/** A Reconciled value for each key (for one, a workspace's id): each key has its own newest fetch. */
export class ReconciledByKey<V> {
  private readonly entries = observable.map<string, Reconciled<V>>({}, { deep: false });

  /** The key's value, once fetched; nothing for no key. */
  get(key: string | undefined): V | undefined {
    return key === undefined ? undefined : this.entries.get(key)?.value;
  }

  /** When the key's value was answered (Reconciled.answeredAt); 0 for a key not fetched. */
  answeredAt(key: string): number {
    return this.entries.get(key)?.answeredAt ?? 0;
  }

  /** The values of the keys fetched, whatever their keys (for one, to find an item in any of them). */
  values(): V[] {
    return [...this.entries.values()].flatMap((entry) => (entry.value === undefined ? [] : [entry.value]));
  }

  /** How many keys are held. */
  get size(): number {
    return this.entries.size;
  }

  /** The keys fetched, the one answered last first. */
  latest(): string[] {
    return [...this.entries.entries()]
      .filter(([, entry]) => entry.value !== undefined)
      .toSorted(([, one], [, other]) => other.answeredAt - one.answeredAt)
      .map(([key]) => key);
  }

  /** Whether what is shown now follows the key's value. */
  isFollowed(key: string): boolean {
    const entry = this.entries.get(key);
    return !!entry && !!getObserverTree(entry, "value").observers;
  }

  /** The key is one not fetched. */
  forget(key: string): void {
    runInAction(() => {
      this.entries.delete(key);
    });
  }

  /** Fetches the key's value with read (Reconciled.fetch). */
  fetch(key: string, read: () => Promise<V>): Promise<V | undefined> {
    return this.entry(key).fetch(read);
  }

  /**
   * Reads one part of the key's value, once fetched, with read, and merges it in (Reconciled.fetchPart); for a key not
   * fetched yet there is nothing a part could extend: it gives undefined, reads nothing and holds no entry for it.
   */
  fetchPart(
    key: string,
    part: string,
    read: () => Promise<V>,
    merge: (held: V, answer: V) => V
  ): Promise<V | undefined> {
    const entry = this.entries.get(key);
    return entry ? entry.fetchPart(part, read, merge) : Promise.resolve(undefined);
  }

  receive(key: string, answer: V, choose: (held: V | undefined, answer: V) => V): V {
    return this.entry(key).receive(answer, choose);
  }

  /** A change nerve confirmed to the key's value (Reconciled.confirm); for no key, there is nothing it could change. */
  confirm(key: string | undefined, change: Change<V>): void {
    if (key !== undefined) this.entries.get(key)?.confirm(change);
  }

  private entry(key: string): Reconciled<V> {
    const held = this.entries.get(key);
    if (held) return held;
    const entry = new Reconciled<V>();
    runInAction(() => {
      this.entries.set(key, entry);
    });
    return entry;
  }
}

/** An item of a list nerve gives, which its id names. The changes below make such a list. */
type Listed = { id: string };

/** The items nerve made, before the list, but for those it lists already. */
export const prepended =
  <T extends Listed>(items: T[]): Change<T[]> =>
  (list) => [...items.filter((item) => !list.some((listed) => listed.id === item.id)), ...list];

/** The item as nerve gave it, in its place where the list has it. */
export const replaced =
  <T extends Listed>(item: T): Change<T[]> =>
  (list) =>
    list.map((listed) => (listed.id === item.id ? item : listed));

/** The item as nerve gave it, in its place where the list has it, else last. */
export const upserted =
  <T extends Listed>(item: T): Change<T[]> =>
  (list) =>
    list.some((listed) => listed.id === item.id) ? replaced(item)(list) : [...list, item];

/** The list without the item id names. */
export const dropped =
  <T extends Listed>(id: string): Change<T[]> =>
  (list) =>
    list.filter((listed) => listed.id !== id);

/** A page of a list nerve gives in pages: its rows, and the cursor of the page after it, none past the last. */
type Paged = { data: Listed[]; next_cursor: string | null };

/**
 * Reads the page after the held one of a list nerve gives in pages, by read, given the cursor the held page ends with
 * as this is called; adds it (followedPage) if the held page still ends there as nerve answers: a refresh answered
 * meanwhile ends elsewhere, and the page read is not the one after it. Nothing is asked past the last page or of a list
 * not fetched. Gives the list, or undefined as Reconciled.fetchPart.
 */
export function fetchNextPage<P extends Paged>(
  lists: ReconciledByKey<P>,
  key: string,
  read: (cursor: string) => Promise<P>
): Promise<P | undefined> {
  const cursor = lists.get(key)?.next_cursor;
  if (!cursor) return Promise.resolve(undefined);
  const merge = (held: P, next: P) => (held.next_cursor === cursor ? followedPage(held, next) : held);
  return lists.fetchPart(key, cursor, () => read(cursor), merge);
}

/**
 * A page nerve gives of a list it gives in pages, read after the held one: the held page followed by the rows of the
 * next it does not hold yet (a row the list gained since the held page was read pushes rows read already onto the
 * next), the rest as nerve answered the next page (its cursor; intake's number of the whole).
 */
const followedPage = <P extends { data: Listed[] }>(held: P, next: P): P => {
  const heldIds = new Set(held.data.map((row) => row.id));
  return { ...next, data: [...held.data, ...next.data.filter((row) => !heldIds.has(row.id))] };
};
