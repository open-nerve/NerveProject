/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, runInAction } from "mobx";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { Reconciled } from "@/lib/reconciled";
import { DetailResource } from "@/store/issue/issue-details/resource";
import type { IssueRootStore } from "@/store/issue/root.store";
import type { ContentView } from "./content-view";
export type ContentPage<T> = { data: T[]; next_cursor: string | null };
/** Native cursor pages; private drafts rely on their canonical view, never on project membership. */
export class PagedContent<T extends { id: string }> {
  private readonly held = new Reconciled<ContentPage<T>>();
  private readonly detail?: DetailResource<ContentPage<T>>;
  /** The cursors of the pages held after the first. */
  private seen: ReadonlySet<string> = new Set();
  /** How many pages the user has gone through, one that a read of them all took the place of included. */
  private gone = 1;
  private request = 0;
  private controller?: AbortController;
  private pendingMore?: Promise<void>;
  private ended = false;
  loading = false;
  error: unknown;
  constructor(
    protected readonly root: IssueRootStore,
    readonly view: ContentView,
    private readonly readPage: (cursor: string | undefined, signal: AbortSignal) => Promise<ContentPage<T>>
  ) {
    if (view.host.kind !== "draft")
      this.detail = new DetailResource(root, { workspaceID: view.host.workspaceID, projectIDs: [view.host.projectID] });
    makeObservable<PagedContent<T>, "ended">(this, { loading: observable, error: observable.ref, ended: observable });
    view.signal.addEventListener("abort", this.end, { once: true });
  }
  private end = () => this.dispose();
  get current(): boolean {
    return !this.ended && this.view.current;
  }
  private get page(): ContentPage<T> | undefined {
    return this.current ? (this.detail ? this.detail.value : this.held.value) : undefined;
  }
  get rows(): readonly T[] {
    return this.page?.data ?? [];
  }
  get nextCursor(): string | null | undefined {
    return this.page?.next_cursor;
  }
  protected assertCurrent(): void {
    if (!this.current) throw new SessionChangedError();
  }
  /** Reads again from the first page as far as the user has gone: to the end, once he has reached it. */
  load(): Promise<void> {
    if (this.pendingMore) this.gone += 1;
    this.pendingMore = undefined;
    return this.fetch(this.nextCursor === null ? Infinity : this.gone);
  }
  more(): Promise<void> {
    if (this.pendingMore) return this.pendingMore;
    if (!this.nextCursor) return Promise.resolve();
    const pending = this.fetch(1, this.nextCursor).finally(() => {
      if (this.pendingMore === pending) this.pendingMore = undefined;
    });
    this.pendingMore = pending;
    return pending;
  }
  /** Reads up to count pages, the first, or the one after from, and shows them once it has them all. */
  private async fetch(count: number, from?: string): Promise<void> {
    this.assertCurrent();
    const request = ++this.request;
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    runInAction(() => {
      this.loading = true;
      this.error = undefined;
    });
    const current = () => this.current && request === this.request;
    let seen: ReadonlySet<string> = this.seen;
    const read = async () => {
      const cursors = new Set(from === undefined ? [] : [...this.seen, from]);
      const rows = new Map((from === undefined ? [] : this.rows).map((row) => [row.id, row]));
      let next: string | null | undefined = from;
      for (let pages = 0; pages < count && next !== null; pages += 1) {
        // oxlint-disable-next-line no-await-in-loop -- nerve gives the cursor of a page with the one before it
        const page = await this.readPage(next, controller.signal);
        if (!current()) throw new SessionChangedError();
        if (page.next_cursor !== null && (!page.next_cursor || cursors.has(page.next_cursor)))
          throw new Error("Attachment pagination repeated a cursor");
        for (const row of page.data) rows.set(row.id, row);
        next = page.next_cursor;
        if (next !== null && pages + 1 < count) cursors.add(next);
      }
      seen = cursors;
      return { data: [...rows.values()], next_cursor: next ?? null };
    };
    try {
      if (!current()) return;
      if (this.detail) await this.detail.fetch(read);
      else await this.held.fetch(read);
      if (!current()) return;
      this.seen = seen;
      this.gone = seen.size + 1;
    } catch (error) {
      if (!current()) return;
      runInAction(() => {
        this.error = error;
      });
      throw error;
    } finally {
      if (request === this.request) {
        this.controller = undefined;
        runInAction(() => {
          this.loading = false;
        });
      }
    }
  }
  confirmRemoved(id: string): void {
    this.assertCurrent();
    const change = (page: ContentPage<T>) => ({ ...page, data: page.data.filter((row) => row.id !== id) });
    if (this.detail) this.detail.confirm(change, this.root.captureRead());
    else this.held.confirm(change);
  }
  /** Confirmation is already published: a later read that fails says so itself, and cannot make it a failed command. */
  async refreshConfirmed(read: () => Promise<unknown> = () => this.load()): Promise<void> {
    await read().catch(() => undefined);
  }
  dispose(): void {
    if (this.ended) return;
    runInAction(() => {
      this.ended = true;
      this.loading = false;
      this.error = undefined;
    });
    ++this.request;
    this.controller?.abort();
    this.controller = undefined;
    this.pendingMore = undefined;
    this.detail?.dispose();
    this.held.invalidate();
    this.view.signal.removeEventListener("abort", this.end);
  }
}
