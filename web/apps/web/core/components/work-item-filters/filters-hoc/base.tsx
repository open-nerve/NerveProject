/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { TSaveViewOptions, TUpdateViewOptions } from "@nerve/constants";
import type { IWorkItemFilterInstance } from "@nerve/shared-state";
import type { IIssueFilters, TWorkItemFilterExpression } from "@nerve/types";
// store hooks
import { useWorkItemFilters } from "@/hooks/store/work-item-filters/use-work-item-filters";
// hooks
import type { TWorkItemFiltersEntityProps } from "@/components/work-item-filters/use-work-item-filters-config";
import { useWorkItemFiltersConfig } from "@/components/work-item-filters/use-work-item-filters-config";
// local imports
import type { TSharedWorkItemFiltersHOCProps, TSharedWorkItemFiltersProps } from "./shared";

type TAdditionalWorkItemFiltersProps = {
  saveViewOptions?: TSaveViewOptions<TWorkItemFilterExpression>;
  updateViewOptions?: TUpdateViewOptions<TWorkItemFilterExpression>;
} & TWorkItemFiltersEntityProps;

type TWorkItemFiltersHOCProps = TSharedWorkItemFiltersHOCProps & TAdditionalWorkItemFiltersProps;

export const WorkItemFiltersHOC = observer(function WorkItemFiltersHOC(props: TWorkItemFiltersHOCProps) {
  const { children, initialWorkItemFilters } = props;

  // Only initialize filter instance when initial work item filters are defined
  if (!initialWorkItemFilters)
    return <>{typeof children === "function" ? children({ filter: undefined }) : children}</>;

  return (
    <WorkItemFilterRoot {...props} initialWorkItemFilters={initialWorkItemFilters}>
      {children}
    </WorkItemFilterRoot>
  );
});

type TWorkItemFilterProps = TSharedWorkItemFiltersProps &
  TAdditionalWorkItemFiltersProps & {
    initialWorkItemFilters: IIssueFilters;
    children: React.ReactNode | ((props: { filter: IWorkItemFilterInstance }) => React.ReactNode);
  };

const WorkItemFilterRoot = observer(function WorkItemFilterRoot(props: TWorkItemFilterProps) {
  const {
    children,
    entityType,
    entityId,
    filtersToShowByLayout,
    initialWorkItemFilters,
    saveViewOptions,
    updateFilters,
    updateViewOptions,
    ...entityConfigProps
  } = props;
  // store hooks
  const store = useWorkItemFilters();
  const { getFilter, getOrCreateFilter, deleteFilter } = store;
  // derived values
  // memoize initial values to prevent re-computations when reference changes
  const initialUserFilters = useMemo(() => initialWorkItemFilters.richFilters, [initialWorkItemFilters]);
  const key = JSON.stringify([entityType, entityId]);
  const [current, setCurrent] = useState<{ store: typeof store; key: string; filter: IWorkItemFilterInstance }>();
  const workItemLayoutFilter = current?.store === store && current.key === key ? current.filter : undefined;
  const workItemFiltersConfig = useWorkItemFiltersConfig({
    allowedFilters: filtersToShowByLayout,
    conditions: workItemLayoutFilter?.allConditions,
    ...entityConfigProps,
  });
  // Registry writes and option notifications belong to the commit phase, never a render memo.
  useLayoutEffect(() => {
    const filter = getOrCreateFilter({
      entityType,
      entityId,
      initialExpression: initialUserFilters,
      onExpressionChange: updateFilters,
      expressionOptions: { saveViewOptions, updateViewOptions },
    });
    setCurrent({ store, key, filter });
  }, [
    getOrCreateFilter,
    store,
    entityType,
    entityId,
    initialUserFilters,
    updateFilters,
    saveViewOptions,
    updateViewOptions,
    key,
  ]);
  useLayoutEffect(() => {
    const owned = getFilter(entityType, entityId);
    return () => {
      if (getFilter(entityType, entityId) === owned) deleteFilter(entityType, entityId);
    };
  }, [getFilter, deleteFilter, entityType, entityId]);

  useEffect(() => {
    if (!workItemLayoutFilter) return;
    workItemLayoutFilter.configManager.setAreConfigsReady(workItemFiltersConfig.areAllConfigsInitialized);
    workItemLayoutFilter.configManager.registerAll(workItemFiltersConfig.configs);
  }, [workItemFiltersConfig.areAllConfigsInitialized, workItemFiltersConfig.configs, workItemLayoutFilter]);

  if (!workItemLayoutFilter) return null;
  return <>{typeof children === "function" ? children({ filter: workItemLayoutFilter }) : children}</>;
});
