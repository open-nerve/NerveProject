/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { maxBy } from "lodash-es";
import { comparer, observable, reaction, runInAction } from "mobx";
import { computedFn } from "mobx-utils";
import type { Project, Workspace } from "@nerve/api-client";
import type { Copy } from "@/lib/newest-copy";
import { newestCopy, rowsOf } from "@/lib/newest-copy";
import type { Change } from "@/lib/reconciled";
import { ReconciledByKey, dropped, prepended, replaced, upserted } from "@/lib/reconciled";

/** A project as the store changes it where no answer of nerve names its workspace. */
export type ProjectRef = Pick<Project, "id" | "workspace_id">;
type DirectoryRead = { source: ReconciledByKey<Project[]>; workspaceId: string; answeredAt: number };
/** What was known of the projects as a request was sent (captureFacts). */
type ProjectRead = { directories: DirectoryRead[]; positiveWatermark: number };

const isArchived = (project: Project) => project.archived_at !== null;

/**
 * What nerve last answered of the projects the caller sees, and of which of its answers holds: two lists for each
 * workspace, by its id, the archived projects and the others, and each project's own read, by its id. An answer that
 * lists a project later than another gave it wins; so does a list that no longer has it. A change nerve confirmed is
 * one of three: its whole answer of a project (change), a part of one (confirm), or its end (forget); a new project
 * alone only enters its list (enter). What each does to the answers of the reads still out is decided here, for all.
 */
export class ProjectFacts {
  /** Each workspace's projects that are not archived, reconciled between fetches and changes (reconciled.ts). */
  private readonly unarchived = new ReconciledByKey<Project[]>();
  /** Each workspace's archived projects. */
  private readonly archived = new ReconciledByKey<Project[]>();
  /** Each workspace's newest read of its projects that are not archived, while it is out. */
  private readonly directoriesOut = new Map<string, Promise<unknown>>();
  /** Directory keys survive temporary workspace absence, so dispatch snapshots include earlier accepted reads. */
  private readonly directoryWorkspaces = new Set<string>();
  /**
   * Each project as nerve last answered it alone, by a read or a full write response; null once deleted or left: then
   * only a list gives it (a fetch out meanwhile drops it from its answer).
   */
  private readonly details = new ReconciledByKey<Project | null>();
  /** Only provenance: after a newer presence disappears, an older copy in the other class cannot take its place. */
  private readonly latestPresence = observable.map<
    string,
    { workspaceId: string; archived: boolean; answeredAt: number }
  >();

  /** workspaces: the caller's, observed. What is held of a workspace he is no longer in, is no longer given. */
  constructor(private readonly workspaces: () => readonly Pick<Workspace, "id">[]) {}

  private directoryOf(archived: boolean): ReconciledByKey<Project[]> {
    return archived ? this.archived : this.unarchived;
  }

  /** The project as nerve last answered it, of the copies held, and when; none once a later answer has it no more. */
  newest = computedFn((projectId: string | undefined | null): Copy<Project> | undefined => {
    if (!projectId) return undefined;
    const workspaceIds = this.workspaces().map(({ id }) => id);
    const rows = [this.unarchived, this.archived].flatMap((lists) => rowsOf(lists, projectId, workspaceIds));
    const newest = newestCopy(projectId, this.details, rows);
    if (!newest || !workspaceIds.includes(newest.entity.workspace_id)) return undefined;
    const { entity: project, answeredAt } = newest;
    if ((this.latestPresence.get(projectId)?.answeredAt ?? 0) > answeredAt) return undefined;
    const directory = this.directoryOf(isArchived(project));
    // A complete directory also answers absence, but only for its workspace and archive class.
    if (
      directory.answeredAt(project.workspace_id) > answeredAt &&
      !directory.get(project.workspace_id)?.some((listed) => listed.id === projectId)
    )
      return undefined;
    return newest;
  });
  /** The project of newest. */
  get = computedFn((projectId: string | undefined | null): Project | undefined => this.newest(projectId)?.entity);

  /** One of the workspace's two lists, each project as newest gives it; undefined until fetched. */
  directory(workspaceId: string | undefined, archived: boolean): Project[] | undefined {
    return this.directoryOf(archived)
      .get(workspaceId)
      ?.flatMap(({ id }) => {
        const project = this.get(id);
        return project && project.workspace_id === workspaceId && isArchived(project) === archived ? [project] : [];
      });
  }

  /** The ids of the workspace's projects that any answer gave, whether newest still gives them or not. */
  known(workspaceId: string): string[] {
    return [
      ...new Set([
        ...(this.unarchived.get(workspaceId) ?? []).map((project) => project.id),
        ...(this.archived.get(workspaceId) ?? []).map((project) => project.id),
        ...this.details.values().flatMap((project) => (project?.workspace_id === workspaceId ? [project.id] : [])),
        ...[...this.latestPresence].flatMap(([id, presence]) => (presence.workspaceId === workspaceId ? [id] : [])),
      ]),
    ];
  }

