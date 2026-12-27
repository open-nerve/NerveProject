/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EStartOfTheWeek } from "@nerve/types";
import { getOrderedDays, renderWeekdayName } from "@nerve/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";

type Props = {
  showWeekends: boolean;
};

const WEEKDAYS = Array.from({ length: 7 }, (_, weekday) => weekday);

export const CalendarWeekHeader = observer(function CalendarWeekHeader(props: Props) {
  const { showWeekends } = props;
  const { language } = useTranslation();
  // hooks
  const { data } = useUserProfile();
  const startOfWeek = data?.start_of_the_week;

  // derived
  const orderedDays = getOrderedDays(WEEKDAYS, (weekday) => weekday, startOfWeek);

  return (
    <div
      className={`relative sticky top-0 z-[1] grid divide-subtle-1 text-13 font-medium md:divide-x-[0.5px] ${
        showWeekends ? "grid-cols-7" : "grid-cols-5"
      }`}
    >
      {orderedDays.map((day) => {
        if (!showWeekends && (day === EStartOfTheWeek.SUNDAY || day === EStartOfTheWeek.SATURDAY)) return null;

        return (
          <div key={day} className="flex h-11 items-center justify-center bg-layer-1 px-4 md:justify-end">
            {renderWeekdayName(day, language)}
          </div>
        );
      })}
    </div>
  );
});
