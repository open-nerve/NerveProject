// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { snoozeInstant } from "@/lib/intake/status";
import { IntakeStatusChip } from "./status-chip";

// The days a snoozed work item has to go, as the chip of its status says them: those of the browser's calendar from
// today to the day its snooze ends, whatever the hour and the zone. @nerve/i18n's text is its key, then the values it
// was given.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

const chip = async (snoozed_till: string) => {
  await draw(<IntakeStatusChip intake={{ status: "snoozed", snoozed_till, duplicate_to_id: null }} />);
  return host.textContent;
};

describe.each(["Asia/Shanghai", "UTC", "America/Los_Angeles"])("in %s", (zone) => {
  beforeEach(() => void vi.stubEnv("TZ", zone));
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([0, 9, 23])("counts from today to the day the dialog snoozed it till, at %i o'clock", async (hour) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, hour, 30) });
    for (const days of [1, 2, 3])
      // oxlint-disable-next-line no-await-in-loop -- one chip after the other
      expect(await chip(snoozeInstant(new Date(2026, 11, 24 + days)))).toBe(
        `intake_issue.status.snoozed.description ${days}`
      );
    // a time later today, which only the API can snooze it till
    expect(await chip(new Date(2026, 11, 24, 23, 59).toISOString())).toBe("intake_issue.status.snoozed.description 0");
  });
});
