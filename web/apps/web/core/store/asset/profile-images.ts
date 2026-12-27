/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, makeObservable, runInAction } from "mobx";
import type { RootStore } from "@/store/root.store";
import { isDenied } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { ImageSource, type ImageFact, type ProfileImageSource } from "./image-source";
import { ImageReadEntry, ImageReadGroup } from "./profile-image-read";
import { imageOwnerKey, type ObserveProfileRead } from "./image-owner-read";
export type { ProfileImageSource } from "./image-source";

/** When fact's address runs out; NaN where that is not said. */
const endOf = (fact: ImageFact): number => (fact.expiresAt ? Date.parse(fact.expiresAt) : NaN);

export class ProfileImageLease {
  private disposed = false;
  constructor(
    private readonly source: ImageSource,
    private readonly entry: ImageReadEntry,
    private readonly owner: ProfileImages
  ) {
    makeObservable<ProfileImageLease, "disposed">(this, { disposed: observable });
    entry.add(source.projection);
  }
  get current(): boolean {
    return !this.disposed && this.entry.lifetime.current;
  }
  /**
   * What the image shows by: the owner's newest answer, or, while that names the same file, the one shown already. Each
   * answer of S3 storage signs a new address for the file, which the browser would load anew. The newest takes its
   * place as the address shown runs out, if it is good for longer.
   */
  private get fact(): ImageFact | undefined {
    const latest = this.source.fact;
    const shown = this.state?.shown;
    if (!latest || !shown || shown.asset === null || shown.asset !== latest.asset) return latest;
    return endOf(shown) <= Date.now() && endOf(latest) > Date.now() ? latest : shown;
  }
  get stamp(): string {
    return JSON.stringify([this.entry.version, this.source.projection, this.fact]);
  }
  get expiry(): number | undefined {
    const time = this.fact ? endOf(this.fact) : NaN;
    return Number.isFinite(time) ? time : undefined;
  }
  /** Whether the answer held still authorizes the address, whatever became of the picture there. */
  get authorized(): boolean {
    return this.current && this.entry.proof && this.expiry !== undefined && this.expiry > Date.now();
  }
  get url(): string | undefined {
    return this.authorized && this.state?.blocked !== this.stamp ? this.fact?.url || undefined : undefined;
  }
  get loading(): boolean {
    return this.current && this.entry.loading;
  }
  /** Why the image does not show: one that does has none, though a later read of its owner failed. */
  get error(): unknown {
    if (!this.current || this.url) return undefined;
    if (this.entry.error !== undefined) return this.entry.error;
    if (this.state?.blocked === this.stamp) return new Error("Image could not be loaded");
    if (this.entry.proof && this.fact?.url && (this.expiry === undefined || this.expiry <= Date.now()))
      return new Error("Image authorization has expired");
    return undefined;
  }
  get canRead(): boolean {
    return this.current && !!this.source.fact?.url;
  }
  private get state() {
    return this.entry.projections.get(this.source.projection);
  }
  get needsRead(): boolean {
    return this.canRead && this.entry.requested;
  }
  async read(revalidate: () => Promise<unknown>): Promise<void> {
    if (!this.canRead) return;
    try {
      await this.owner.read(this.entry, revalidate);
    } catch (error) {
      if (this.current) throw error;
    }
  }
  requestRetry(): void {
    if (!this.canRead) return;
    this.entry.change(this.source.projection, { blocked: undefined, retried: false, armed: undefined });
    this.entry.request();
  }
  arm(): void {
    if (this.url) this.entry.change(this.source.projection, { armed: this.stamp, shown: this.fact });
  }
  expire(stamp: string): boolean {
    if (
      !this.canRead ||
      stamp !== this.stamp ||
      this.state?.armed !== stamp ||
      (this.expiry !== undefined && this.expiry > Date.now())
    )
      return false;
    this.entry.change(this.source.projection, { armed: undefined });
    this.entry.request();
    return true;
  }
  fail(stamp: string): boolean {
    if (!this.current || stamp !== this.stamp || !this.entry.proof || this.state?.blocked === stamp) return false;
    const retry = !this.state?.retried && this.entry.errorRefreshVersion !== this.entry.version;
    this.entry.change(this.source.projection, { blocked: stamp, retried: true, armed: undefined, shown: undefined });
    if (retry) {
      this.entry.errorRefreshVersion = this.entry.version;
      this.entry.request();
    }
    return retry;
  }
  loaded(stamp: string): void {
    if (this.url && stamp === this.stamp) this.entry.change(this.source.projection, { retried: false });
  }
  dispose(): void {
    if (this.disposed) return;
    runInAction(() => {
      this.disposed = true;
    });
    this.entry.release(this.source.projection);
  }
}

