/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useState, type ComponentProps } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { Module } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import type { DateRange } from "@nerve/propel/calendar";
import { getDate, renderFormattedPayloadDate } from "@nerve/utils";
// components
import { usePlanningChange } from "@/components/planning/use-planning-change";
import { DateRangeDropdown } from "@/components/dropdowns/date-range";
// hooks
import { useModules } from "@/hooks/store/use-modules";

type Props = {
  module: Module;
  /** Whether the caller changes the module's days here: he writes its project's modules, and it is not archived. */
  editable: boolean;
} & Pick<
  ComponentProps<typeof DateRangeDropdown>,
  "buttonContainerClassName" | "buttonVariant" | "className" | "hideIcon" | "isClearable" | "mergeDates"
>;

/**
 * A module's days, calendar days (P6a spec 2.6, R13), in its sidebar, its row and its card, which the caller changes
 * there while editable. A range goes to nerve as a pair, once both its days are picked, or both cleared (in the sidebar,
 * isClearable); a day picked alone waits for the other (one day alone is the dialog's to set), and the days the module
 * has go nowhere. It is nerve's change to make (usePlanningChange): while the pair is out, it shows and the picker is
 * busy; refused, the module's days show again.
 */
export const ModuleDates = observer(function ModuleDates({ module, editable, ...props }: Props) {
  // hooks
  const { t } = useTranslation();
  const { update } = useModules();
  const { busy, send } = usePlanningChange("modules");
  // states: the pair that is out
  const [out, setOut] = useState<DateRange>();

  const select = async (range: DateRange) => {
    const start_date = renderFormattedPayloadDate(range.from) ?? null;
    const target_date = renderFormattedPayloadDate(range.to) ?? null;
    if ((start_date === null) !== (target_date === null)) return;
    if (start_date === module.start_date && target_date === module.target_date) return;
    setOut(range);
    if (await send(() => update(module.id, { start_date, target_date }))) setOut(undefined);
  };

  const shown = out ?? { from: getDate(module.start_date), to: getDate(module.target_date) };
  return (
    <DateRangeDropdown
      {...props}
      value={{ from: shown.from, to: shown.to }}
      onSelect={(range) => void select(range)}
      placeholder={{ from: t("start_date"), to: t("end_date") }}
      disabled={!editable}
      busy={busy}
    />
  );
});
