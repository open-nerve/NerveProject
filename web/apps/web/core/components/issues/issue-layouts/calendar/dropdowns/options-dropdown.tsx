/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useContext, useState } from "react";
import { observer } from "mobx-react";
import { usePopper } from "react-popper";
import { ChevronUpOutline, MoreVerticalOutline, TickOutline } from "@makeplane/propel/icons";
// oxlint-disable-next-line no-restricted-imports -- to retire: a panel placed on its own terms
import { Popover, Transition } from "@headlessui/react";
// icons
import { useTranslation } from "@nerve/i18n";
import type { IIssueDisplayFilterOptions, TCalendarLayouts } from "@nerve/types";
import { Switch } from "@makeplane/propel/components/switch";
// constants
import { CALENDAR_LAYOUTS } from "@nerve/constants";
import { useCalendarView } from "@/hooks/store/use-calendar-view";
import useSize from "@/hooks/use-window-size";
import { DraftBusyContext } from "../../draft-busy";

/** Changes the page's calendar display (P5b spec 2.5): the fields given replace the page's, the others stay. */
export type TUpdateCalendarDisplay = (change: NonNullable<IIssueDisplayFilterOptions["calendar"]>) => void;

interface ICalendarOptionsDropdown {
  calendarLayout: TCalendarLayouts;
  showWeekends: boolean;
  updateCalendar: TUpdateCalendarDisplay;
}

export const CalendarOptionsDropdown = observer(function CalendarOptionsDropdown(props: ICalendarOptionsDropdown) {
  const { calendarLayout, showWeekends, updateCalendar } = props;

  const { t } = useTranslation();
  // month or week and the weekends change the page's draft: none while it is being saved (P6a spec 2.7, R29)
  const busy = useContext(DraftBusyContext);

  const issueCalendarView = useCalendarView();
  const [windowWidth] = useSize();

  const [referenceElement, setReferenceElement] = useState<HTMLButtonElement | null>(null);
  const [popperElement, setPopperElement] = useState<HTMLDivElement | null>(null);

  const { styles, attributes } = usePopper(referenceElement, popperElement, {
    placement: "auto",
    modifiers: [
      {
        name: "preventOverflow",
        options: {
          padding: 12,
        },
      },
    ],
  });

  const handleLayoutChange = (layout: TCalendarLayouts, closePopover: () => void) => {
    updateCalendar({ layout });

    issueCalendarView.updateCalendarPayload(
      layout === "month"
        ? issueCalendarView.calendarFilters.activeMonthDate
        : issueCalendarView.calendarFilters.activeWeekDate
    );
    if (windowWidth <= 768) closePopover(); // close the popover on mobile
  };

  const handleWeekendsChange = (shown: boolean, closePopover: () => void) => {
    updateCalendar({ show_weekends: shown });
    if (windowWidth <= 768) closePopover(); // close the popover on mobile
  };

  return (
    <Popover className="relative flex items-center">
      {({ open, close: closePopover }) => (
        <>
          <Popover.Button as={React.Fragment}>
            <button type="button" ref={setReferenceElement} disabled={busy} aria-label={t("common.options")}>
              <div
                className={`hidden items-center gap-1.5 rounded-sm bg-layer-1 px-2.5 py-1 text-11 outline-none hover:bg-layer-1 md:flex ${
                  open ? "text-primary" : "text-secondary"
                }`}
              >
                <div className="font-medium">{t("common.options")}</div>
                <div
                  className={`flex h-3.5 w-3.5 items-center justify-center transition-all ${open ? "" : "rotate-180"}`}
                >
                  <ChevronUpOutline width={12} />
                </div>
              </div>
              <div className="md:hidden">
                <MoreVerticalOutline className="h-4 text-secondary" />
              </div>
            </button>
          </Popover.Button>
          <Transition
            as={React.Fragment}
            enter="transition ease-out duration-200"
            enterFrom="opacity-0 translate-y-1"
            enterTo="opacity-100 translate-y-0"
            leave="transition ease-in duration-150"
            leaveFrom="opacity-100 translate-y-0"
            leaveTo="opacity-0 translate-y-1"
          >
            <Popover.Panel className="fixed z-20">
              <div
                ref={setPopperElement}
                style={styles.popper}
                {...attributes.popper}
                className="absolute right-0 z-10 mt-1 min-w-[12rem] overflow-hidden rounded-sm border border-subtle bg-surface-1 p-1 shadow-raised-200"
              >
                <div>
                  {Object.entries(CALENDAR_LAYOUTS).map(([layout, layoutDetails]) => (
                    <button
                      key={layout}
                      type="button"
                      className="flex w-full items-center justify-between gap-2 rounded-sm px-1 py-1.5 text-left text-11 hover:bg-layer-1"
                      onClick={() => handleLayoutChange(layoutDetails.key, closePopover)}
                    >
                      {t(layoutDetails.i18n_title)}
                      {calendarLayout === layout && <TickOutline width={12} height={12} />}
                    </button>
                  ))}
                  <label className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-1 py-1.5 text-left text-11 hover:bg-layer-1">
                    {t("common.actions.show_weekends")}
                    <Switch
                      size="sm"
                      checked={showWeekends}
                      onCheckedChange={(shown) => handleWeekendsChange(shown, closePopover)}
                      aria-label={t("common.actions.show_weekends")}
                    />
                  </label>
                </div>
              </div>
            </Popover.Panel>
          </Transition>
        </>
      )}
    </Popover>
  );
});