  /** Reads one project by read; gives what is then held, or undefined as Reconciled.fetch. */
  async fetchDetail(projectId: string, read: () => Promise<Project>): Promise<Project | null | undefined> {
    const reads = this.captureFacts();
    const project = await this.details.fetch(projectId, async () => this.afterFacts(await read(), reads).project);
    if (project && this.details.get(projectId) === project)
      this.notePresence(project, this.details.answeredAt(projectId));
    return project;
  }

  /** Reads one of the workspace's two lists by read; gives what is then held, or undefined as Reconciled.fetch. */
  async fetchDirectory(
    workspaceId: string,
    archived: boolean,
    read: () => Promise<Project[]>
  ): Promise<Project[] | undefined> {
    this.directoryWorkspaces.add(workspaceId);
    const source = this.directoryOf(archived);
    const reads = this.captureFacts();
    const reading = source.fetch(workspaceId, read);
    if (!archived) this.watchDirectory(workspaceId, reading);
    // Reconcile cross-source facts during the existing read replay, immediately before publication.
    // Doing this in the async read callback leaves another microtask in which a detail can be accepted.
    source.confirm(workspaceId, (value, answered) => {
      if (answered === undefined) return value;
      const currentRows = value.flatMap((answer) => {
        const current = this.afterFacts(answer, reads).project;
        return current && isArchived(current) === archived ? [current] : [];
      });
      const projects = new Map(currentRows.map((project) => [project.id, project]));
      // Absence in this older answer cannot revoke a detail accepted while the directory was out.
      // Keep only currently visible proof in this exact workspace and archive class.
      for (const detail of this.details.values()) {
        if (!detail || this.details.answeredAt(detail.id) <= reads.positiveWatermark) continue;
        const current = this.get(detail.id);
        if (current?.workspace_id === workspaceId && isArchived(current) === archived)
          projects.set(current.id, current);
      }
      return [...projects.values()];
    });
    const projects = await reading;
    if (projects && source.get(workspaceId) === projects) {
      runInAction(() => projects.forEach((project) => this.notePresence(project, source.answeredAt(workspaceId))));
    }
    return projects;
  }

  private watchDirectory(workspaceId: string, reading: Promise<unknown>) {
    this.directoriesOut.set(workspaceId, reading);
    const ended = () => {
      if (this.directoriesOut.get(workspaceId) === reading) this.directoriesOut.delete(workspaceId);
    };
    reading.then(ended, ended);
  }

  /** Resolves once the workspace's projects are not being read: at once, or as that read ends, answered or not. */
  async directoryRead(workspaceId: string): Promise<void> {
    const reading = this.directoriesOut.get(workspaceId);
    if (!reading) return;
    await reading.catch(() => undefined);
    // a newer read may have taken over
    await this.directoryRead(workspaceId);
  }

  /** A project nerve has just made: first in its workspace's list, as nerve lists it. */
  enter(project: Project): void {
    this.unarchived.confirm(project.workspace_id, this.inDirectory(project, false, prepended([project])));
  }

  /**
   * Sends a change of a project that nerve answers with the whole of it as it is then, which is held once it has: as
   * its own read, and in the list of its class, out of the other's. A list that has not the project takes it in, last,
   * for a change that lists it, or lists it again; an edit only shows it where it is. confirmed is told the project
   * with that, unless what is known of the project has changed meanwhile (whileCurrent): the answer then changes
   * nothing.
   */
  change(
    projectId: string,
    send: () => Promise<Project>,
    { lists, confirmed }: { lists: boolean; confirmed?: (project: Project) => void }
  ): Promise<Project> {
    const reads = this.captureFacts();
    return this.whileCurrent(projectId, send, (project) => {
      if (this.afterFacts(project, reads).project === null) return;
      const archived = isArchived(project);
      const own = lists ? upserted(project) : replaced(project);
      this.directoryOf(!archived).confirm(
        project.workspace_id,
        this.inDirectory(project, !archived, dropped(project.id))
      );
      this.directoryOf(archived).confirm(project.workspace_id, this.inDirectory(project, archived, own));
      confirmed?.(project);
      // A confirmed full response is independent positive proof, including when no detail was loaded before it.
      const choose = this.untilFact<Project | null>(
        project,
        () => project,
        (_value, current) => current
      );
      this.details.receive(project.id, project, (held) => choose(held ?? null));
      this.notePresence(project, this.details.answeredAt(project.id));
    });
  }

