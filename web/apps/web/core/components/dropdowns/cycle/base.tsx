/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
import type { Cycle } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { CycleGroupIcon } from "@nerve/propel/icons";
import { CyclesOutline } from "@makeplane/propel/icons";
import { Spinner } from "@nerve/ui";
import { cn } from "@nerve/utils";
// local imports
import { DropdownButton, type TDropdownArrowProps } from "../buttons";
import { BUTTON_VARIANTS_WITH_TEXT } from "../constants";
import { PropertySelect, type TPropertySelectProps } from "../property-select";
import type { TDropdownProps } from "../types";

/** No cycle as the select's value: the shared select takes no null for an option (null resets its search). */
const NO_CYCLE = "";

export type TCycleDropdownBaseProps = TDropdownProps &
  TDropdownArrowProps &
  TPropertySelectProps & {
    /** A cycle as the store has it, an ended or an archived one too: the value's, which may be no option. */
    getCycleById: (cycleId: string | null | undefined) => Cycle | undefined;
    /** The cycle picked, null for No cycle; never the cycle the work item is in. */
    onChange: (cycleId: string | null) => void;
    /** No cycle (null) and the cycles the work item may join (cycleOptions); undefined until read. */
    options: (Cycle | null)[] | undefined;
    /** The cycle the work item is in, null for none. */
    value: string | null;
  };

/**
 * A work item's cycle (P7a spec 2.4, R4): one pick, which closes the list. Its button shows the cycle the work item is
 * in by its name and status, an ended or an archived one too, which the list does not offer; an archived one with the
 * caption Archived. Its one button is the select's (CustomSearchSelect), named by the field and the value.
 */
export const CycleDropdownBase = observer(function CycleDropdownBase(props: TCycleDropdownBaseProps) {
  const {
    buttonClassName,
    buttonVariant,
    dropdownArrow,
    dropdownArrowClassName,
    getCycleById,
    hideIcon,
    isInitializing,
    onChange,
    options,
    placeholder,
    showTooltip = false,
    value,
    ...select
  } = props;
  const { t } = useTranslation();
  const selected = getCycleById(value);
  const text = value === null ? (placeholder ?? t("cycle.no_cycle")) : selected?.name;
  const archived = selected?.archived_at ? t("common.archived") : undefined;
  /** The value as the trigger is named by it: the name, and the caption of an archived cycle. */
  const named = archived ? `${text}, ${archived}` : text;
  const withText = BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant);
  const content = (
    <DropdownButton
      className={cn("group-data-open:bg-layer-transparent-active", buttonClassName)}
      tooltipHeading={t("common.cycle")}
      tooltipContent={named}
      showTooltip={showTooltip}
      variant={buttonVariant}
      dropdownArrow={dropdownArrow}
      dropdownArrowClassName={dropdownArrowClassName}
    >
      <>
        {!hideIcon &&
          (isInitializing ? (
            <Spinner className="size-3 flex-shrink-0" />
          ) : selected ? (
            <CycleGroupIcon cycleGroup={selected.status} className="size-3 flex-shrink-0" />
          ) : (
            <CyclesOutline className="size-3 flex-shrink-0" />
          ))}
        {withText && text && <span className="flex-grow truncate text-left">{text}</span>}
        {withText && archived && (
          <span className="flex-shrink-0 text-caption-sm-regular text-placeholder">
            <span className="sr-only">, </span>
            {archived}
          </span>
        )}
      </>
    </DropdownButton>
  );
  const listed = options?.map((cycle) =>
    cycle
      ? {
          value: cycle.id,
          query: cycle.name,
          content: (
            <div className="flex items-center gap-2">
              <CycleGroupIcon cycleGroup={cycle.status} className="size-3.5 flex-shrink-0" />
              <span className="flex-grow truncate">{cycle.name}</span>
            </div>
          ),
        }
      : {
          value: NO_CYCLE,
          query: t("cycle.no_cycle"),
          content: (
            <div className="flex items-center gap-2">
              <CyclesOutline className="size-3.5 flex-shrink-0" />
              <span className="flex-grow truncate">{t("cycle.no_cycle")}</span>
            </div>
          ),
        }
  );
  return (
    <PropertySelect
      {...select}
      label={t("common.cycle")}
      content={content}
      spokenValue={!withText && named}
      value={value ?? NO_CYCLE}
      onChange={(picked) => {
        const cycleId = picked === NO_CYCLE ? null : picked;
        if (cycleId !== value) onChange(cycleId);
      }}
      isInitializing={isInitializing}
      options={listed}
    />
  );
});
