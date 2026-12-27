/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { StateGroupIcon } from "@nerve/propel/icons";
import type { State } from "@nerve/api-client";
import { Spinner } from "@nerve/ui";
import { cn } from "@nerve/utils";
// local imports
import { DropdownButton, type TDropdownArrowProps } from "../buttons";
import { BUTTON_VARIANTS_WITH_TEXT } from "../constants";
import { PropertySelect, type TPropertySelectProps } from "../property-select";
import type { TDropdownProps } from "../types";

export type TWorkItemStateDropdownBaseProps = TDropdownProps &
  TDropdownArrowProps &
  TPropertySelectProps & {
    button?: ReactNode;
    getStateById: (stateId: string | null | undefined) => State | undefined;
    getStatePercentageInGroup: (stateId: string | null | undefined) => number | undefined;
    iconSize?: string;
    onChange: (val: string) => void;
    projectId: string | undefined;
    showDefaultState?: boolean;
    stateIds: string[];
    value: string | undefined | null;
  };

/** A work item's state, picked from a searchable list: its one button is the select's (CustomSearchSelect). */
export const WorkItemStateDropdownBase = observer(function WorkItemStateDropdownBase(
  props: TWorkItemStateDropdownBaseProps
) {
  const {
    button,
    buttonClassName,
    buttonVariant,
    dropdownArrow,
    dropdownArrowClassName,
    getStateById,
    getStatePercentageInGroup,
    hideIcon,
    iconSize = "size-4",
    isInitializing,
    showDefaultState = true,
    showTooltip = false,
    stateIds,
    value,
    ...select
  } = props;
  const { t } = useTranslation();
  const states = stateIds.map((id) => getStateById(id)).filter((state) => !!state);
  const stateValue = value || (showDefaultState ? states.find((state) => state.default)?.id : undefined);
  const selected = stateValue ? getStateById(stateValue) : undefined;
  const content = button ?? (
    <DropdownButton
      className={cn("group-data-open:bg-layer-transparent-active", buttonClassName)}
      tooltipHeading={t("state")}
      tooltipContent={selected?.name ?? t("state")}
      showTooltip={showTooltip}
      variant={buttonVariant}
      dropdownArrow={dropdownArrow}
      dropdownArrowClassName={dropdownArrowClassName}
    >
      <>
        {!hideIcon &&
          (isInitializing ? (
            <Spinner className={cn("flex-shrink-0", iconSize)} />
          ) : (
            <StateGroupIcon
              stateGroup={selected?.group ?? "backlog"}
              color={selected?.color ?? "var(--text-color-tertiary)"}
              className={cn("flex-shrink-0", iconSize)}
              percentage={getStatePercentageInGroup(selected?.id)}
            />
          ))}
        {BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && (
          <span className="flex-grow truncate text-left">{selected?.name ?? t("state")}</span>
        )}
      </>
    </DropdownButton>
  );
  const options = states.map((state) => ({
    value: state.id,
    query: state.name,
    content: (
      <div className="flex items-center gap-2">
        <StateGroupIcon
          stateGroup={state.group}
          color={state.color}
          className={cn("flex-shrink-0", iconSize)}
          percentage={getStatePercentageInGroup(state.id)}
        />
        <span className="flex-grow truncate text-left">{state.name}</span>
      </div>
    ),
  }));
  return (
    <PropertySelect
      {...select}
      label={t("state")}
      content={content}
      spokenValue={!BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && selected?.name}
      value={stateValue ?? null}
      isInitializing={isInitializing}
      options={options}
    />
  );
});