  /** A part of a project that nerve confirmed changed: made on every copy held, and on the answers of the reads out. */
  confirm(project: ProjectRef, change: Change<Project>): void {
    const inPlace: Change<Project[]> = (list) => list.map((held) => (held.id === project.id ? change(held) : held));
    const held = this.get(project.id);
    if (!held) return;
    this.unarchived.confirm(project.workspace_id, this.inDirectory(held, false, inPlace));
    this.archived.confirm(project.workspace_id, this.inDirectory(held, true, inPlace));
    this.details.confirm(
      project.id,
      this.untilFact(
        held,
        (value) => value && change(value),
        (_value, current) => current
      )
    );
  }

  /** The project is deleted, or the caller has left it: no copy is held until a list has it again. */
  forget(project: ProjectRef): void {
    this.unarchived.confirm(project.workspace_id, dropped(project.id));
    this.archived.confirm(project.workspace_id, dropped(project.id));
    this.details.confirm(project.id, () => null);
  }

  /**
   * A write may confirm its data while the facts it started with still stand. An intervening change of fact,
   * including disappearance followed by recovery, makes its old response unsuitable for updating the store.
   * The transient observation ends on success or failure; identical directory refreshes keep the write valid.
   */
  async whileCurrent<T>(projectId: string, send: () => Promise<T>, confirm: (result: T) => void): Promise<T> {
    let current = true;
    const stop = reaction(
      () => this.get(projectId),
      () => {
        current = false;
      },
      { equals: comparer.structural }
    );
    let result: T;
    try {
      result = await send();
    } finally {
      stop();
    }
    if (current) runInAction(() => confirm(result));
    return result;
  }

  /** Provenance at dispatch, for every source: positive answers and each complete directory's coverage. */
  private captureFacts(): ProjectRead {
    const directories = [this.unarchived, this.archived].flatMap((source) =>
      [...this.directoryWorkspaces].map((id) => ({ source, workspaceId: id, answeredAt: source.answeredAt(id) }))
    );
    // Reconciled publishes an answer before the fetch continuation records its provenance. A reaction may
    // dispatch another request in that interval; its snapshot must already include the accepted answer.
    const accepted = [
      ...directories.map(({ answeredAt }) => answeredAt),
      ...this.details.values().flatMap((project) => (project ? [this.details.answeredAt(project.id)] : [])),
      ...[...this.latestPresence.values()].map(({ answeredAt }) => answeredAt),
    ];
    return {
      positiveWatermark: accepted.reduce((latest, answeredAt) => Math.max(latest, answeredAt), 0),
      directories,
    };
  }

  private notePresence(project: Project, answeredAt: number): void {
    if ((this.latestPresence.get(project.id)?.answeredAt ?? 0) > answeredAt) return;
    runInAction(() =>
      this.latestPresence.set(project.id, {
        workspaceId: project.workspace_id,
        archived: isArchived(project),
        answeredAt,
      })
    );
  }

  /** Newer positive proof or a complete directory supersedes an older request, including absence in its class. */
  private afterFacts(answer: Project, reads: ProjectRead): { newer: boolean; project: Project | null } {
    if ((this.latestPresence.get(answer.id)?.answeredAt ?? 0) > reads.positiveWatermark) {
      return { newer: true, project: this.get(answer.id) ?? null };
    }
    const newer = [this.unarchived, this.archived].flatMap((source) => {
      const workspaceId = answer.workspace_id;
      const before =
        reads.directories.find((read) => read.source === source && read.workspaceId === workspaceId)?.answeredAt ?? 0;
      return source.answeredAt(workspaceId) > before ? [{ source, workspaceId }] : [];
    });
    const rows = newer.flatMap(({ source, workspaceId }) => rowsOf(source, answer.id, [workspaceId]));
    const project = maxBy(rows, "answeredAt")?.entity;
    if (project) return { newer: true, project };
    const knownClass = this.latestPresence.get(answer.id)?.archived ?? isArchived(answer);
    const directory = this.directoryOf(knownClass);
    const absent = newer.some(({ source }) => source === directory);
    return { newer: absent, project: absent ? null : answer };
  }

  /** Reconcile old confirmations with newer directory facts, never leave a revoked row in an old raw response. */
  private untilFact<V>(
    project: Project,
    change: Change<V>,
    resolved: (value: V, project: Project | null) => V
  ): Change<V> {
    const reads = this.captureFacts();
    return (value, answered) => {
      const fact = this.afterFacts(project, reads);
      return fact.newer ? resolved(value, fact.project) : change(value, answered);
    };
  }

  private inDirectory(project: Project, archived: boolean, change: Change<Project[]>): Change<Project[]> {
    return this.untilFact(project, change, (value, current) =>
      current && isArchived(current) === archived ? upserted(current)(value) : dropped<Project>(project.id)(value)
    );
  }
}
