/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { AddFilterOutline } from "@makeplane/propel/icons";
import { Transition } from "@headlessui/react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import type { FilterInstance } from "@nerve/shared-state";
import type { TExternalFilter, TFilterProperty } from "@nerve/types";
import { EHeaderVariant, Header, Loader } from "@nerve/ui";
import { cn } from "@nerve/utils";
import { isFocusLost } from "@/lib/focus";
// local imports
import { AddFilterButton } from "./add-filters/button";
import { FilterItem } from "./filter-item/root";

type TFiltersRowProps<K extends TFilterProperty, E extends TExternalFilter> = {
  /**
   * The page's draft is being saved (a view's page's Update view out, P6a spec 2.7, R29): the conditions, Add filter
   * (gone meanwhile), Clear all and Save view stop; Update view says itself out, as ever. Off unless given.
   */
  disabled?: boolean;
  filter: FilterInstance<K, E>;
};

type Answered = { update: HTMLElement; isSaved: boolean };

/**
 * Gives the focus, which Update view's button lost as it stopped or went (P6a spec 2.7; re-96 m6), back to it where nerve
 * refused; else to the row's Add filter, or, the row gone, to the page's filters toggle (FiltersToggle's mark): to the
 * first of them that takes it. Not when the focus is elsewhere: where the person put it while nerve answered.
 */
function landAfterUpdate({ update, isSaved }: Answered, addFilter: HTMLElement | null) {
  if (!isFocusLost() && document.activeElement !== update) return;
  const toggles = document.querySelectorAll<HTMLElement>("[data-filters-toggle] button");
  for (const target of isSaved ? [addFilter?.querySelector<HTMLElement>("button"), ...toggles] : [update]) {
    target?.focus();
    if (target && document.activeElement === target) return;
  }
}

export const FiltersRow = observer(function FiltersRow<K extends TFilterProperty, E extends TExternalFilter>(
  props: TFiltersRowProps<K, E>
) {
  const { disabled = false, filter } = props;
  const { t } = useTranslation();
  // states
  const [isUpdating, setIsUpdating] = useState(false);
  // Update view answered: where the focus lands, once the row is drawn again (its Add filter's place)
  const addFilter = useRef<HTMLSpanElement>(null);
  const [answered, setAnswered] = useState<Answered>();
  const landed = useRef<Answered>(undefined);
  useLayoutEffect(() => {
    // once the row works again: its Add filter, gone while the draft was being saved, drawn again; refused, Update view
    if (!answered || disabled || (!answered.isSaved && isUpdating) || landed.current === answered) return;
    landed.current = answered;
    queueMicrotask(() => landAfterUpdate(answered, addFilter.current));
  }, [answered, disabled, isUpdating]);
  // derived values
  const { areConfigsReady } = filter.configManager;
  const hasAnyConditions = filter.allConditions.length > 0;
  const hasAvailableOperations = areConfigsReady && (hasAnyConditions || filter.canSaveView || filter.canUpdateView);

  const handleUpdate = useCallback(
    async (event: React.MouseEvent<HTMLButtonElement>) => {
      const update = event.currentTarget;
      setIsUpdating(true);
      try {
        await filter.updateView();
        setAnswered({ update, isSaved: true });
      } catch {
        // refused: the page said why; the change stays the row's, and so does its button
        setAnswered({ update, isSaved: false });
      } finally {
        setTimeout(() => setIsUpdating(false), 240); // To avoid flickering
      }
    },
    [filter]
  );

  const leftContent = (
    <>
      {filter.allConditions.map((condition) => (
        <FilterItem
          key={condition.id}
          filter={filter}
          condition={condition}
          isDisabled={!areConfigsReady || disabled}
        />
      ))}
      <span ref={addFilter} className="contents">
        <AddFilterButton
          filter={filter}
          buttonConfig={{
            size: "lg",
            iconConfig: {
              shouldShowIcon: true,
              iconComponent: AddFilterOutline,
            },
            isDisabled: !areConfigsReady || disabled,
          }}
        />
      </span>
    </>
  );

  const rightContent = areConfigsReady && (
    <>
      <ElementTransition show={hasAnyConditions}>
        <Button
          variant="secondary"
          className={COMMON_OPERATION_BUTTON_CLASSNAME}
          onClick={filter.clearFilters}
          disabled={disabled}
        >
          {t("common.clear_all")}
        </Button>
      </ElementTransition>
      <ElementTransition show={filter.canSaveView}>
        <Button
          variant="secondary"
          className={COMMON_OPERATION_BUTTON_CLASSNAME}
          onClick={filter.saveView}
          disabled={disabled}
        >
          {filter.saveViewOptions?.label ?? t("common.filter_options.save_view")}
        </Button>
      </ElementTransition>
      <ElementTransition show={filter.canUpdateView}>
        <Button
          variant="secondary"
          className={COMMON_OPERATION_BUTTON_CLASSNAME}
          onClick={handleUpdate}
          loading={isUpdating}
          disabled={isUpdating}
        >
          {isUpdating
            ? t("common.filter_options.confirming")
            : (filter.updateViewOptions?.label ?? t("common.filter_options.update_view"))}
        </Button>
      </ElementTransition>
    </>
  );

  if (!areConfigsReady && !hasAnyConditions) {
    return (
      <RowTransition show={filter.isVisible}>
        <Loader>
          <Loader.Item height="44px" width="100%" className="rounded-none" />
        </Loader>
      </RowTransition>
    );
  }

  return (
    <RowTransition show={filter.isVisible}>
      <Header variant={EHeaderVariant.TERNARY} className="min-h-11 bg-surface-1 !px-3">
        <div className="flex w-full items-start gap-2 rounded-lg bg-layer-1 px-4 py-2">
          <div className="flex w-full flex-wrap items-center gap-2">{leftContent}</div>
          <div
            className={cn("flex items-center gap-2 border-l border-subtle pl-4", {
              "border-l-transparent pl-0": !hasAvailableOperations,
            })}
          >
            {rightContent}
          </div>
        </div>
      </Header>
    </RowTransition>
  );
});

const COMMON_OPERATION_BUTTON_CLASSNAME = "py-1";

type TElementTransitionProps = {
  children: React.ReactNode;
  show: boolean;
};

const ElementTransition = observer(function ElementTransition(props: TElementTransitionProps) {
  return (
    <Transition
      as="div"
      show={props.show}
      enter="transition ease-out duration-200"
      enterFrom="opacity-0 scale-95"
      enterTo="opacity-100 scale-100"
      leave="transition ease-in duration-150"
      leaveFrom="opacity-100 scale-100"
      leaveTo="opacity-0 scale-95"
    >
      {props.children}
    </Transition>
  );
});

type TRowTransitionProps = {
  children: React.ReactNode;
  show: boolean;
};

const RowTransition = observer(function RowTransition(props: TRowTransitionProps) {
  return (
    <Transition
      as="div"
      show={props.show}
      enter="transition-all duration-150 ease-out"
      enterFrom="opacity-0 -translate-y-1"
      enterTo="opacity-100 translate-y-0"
      leave="transition-all duration-100 ease-in"
      leaveFrom="opacity-100 translate-y-0"
      leaveTo="opacity-0 -translate-y-1"
    >
      {props.children}
    </Transition>
  );
});
