/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, runInAction } from "mobx";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { PermissionReads, type PermissionChanged } from "./permission-reads";
import type { RootStore } from "./root.store";

/**
 * The session one RootStore was built for, as every store and page of it asks: whether it is still the tab's, and since
 * when the caller's permissions are what they are (PermissionReads). The one owner of both: no store observes them anew.
 */
export class SessionStore {
  active = true;
  readonly permissionReads: PermissionReads;
  private readonly watchers = new Set<PermissionChanged>();

  constructor(stores: RootStore) {
    makeObservable(this, { active: observable });
    this.permissionReads = new PermissionReads(stores, (...change) => {
      for (const changed of this.watchers) changed(...change);
    });
  }
  assertActive(): void {
    if (!this.active) throw new SessionChangedError();
  }
  /** changed hears of every permission that is lost or another from now on, until it is taken off again. */
  watchPermissions(changed: PermissionChanged): () => void {
    this.assertActive();
    this.watchers.add(changed);
    return () => {
      this.watchers.delete(changed);
    };
  }
  /** Tells, whenever it is asked, whether a write of the workspace itself may still count: its projects do not matter. */
  captureWorkspaceWrite(workspaceID: string): () => boolean {
    const permission = this.permissionReads.capture();
    return () => this.active && this.permissionReads.currentWorkspace(permission, workspaceID);
  }
  retire(): void {
    this.permissionReads.retire();
    runInAction(() => {
      this.active = false;
    });
  }
}
