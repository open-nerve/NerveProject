/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, runInAction } from "mobx";
import type { Asset } from "@nerve/api-client";
import type { ContentView } from "./content-view";
import { matchesContent } from "./content-target";
import { SessionChangedError } from "@/lib/auth/token-manager";
/** The IDs of the files chosen for a comment, which its form keeps: it may end them itself, once nerve has them. */
export type CommentSelection = { ids(): readonly string[]; select(ids: string[]): void };
/** What the current view has verified of a comment's chosen files; removal never deletes a server preparation. */
export class CommentPreparations {
  private assets: readonly Asset[] = [];
  private ended = false;
  private request = 0;
  private controller = new AbortController();
  private reading = false;
  private failure: unknown;
  constructor(
    readonly view: ContentView,
    private readonly inspect: (id: string, signal: AbortSignal) => Promise<Asset>,
    private readonly selection: CommentSelection
  ) {
    const ids = selection.ids();
    if (view.host.kind !== "new_comment" || ids.length > 100 || new Set(ids).size !== ids.length)
      throw new Error("Invalid comment preparations");
    makeObservable<CommentPreparations, "assets" | "ended" | "reading" | "failure">(this, {
      assets: observable.ref,
      ended: observable,
      reading: observable,
      failure: observable.ref,
    });
    view.signal.addEventListener("abort", this.dispose, { once: true });
  }
  get current() {
    return !this.ended && this.view.current;
  }
  get ids(): readonly string[] {
    return this.current ? this.selection.ids() : [];
  }
  get rows(): readonly Asset[] {
    const { ids } = this;
    return this.assets.filter((asset) => ids.includes(asset.id));
  }
  get unresolved(): readonly string[] {
    return this.ids.filter((id) => !this.assets.some((asset) => asset.id === id));
  }
  /** A read of files that are chosen no more is of no account, nor is its failure. */
  get loading(): boolean {
    return this.reading && this.unresolved.length > 0;
  }
  get error(): unknown {
    return this.unresolved.length > 0 ? this.failure : undefined;
  }
  get ready(): boolean {
    return this.current && this.unresolved.length === 0;
  }
  private check(asset: Asset): void {
    if (!this.current) throw new SessionChangedError();
    if (asset.state !== "uploaded" || asset.is_bound || !matchesContent(asset, this.view.host, "attachment"))
      throw new Error("The selected file is no longer an available comment preparation");
  }
  async load(): Promise<void> {
    if (!this.current) throw new SessionChangedError();
    this.controller.abort();
    this.controller = new AbortController();
    const request = ++this.request;
    const current = () => this.current && this.request === request;
    runInAction(() => {
      this.reading = true;
      this.failure = undefined;
      this.assets = [];
    });
    try {
      const assets = await Promise.all(
        this.ids.map(async (id) => {
          const asset = await this.inspect(id, this.controller.signal);
          this.check(asset);
          if (asset.id !== id) throw new Error("Mismatched preparation");
          return asset;
        })
      );
      if (current())
        runInAction(() => {
          this.assets = assets;
        });
    } catch (error) {
      if (current()) {
        runInAction(() => {
          this.failure = error;
        });
        throw error;
      }
    } finally {
      if (current())
        runInAction(() => {
          this.reading = false;
        });
    }
  }
  add(asset: Asset): void {
    this.check(asset);
    if (!this.ready) throw new Error("Read the selected files first");
    const { ids } = this;
    if (ids.includes(asset.id)) return;
    if (ids.length >= 100) throw new Error("A comment accepts at most 100 ordinary attachments");
    runInAction(() => {
      this.assets = [...this.assets, asset];
    });
    this.selection.select([...ids, asset.id]);
  }
  remove(id: string): void {
    if (!this.current) throw new SessionChangedError();
    ++this.request;
    this.controller.abort();
    runInAction(() => {
      this.reading = false;
      this.failure = undefined;
    });
    this.selection.select(this.ids.filter((value) => value !== id));
  }
  payload(): string[] {
    if (!this.ready) throw new Error("Selected files have not been verified");
    return [...this.ids];
  }
  dispose = (): void => {
    if (this.ended) return;
    runInAction(() => {
      this.ended = true;
      this.assets = [];
    });
    ++this.request;
    this.controller.abort();
    this.view.signal.removeEventListener("abort", this.dispose);
  };
}
