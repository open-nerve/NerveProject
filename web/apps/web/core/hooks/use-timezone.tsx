/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// oxlint-disable-next-line no-restricted-imports -- the list is the same for every account
import useSWR from "swr";
import type { Timezone } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// services
import { TimezoneService } from "@/services/timezone.service";

const timezoneService = new TimezoneService();

// One option for each time zone: the labels of the places that share it, together.
const groupTimezones = (timezones: Timezone[]): Timezone[] => {
  const grouped = new Map<string, Timezone>();
  for (const timezone of timezones) {
    const existing = grouped.get(timezone.value);
    grouped.set(timezone.value, existing ? { ...existing, label: `${existing.label}, ${timezone.label}` } : timezone);
  }
  return Array.from(grouped.values());
};

// An option's content: the offset, then the places, in the page's language.
const timezoneLabel = (offset: string, places: string) => (
  <div className="flex gap-1.5">
    <span className="text-placeholder">{offset}</span>
    <span className="text-secondary">{places}</span>
  </div>
);

const useTimezone = () => {
  const { t } = useTranslation();
  // fetching the timezone from the server
  const {
    data: timezones,
    isLoading: timezoneIsLoading,
    error: timezonesError,
  } = useSWR("TIMEZONES_LIST", () => timezoneService.list(), {
    refreshInterval: 0,
  });

  // derived values
  const isDisabled = timezoneIsLoading || timezonesError || !timezones;

  const options = [
    ...groupTimezones(timezones ?? []).map((timezone) => {
      const places = t(`timezone_places.${timezone.value}`);
      return {
        value: timezone.value,
        // found by nerve's own names of the places too, which are English
        query: `${timezone.value} ${timezone.label}, ${places}, ${timezone.gmt_offset}, ${timezone.utc_offset}`,
        content: timezoneLabel(timezone.utc_offset, places),
      };
    }),
    {
      value: "UTC",
      query: "utc, coordinated universal time",
      content: "UTC",
    },
  ];

  const selectedTimezone = (value: string | undefined) => options.find((option) => option.value === value)?.content;

  return {
    timezones: options,
    isLoading: timezoneIsLoading,
    error: timezonesError,
    disabled: isDisabled,
    selectedValue: selectedTimezone,
  };
};

export default useTimezone;
