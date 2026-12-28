/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { isGuest, isMemberOrAdmin } from "@/lib/permissions";
import { Reconciled, type Change } from "@/lib/reconciled";
import { makeObservable, observable, runInAction } from "mobx";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { OwnRole } from "@/store/permission-reads";
import type { IssueReadToken, IssueRootStore } from "../root.store";

export type DetailScope = Readonly<{
  workspaceID: string;
  projectIDs: readonly string[];
  member?: OwnRole;
  /** The work item the value hangs on: its deletion ends the resource, another's does not. */
  issueID?: string;
  /** The answer carries work items: a read sent before nerve deleted one may bring back what went with it. */
  bringsIssues?: boolean;
}>;
/** Taken anew each time the read is sent. */
export type DetailRead = { token: IssueReadToken; isCurrent: (projects?: readonly string[]) => boolean };

/** A resource as the issue root holds it, whatever its value. */
export type HeldResource = Pick<DetailResource<unknown>, "scope" | "loading" | "affects" | "invalidate" | "dispose">;

type Proven<V> = { value: V; token: IssueReadToken; projects: readonly string[]; lifetime: number };

/** A resource owns its DTO only; permissions, invalidation and session lifetime come to it by the issue root. */
export class DetailResource<V> {
  private readonly held = new Reconciled<Proven<V>>();
  private readonly unregister: () => void;
  private disposed = false;
  private lifetime = 0;
  private request = 0;
  private followup?: { read: () => Promise<unknown> };
  error: unknown;
  loading = false;
  constructor(
    private readonly root: IssueRootStore,
    readonly scope: DetailScope,
    private readonly onDispose?: () => void
  ) {
    this.scope = Object.freeze({ ...scope, projectIDs: Object.freeze([...new Set(scope.projectIDs)].toSorted()) });
    makeObservable<DetailResource<V>, "lifetime" | "disposed">(this, {
      error: observable.ref,
      loading: observable,
      lifetime: observable,
      disposed: observable,
    });
    this.unregister = root.registerResource(this);
  }
  private get ended(): boolean {
    const { issueID } = this.scope;
    return this.disposed || (issueID !== undefined && this.root.issues.held(issueID) === null);
  }
  private readable(projects: readonly string[]): boolean {
    const stores = this.root.rootStore;
    const workspace = stores.workspaceRoot.workspaces?.find((value) => value.id === this.scope.workspaceID);
    // A member's: of projects, by the role in each, as below; of the workspace alone, by the one in it.
    const ofProjects = this.scope.projectIDs.length > 0;
    return (
      !!workspace &&
      (!this.scope.member || ofProjects || !isGuest(workspace.role)) &&
      projects.every((projectID) => {
        const role = stores.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspace.slug, projectID);
        return role !== undefined && (!this.scope.member || isMemberOrAdmin(role));
      })
    );
  }
  private current(token: IssueReadToken, projects: readonly string[]): boolean {
    return (
      !this.ended && this.root.isPermitted(token, [...projects], this.scope.workspaceID) && this.readable(projects)
    );
  }
  private visible(held: Proven<V>): boolean {
    return held.lifetime === this.lifetime && this.current(held.token, held.projects);
  }
  get value(): V | undefined {
    const held = this.held.value;
    return held && this.visible(held) ? held.value : undefined;
  }
  async fetch(
    read: (read: DetailRead) => Promise<V>,
    projects: (value: V) => readonly string[] = () => []
  ): Promise<V | undefined> {
    if (this.ended || !this.readable(this.scope.projectIDs)) throw new SessionChangedError();
    const first = this.root.captureRead(this.scope.member);
    const request = ++this.request;
    const lifetime = this.lifetime;
    runInAction(() => {
      this.loading = true;
      this.error = undefined;
    });
    const send = async (token: IssueReadToken): Promise<Proven<V>> => {
      let overtaken = false;
      // Unknown related projects may still need directory proof; this only checks the read's generation.
      const isCurrent = (involved: readonly string[] = this.scope.projectIDs) => {
        if (request !== this.request || lifetime !== this.lifetime || this.ended) return false;
        if (!this.root.isPermitted(token, [...involved], this.scope.workspaceID)) return false;
        overtaken ||=
          !!this.scope.bringsIssues && this.root.deletedSince(token.serial, [...involved], this.scope.workspaceID);
        return !overtaken;
      };
      try {
        const value = await read({ token, isCurrent });
        const involved = [...new Set([...this.scope.projectIDs, ...projects(value)])];
        if (!isCurrent(involved) || !this.readable(involved)) throw new SessionChangedError();
        return { value, token, projects: involved, lifetime };
      } catch (error) {
        // A deletion voids only what this read brought, and nobody else asks for it: it is sent again inside the same
        // fetch, so the value held stays shown and a change confirmed meanwhile is made on the new answer too.
        if (overtaken && error instanceof SessionChangedError) return send(this.root.captureRead(this.scope.member));
        throw error;
      }
    };
    try {
      const answer = await this.held.fetch(() => send(first));
      return answer && this.visible(answer) ? answer.value : undefined;
    } catch (error) {
      if (request !== this.request || !this.current(first, this.scope.projectIDs)) return undefined;
      runInAction(() => {
        this.error = error;
      });
      throw error;
    } finally {
      if (request === this.request)
        runInAction(() => {
          this.loading = false;
        });
    }
  }
  confirm(change: Change<V>, token: IssueReadToken): void {
    const projects = this.held.value?.projects ?? this.scope.projectIDs;
    if (!this.current(token, projects)) return;
    this.held.confirm((held, answered) =>
      this.visible(held) ? { ...held, value: change(held.value, answered?.value) } : held
    );
  }
  /** A command's confirmed subset, without claiming it was a complete collection read. */
  receive(
    answer: V,
    token: IssueReadToken,
    merge: (held: V | undefined, answer: V) => V,
    projects: readonly string[] = []
  ): void {
    const involved = [...new Set([...this.scope.projectIDs, ...projects])];
    if (!this.current(token, involved)) return;
    const incoming = { value: answer, token, projects: involved, lifetime: this.lifetime };
    this.held.receive(incoming, (held, next) => {
      const previous = held && this.visible(held) ? held : undefined;
      return {
        ...next,
        value: merge(previous?.value, next.value),
        projects: [...new Set([...next.projects, ...(previous?.projects ?? [])])],
      };
    });
  }
  /**
   * A successful command stays successful; its read failure has a separate, read-only retry. A read that a newer one
   * has overtaken (SessionChangedError) has not failed: the newer one brings what it would have, and says how it went.
   */
  async refreshAfterConfirmation(read: () => Promise<unknown>, token: IssueReadToken): Promise<void> {
    const attempt = { read };
    this.followup = attempt;
    const current = () => this.current(token, this.held.value?.projects ?? this.scope.projectIDs);
    try {
      await read();
      if (!current()) throw new SessionChangedError();
      if (this.followup === attempt) {
        this.followup = undefined;
        runInAction(() => {
          this.error = undefined;
        });
      }
    } catch (error) {
      if (!current()) throw new SessionChangedError();
      if (this.followup !== attempt) return;
      if (error instanceof SessionChangedError) this.followup = undefined;
      else
        runInAction(() => {
          this.error = error;
        });
    }
  }
  async retryConfirmationRead(): Promise<boolean> {
    if (!this.followup) return false;
    await this.refreshAfterConfirmation(this.followup.read, this.root.captureRead(this.scope.member));
    return true;
  }
  affects(workspaceID: string, projectID?: string, memberOnly = false): boolean {
    return (
      this.scope.workspaceID === workspaceID &&
      (!memberOnly || !!this.scope.member) &&
      (!projectID || this.scope.projectIDs.includes(projectID) || !!this.held.value?.projects.includes(projectID))
    );
  }
  invalidate(): void {
    this.followup = undefined;
    ++this.request;
    this.held.invalidate();
    runInAction(() => {
      ++this.lifetime;
      this.loading = false;
      this.error = undefined;
    });
  }
  dispose(): void {
    if (this.disposed) return;
    this.invalidate();
    runInAction(() => {
      this.disposed = true;
      this.onDispose?.();
    });
    this.unregister();
  }
}
