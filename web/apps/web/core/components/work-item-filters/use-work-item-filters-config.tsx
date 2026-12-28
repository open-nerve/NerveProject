/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useState } from "react";
import { comparer } from "mobx";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import type { TFilterConfig, TWorkItemFilterProperty } from "@nerve/types";
import { isLoaderReady } from "@nerve/utils";
// store hooks
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUnchanged } from "@/hooks/use-unchanged";
// local imports
import { FILTER_CONFIGS, type FilterSources } from "./filter-configs";
import type { TPlanningFilterCondition } from "./use-planning-filter-values";
import { usePlanningFilterValues } from "./use-planning-filter-values";

export type TWorkItemFiltersEntityProps = {
  workspaceSlug: string;
  labelIds?: string[];
  memberIds?: string[];
  projectId?: string;
  projectIds?: string[];
  stateIds?: string[];
};

export type TUseWorkItemFiltersConfigProps = {
  allowedFilters: TWorkItemFilterProperty[];
  /** The filter's conditions, whose values of a cycle or a module stay options (usePlanningFilterValues). */
  conditions?: readonly TPlanningFilterCondition[];
} & TWorkItemFiltersEntityProps;

export type TWorkItemFiltersConfig = {
  areAllConfigsInitialized: boolean;
  configs: TFilterConfig<TWorkItemFilterProperty>[];
};

/** The filters, each the last one made for as long as what it is made of stays: those that read another are not told. */
function useFilterConfigs(sources: FilterSources): TFilterConfig<TWorkItemFilterProperty>[] {
  const [made] = useState(() => new Map<string, { of: unknown[]; config: TFilterConfig<TWorkItemFilterProperty> }>());
  return useUnchanged(
    Object.entries(FILTER_CONFIGS).map(([word, making]) => {
      const of = making.of.map((name) => sources[name]);
      const last = made.get(word);
      if (last && comparer.shallow(last.of, of)) return last.config;
      const config = making.make(sources);
      made.set(word, { of, config });
      return config;
    })
  );
}

export const useWorkItemFiltersConfig = (props: TUseWorkItemFiltersConfigProps): TWorkItemFiltersConfig => {
  const { conditions, labelIds, memberIds, projectId, projectIds, stateIds, workspaceSlug } = props;
  const allowedFilters = useUnchanged(props.allowedFilters);
  const { t } = useTranslation();
  // store hooks
  const { loader: projectLoader, getProjectById } = useProject();
  const { getLabelById } = useLabel();
  const { getStateById } = useProjectState();
  const { getUserDetails } = useMember();
  const workspaceID = useWorkspace().getWorkspaceBySlug(workspaceSlug)?.id ?? "";
  const planning = usePlanningFilterValues({ workspaceSlug, projectId, conditions: conditions ?? [] });
  // derived values
  const members = useUnchanged(memberIds?.flatMap((id) => getUserDetails(id) ?? []));
  const states = useUnchanged(stateIds?.flatMap((id) => getStateById(id) ?? []));
  const labels = useUnchanged(labelIds?.flatMap((id) => getLabelById(id) ?? []));
  const projects = useUnchanged((projectIds ?? []).flatMap((id) => getProjectById(id) ?? []));

  const offers = useCallback((word: TWorkItemFilterProperty) => allowedFilters.includes(word), [allowedFilters]);
  const configs = useFilterConfigs({ t, workspaceID, offers, members, states, labels, projects, ...planning });

  return { areAllConfigsInitialized: isLoaderReady(projectLoader), configs };
};
