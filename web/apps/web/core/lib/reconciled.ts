/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { makeObservable, observable, runInAction } from "mobx";
// lib
import { SessionChangedError } from "@/lib/auth/token-manager";

/**
 * A change nerve confirmed, as it makes a value: an idempotent function of the value (made on a value that has it
 * already, it changes nothing), so it can be made again on a fetch's answer, which may have it or not.
 * On replay, answered is the untouched read result, before merging or making any changes; direct confirmation
 * supplies only value. A partial read's proof therefore never includes values retained from other parts.
 */
export type Change<V> = (value: V, answered?: V) => V;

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
  /** Monotonic identities prevent a completed/invalidated part from matching a later read of the same part. */
  private partSequence = 0;
  private readonly parts = new Map<string, { sequence: number; changes: Change<V>[] }>();

  constructor() {
    makeObservable(this, { value: observable.ref, answeredAt: observable });
  }

  /**
   * Fetches the value with read, and shows it with the changes nerve confirmed meanwhile; gives what it shows. A fetch
   * that a newer one overtook gives undefined whatever its answer, a failure too, and writes nothing: the newer fetch
   * decides what the store shows. A change of session while it is out is no failure either: the new session's stores
   * fetch their own (store-context.tsx), and this one gives undefined. Any other failure of the newest fetch fails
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
   * Reads one part of an already fetched value. The newest read of each part owns its changes; independent parts
   * merge into the value held when they answer, then replay their confirmations with the original read as proof.
   * A whole fetch or invalidate supersedes every older part, including its failures.
   */
  async fetchPart(part: string, read: () => Promise<V>, merge: (held: V, answer: V) => V): Promise<V | undefined> {
    if (this.value === undefined) return undefined;
    const sequence = ++this.partSequence;
    const changes: Change<V>[] = [];
    this.parts.set(part, { sequence, changes });
    const current = () => this.parts.get(part)?.sequence === sequence;
    try {
      const fetched = await read();
      if (!current()) return undefined;
      const merged = merge(this.value, fetched);
      const value = changes.reduce<V>((made, change) => change(made, fetched), merged);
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
    this.changesDuringFetch?.push(change);
    for (const { changes } of this.parts.values()) changes.push(change);
  }

  /** Accept an independent answer, retaining the same merge during every outstanding read. */
  receive(answer: V, choose: (held: V | undefined, answer: V) => V): V {
    const merge = (held: V | undefined) => choose(held, answer);
    const value = merge(this.value);
    runInAction(() => {
      this.value = value;
      this.answeredAt = ++answersWritten;
    });
    this.changesDuringFetch?.push(merge);
    for (const { changes } of this.parts.values()) changes.push(merge);
    return value;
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

/**
 * A page nerve gives of a list it gives in pages, read after the held one: the held page followed by the rows of the
 * next it does not hold yet (a row the list gained since the held page was read pushes rows read already onto the
 * next), the rest as nerve answered the next page (its cursor; intake's number of the whole).
 */
export const followedPage = <P extends { data: Listed[] }>(held: P, next: P): P => {
  const heldIds = new Set(held.data.map((row) => row.id));
  return { ...next, data: [...held.data, ...next.data.filter((row) => !heldIds.has(row.id))] };
};
