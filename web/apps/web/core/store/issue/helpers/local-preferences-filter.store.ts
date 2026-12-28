/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEmpty, set } from "lodash-es";
import { action, makeObservable, observable, runInAction } from "mobx";
import type { TSupportedFilterTypeForUpdate } from "@nerve/constants";
import { EIssueFilterType } from "@nerve/constants";
import type {
  EIssuesStoreType,
  IIssueDisplayFilterOptions,
  IIssueDisplayProperties,
  IIssueFilters,
  TIssueKanbanFilters,
  TSupportedFilterForUpdate,
  TWorkItemFilterExpression,
} from "@nerve/types";
import { getComputedDisplayProperties } from "@nerve/utils";
import type { IIssueRootStore } from "../root.store";
import { keptFilters, shownFilters } from "./kept-filters";

/** What is a kind of page's own of the preferences it keeps in the browser. */
type LocalPreferences = {
  /** The word they are kept under. */
  type: EIssuesStoreType.ARCHIVED | EIssuesStoreType.PROFILE;
  /** The filters that the page's list takes, of those given. */
  filters: (expression: TWorkItemFilterExpression) => TWorkItemFilterExpression;
  /** The display that the page has, of the one given. */
  display: (display: IIssueDisplayFilterOptions) => IIssueDisplayFilterOptions;
  /** Reads the page's list again under them. */
  reread: (slug: string, id: string) => Promise<unknown>;
};

/** The preferences of the pages that nerve keeps none for: the browser's own, by the person, the workspace and the page. */
export class LocalPreferencesFilter {
  filters: Record<string, IIssueFilters> = {};

  constructor(
    private readonly rootIssueStore: IIssueRootStore,
    private readonly own: LocalPreferences
  ) {
    makeObservable(this, { filters: observable, fetchFilters: action, updateFilters: action });
  }

  getIssueFilters = (id: string, slug: string | undefined): IIssueFilters | undefined => {
    const held = slug ? this.filters[JSON.stringify([slug, id])] : undefined;
    return isEmpty(held) ? undefined : shownFilters(held);
  };

  fetchFilters = async (slug: string, id: string): Promise<void> => {
    this.read(slug, id);
  };

  private owner(slug: string, id: string) {
    return { type: this.own.type, slug, id, userID: this.rootIssueStore.currentUserId };
  }

  private read(slug: string, id: string): void {
    this.rootIssueStore.assertActive();
    const page = JSON.stringify([slug, id]);
    if (this.filters[page]) return;
    const kept = keptFilters.get(this.owner(slug, id));
    const filters: IIssueFilters = {
      richFilters: this.own.filters(kept?.rich_filters ?? {}),
      displayFilters: this.own.display(kept?.display_filters ?? {}),
      displayProperties: getComputedDisplayProperties(kept?.display_properties),
      kanbanFilters: { group_by: kept?.kanban_filters?.group_by ?? [], sub_group_by: [] },
    };
    runInAction(() => {
      this.filters[page] = filters;
    });
  }

  updateFilterExpression = async (slug: string, id: string, expression: TWorkItemFilterExpression): Promise<void> => {
    this.read(slug, id);
    const filters = this.own.filters(expression);
    this.keep(slug, id, EIssueFilterType.FILTERS, "richFilters", filters);
    // Local persistence is complete. A subsequent list refusal belongs to the binding.
    await this.own.reread(slug, id);
  };

  updateFilters = async (
    slug: string,
    id: string,
    type: TSupportedFilterTypeForUpdate,
    change: TSupportedFilterForUpdate
  ): Promise<void> => {
    this.rootIssueStore.assertActive();
    const held = this.filters[JSON.stringify([slug, id])];
    if (!held) return;
    switch (type) {
      case EIssueFilterType.DISPLAY_FILTERS: {
        const patch = change as IIssueDisplayFilterOptions;
        const next = this.own.display({ ...held.displayFilters, ...patch });
        this.keep(slug, id, type, "displayFilters", next);
        // The other parts of the display divide and show what the list has; a layout's own read asks for them.
        if ("order_by" in patch || "sub_issue" in patch) await this.own.reread(slug, id);
        break;
      }
      case EIssueFilterType.DISPLAY_PROPERTIES: {
        const next = { ...held.displayProperties, ...(change as IIssueDisplayProperties) };
        this.keep(slug, id, type, "displayProperties", next);
        break;
      }
      case EIssueFilterType.KANBAN_FILTERS: {
        // List group collapse uses this shared field too; only subgroups are unsupported.
        const next = { ...held.kanbanFilters, ...(change as TIssueKanbanFilters), sub_group_by: [] };
        this.keep(slug, id, type, "kanbanFilters", next);
        break;
      }
      default:
        throw new Error(`Not a part of the preferences: ${type satisfies never}`);
    }
  };

  /** Shows a part of the page's preferences as it now is, and keeps it. */
  private keep<K extends keyof IIssueFilters>(
    slug: string,
    id: string,
    type: EIssueFilterType,
    part: K,
    value: IIssueFilters[K]
  ): void {
    runInAction(() => {
      set(this.filters, [JSON.stringify([slug, id]), part], value);
    });
    keptFilters.set(this.owner(slug, id), type, value);
  }
}
