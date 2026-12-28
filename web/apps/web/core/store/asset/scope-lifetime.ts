/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, runInAction } from "mobx";
import type { RootStore } from "@/store/root.store";

export type AssetReadScope = Readonly<{ workspaceID?: string; projectID?: string; member?: boolean }>;

/** A monotonic view lifetime, which ends with the caller's permission in its scope: the session tells of that. */
export class ScopeLifetime {
  private ended = false;
  private readonly permission: number;
  private readonly unregister: () => void;
  constructor(
    private readonly root: RootStore,
    readonly scope: AssetReadScope,
    private readonly allowed: () => boolean,
    private readonly onEnd: () => void
  ) {
    makeObservable<ScopeLifetime, "ended">(this, { ended: observable });
    this.permission = root.session.permissionReads.capture();
    this.unregister = root.session.watchPermissions((...change) => {
      if (this.affects(...change)) this.dispose();
    });
  }

  get current(): boolean {
    return !this.ended && this.root.session.active && this.allowed() && this.projectPermissionCurrent();
  }

  private projectPermissionCurrent(): boolean {
    return (
      !this.scope.projectID ||
      this.root.session.permissionReads.current(
        this.permission,
        this.scope.workspaceID,
        [this.scope.projectID],
        this.scope.member
      )
    );
  }

  private affects(workspaceID: string, projectID?: string, memberOnly = false): boolean {
    return (
      this.scope.workspaceID === workspaceID &&
      (!projectID || projectID === this.scope.projectID) &&
      (!memberOnly || !!this.scope.member)
    );
  }

  dispose(): void {
    if (this.ended) return;
    runInAction(() => {
      this.ended = true;
    });
    this.unregister();
    this.onEnd();
  }
}
