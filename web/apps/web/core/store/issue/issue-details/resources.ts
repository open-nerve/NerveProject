/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { IssueRootStore } from "../root.store";
import { sendInTurn, type Change } from "./change";
import { DetailResource, type DetailScope } from "./resource";

/** Issue IDs are globally unique; each resource still binds its original workspace/project proof. */
export class IssueResources<V> {
  private readonly entries = observable.map<string, DetailResource<V>>({}, { deep: false });
  constructor(
    private readonly root: IssueRootStore,
    private readonly kind: Pick<DetailScope, "member" | "bringsIssues"> = {},
    private readonly onDispose?: (id: string) => void
  ) {}
  /** None once the work item is deleted: a write that also concerned it has nothing left to confirm there. */
  get(id: string): DetailResource<V> | undefined {
    return this.root.issues.held(id) === null ? undefined : this.entries.get(id);
  }
  entry(workspaceSlug: string, projectID: string, id: string): DetailResource<V> {
    this.root.assertProjectReadable(workspaceSlug, projectID);
    const scope = this.root.scope(workspaceSlug, projectID);
    const known = this.root.issues.held(id);
    if (known === null || (known && (known.project_id !== projectID || known.workspace_id !== scope.workspaceID)))
      throw new SessionChangedError();
    const held = this.entries.get(id);
    if (held) {
      if (held.scope.workspaceID !== scope.workspaceID || !held.scope.projectIDs.includes(projectID))
        throw new SessionChangedError();
      return held;
    }
    const created = new DetailResource<V>(
      this.root,
      { ...this.kind, workspaceID: scope.workspaceID, projectIDs: [projectID], issueID: id },
      () => {
        this.entries.delete(id);
        this.onDispose?.(id);
      }
    );
    runInAction(() => this.entries.set(id, created));
    return created;
  }
  /** Sends a change of what hangs on the work item, in its turn after the changes of it and of the others it concerns. */
  change<A>(
    workspaceSlug: string,
    projectID: string,
    id: string,
    change: Change<V, A>,
    others: readonly string[] = []
  ): Promise<A> {
    return this.root.writes.enqueueIssueChanges(
      [id, ...others],
      async (answered) => {
        const resource = this.entry(workspaceSlug, projectID, id);
        const turn = { resource, scope: this.root.scope(workspaceSlug, projectID), token: this.root.captureRead() };
        return sendInTurn(this.root, turn, change, answered);
      },
      { workspaceSlug, projectID }
    );
  }
}