export class ProfileImages {
  private readonly groups = new Map<string, ImageReadGroup>();
  private readonly pending = new Map<string, { serial: number; promise: Promise<unknown> }>();
  private generation = 0;
  private disposed = false;
  constructor(private readonly root: RootStore) {}
  acquire(value: ProfileImageSource): ProfileImageLease {
    this.root.issue.assertActive();
    if (this.disposed) throw new SessionChangedError();
    const source = new ImageSource(this.root, value);
    let group = this.groups.get(source.group);
    if (!group) {
      group = new ImageReadGroup();
      this.groups.set(source.group, group);
    }
    let entry = group.entries.get(source.entry);
    if (!entry) {
      const owner = group;
      const created = new ImageReadEntry(this.root, source, `${source.entry}:${++this.generation}`, owner, () => {
        if (owner.entries.get(source.entry) === created) owner.entries.delete(source.entry);
        if (!owner.entries.size && this.groups.get(source.group) === owner) this.groups.delete(source.group);
      });
      owner.entries.set(source.entry, created);
      entry = created;
      const pending = this.pending.get(source.group);
      if (pending && source.currentAt(pending.serial)) this.begin(created);
    }
    const first = !entry.projections.size;
    const lease = new ProfileImageLease(source, entry, this);
    // Without a proof, the scope's first view asks for one, whichever it is. With one, a view asks if its own address ran
    // out while it was away; where a read has failed since, only as the scope's first, as each mount of a page tries once.
    const asks = entry.proof ? lease.canRead && !lease.authorized && (first || entry.error === undefined) : first;
    if (asks) entry.request();
    return lease;
  }
  /** Returns the host's original result/error. Only the latest actual read can publish image proof. */
  observe: ObserveProfileRead = (owner, read) => {
    const key = imageOwnerKey(owner);
    const serial = this.root.issue.permissionReads.capture();
    const request = { serial, promise: read() };
    this.pending.set(key, request);
    const finished = request.promise
      .then(
        (answer) => {
          this.finish(
            key,
            request,
            answer === undefined || answer === null
              ? new Error("Image owner read was superseded or unavailable")
              : undefined
          );
          return answer;
        },
        (error: unknown) => {
          this.finish(key, request, error);
          throw error;
        }
      )
      .finally(() => {
        if (this.pending.get(key) === request) this.pending.delete(key);
      });
    request.promise = finished;
    for (const entry of this.groups.get(key)?.entries.values() ?? [])
      if (entry.lifetime.current && entry.source.currentAt(request.serial)) this.begin(entry);
    return finished;
  };
  private begin(entry: ImageReadEntry): void {
    runInAction(() => {
      entry.requested = false;
      entry.loading = true;
      entry.error = undefined;
    });
  }
  /**
   * An answer renews the proof, and a denial ends it. Any other failure says nothing of what is held: an image proven
   * before shows on until its own address runs out.
   */
  private finish(key: string, request: { serial: number }, error: unknown): void {
    if (this.disposed || this.pending.get(key) !== request) return;
    runInAction(() => {
      for (const entry of this.groups.get(key)?.entries.values() ?? []) {
        if (!entry.lifetime.current || !entry.source.currentAt(request.serial)) continue;
        entry.loading = false;
        entry.error = error;
        if (error === undefined) {
          entry.proof = true;
          entry.version++;
        } else if (isDenied(error)) entry.proof = false;
      }
    });
  }
  async read(entry: ImageReadEntry, revalidate: () => Promise<unknown>): Promise<void> {
    if (!entry.lifetime.current) return;
    const pending = this.pending.get(entry.source.group);
    if (pending && entry.source.currentAt(pending.serial)) {
      await pending.promise;
      return;
    }
    if (!entry.requested) return;
    const group = entry.group;
    if (group.refreshing) return group.refreshing;
    const refreshing = Promise.resolve()
      .then(revalidate)
      .then(() => undefined);
    group.refreshing = refreshing;
    try {
      await refreshing;
    } finally {
      if (group.refreshing === refreshing) group.refreshing = undefined;
    }
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const group of this.groups.values()) for (const entry of group.entries.values()) entry.lifetime.dispose();
    this.groups.clear();
    this.pending.clear();
  }
}
