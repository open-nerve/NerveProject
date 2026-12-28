/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { maxBy, upperFirst } from "lodash-es";
import { runInAction } from "mobx";
import { computedFn } from "mobx-utils";
import type { Project } from "@nerve/api-client";
// lib
import type { Copy } from "@/lib/newest-copy";
import { newestCopy, rowsOf } from "@/lib/newest-copy";
import type { Change } from "@/lib/reconciled";
import { ReconciledByKey, dropped, prepended } from "@/lib/reconciled";
// store
import type { RootStore } from "@/store/root.store";

/** What a cycle and a module have alike: each is of a project, which archives it. */
type Planned = { id: string; workspace_id: string; project_id: string; name: string };
/** A project's two lists of them. */
type PlannedList = "unarchived" | "archived";

/** The counts of a cycle or a module nerve has just created, as its project's list gives them: it has no work items. */
export const NO_WORK_ITEMS = {
  total_issues: 0,
  backlog_issues: 0,
  unstarted_issues: 0,
  started_issues: 0,
  completed_issues: 0,
  cancelled_issues: 0,
} as const;

/** The entity's row, where the list has it, with its fields as nerve answered them: its counts stay its own (R9). */
const written =
  <E extends Planned, Row extends E>(entity: E): Change<Row[]> =>
  (list) =>
    list.map((row) => (row.id === entity.id ? { ...row, ...entity } : row));

/**
 * The entity moved into a list, with the row it left (its counts): first, as nerve lists it, the latest archived first
 * in the archive; where the list has it already (a repeat), written in its place. Without a row it adds nothing: the
 * list's next fetch brings it.
 */
const landed =
  <E extends Planned, Row extends E>(entity: E, row: Row | undefined): Change<Row[]> =>
  (list) =>
    !row || list.some((listed) => listed.id === entity.id)
      ? written<E, Row>(entity)(list)
      : [{ ...row, ...entity }, ...list];

/**
 * The cycles, or the modules, of a session's projects, as nerve last answered them (M6 design 3.2, 3.5, v0 design 7.7):
 * each project's two lists, by its id, the archived ones and the others, and each one's own read, by its id. Its fields
 * show as the copy answered last has them, its counts as its list's row alone gives them; those of a project the
 * project store no longer gives (deleted, left, or of a workspace no longer the caller's) do not show. What nerve
 * answers a change is written here into every copy held (change, move, remove; enter for a new one), and the caller's
 * favorites follow (M7/P7 spec 2.7). What the one kind has and the other has not is its own store's: a cycle's status
 * in its progress, a module's members and links.
 */
export class PlannedCopies<E extends Planned, Row extends E> {
  /** Each project's that are not archived, in nerve's order, reconciled between fetches and changes. */
  readonly unarchived = new ReconciledByKey<Row[]>();
  /** Each project's archived ones, the latest archived first. */
  readonly archived = new ReconciledByKey<Row[]>();
  /** Each as nerve last answered it alone; null once deleted here (a fetch out meanwhile answers null too). */
  readonly details = new ReconciledByKey<E | null>();
  /** The project as the caller sees it, by the project store (ProjectStore.getProjectById). */
  private readonly projectOf: (projectId: string | undefined | null) => Project | undefined;

  constructor(
    private readonly root: RootStore,
    private readonly kind: "cycle" | "module"
  ) {
    this.projectOf = root.projectRoot.project.getProjectById;
  }

  /** The copy nerve answered last, of a project the project store gives; nothing until one is held. */
  newest = computedFn((id: string | null | undefined): Copy<E> | undefined => {
    if (!id) return undefined;
    const newest = newestCopy<E>(id, this.details, this.rows(id));
    return newest && this.projectOf(newest.entity.project_id) ? newest : undefined;
  });

  /** The entity of newest. */
  get = computedFn((id: string | null | undefined): E | undefined => this.newest(id)?.entity);

  /** Its row of its project's list answered last (its counts), with its fields as get gives them; none until a list has it. */
  row = computedFn((id: string | null | undefined): Row | undefined => {
    const fields = this.get(id);
    const row = fields && maxBy(this.rows(fields.id), "answeredAt")?.entity;
    return row && { ...row, ...fields };
  });

  /** The ids of one of a project's two lists; undefined until fetched, or once the project store drops the project. */
  ids = computedFn((which: PlannedList, projectId: string | null | undefined): string[] | undefined => {
    const project = this.projectOf(projectId);
    return project && this[which].get(project.id)?.map((row) => row.id);
  });

  /** The entity as a change finds it in its turn; fails when the store gives none. */
  held(id: string): E {
    const entity = this.get(id);
    if (!entity) throw new Error(`${upperFirst(this.kind)} not found`);
    return entity;
  }

  /** One nerve has just created: first of its project's list, as nerve lists it (its sort order the lowest). */
  enter(row: Row): void {
    this.unarchived.confirm(row.project_id, prepended([row]));
  }

  /** nerve's answer to a change of its fields. */
  change(entity: E): void {
    runInAction(() => {
      this.unarchived.confirm(entity.project_id, written<E, Row>(entity));
      this.archived.confirm(entity.project_id, written<E, Row>(entity));
      this.read(entity);
      const { workspace_id, id, name } = entity;
      this.root.favorites.renameTarget(workspace_id, this.kind, id, { name });
    });
  }

  /** nerve's answer as it archived it, or unarchived it: its row moves from one of its project's lists to the other. */
  move(entity: E, to: PlannedList): void {
    const from = to === "archived" ? "unarchived" : "archived";
    runInAction(() => {
      const row = this[from].get(entity.project_id)?.find((listed) => listed.id === entity.id);
      this[from].confirm(entity.project_id, dropped(entity.id));
      this[to].confirm(entity.project_id, landed<E, Row>(entity, row));
      this.read(entity);
      if (to === "archived") this.forget(entity);
    });
  }

  /** nerve has deleted it: no copy gives it any more, nor does the answer of a read that is out. */
  remove(entity: E): void {
    runInAction(() => {
      this.unarchived.confirm(entity.project_id, dropped(entity.id));
      this.archived.confirm(entity.project_id, dropped(entity.id));
      this.details.confirm(entity.id, () => null);
      this.forget(entity);
    });
  }

  /** The caller's favorite of it goes, as nerve's own copy has. */
  private forget({ workspace_id, id }: E): void {
    this.root.favorites.forgetTarget(workspace_id, this.kind, id);
  }

  /** Its own read as nerve answered it; a deleted one's stays deleted. */
  private read(entity: E): void {
    this.details.confirm(entity.id, (read) => read && entity);
  }

  /** Its rows in the lists held, the archived ones too. */
  private rows(id: string): Copy<Row>[] {
    return [...rowsOf(this.unarchived, id), ...rowsOf(this.archived, id)];
  }
}
