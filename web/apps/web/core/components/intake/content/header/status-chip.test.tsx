/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { enableStaticRendering } from "mobx-react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { snoozeInstant } from "@/store/issue/intake/status";
import { IntakeStatusChip } from "./status-chip";

// The days a snoozed work item has to go, as the chip of its status says them: those of the browser's calendar from
// today to the day its snooze ends, whatever the hour and the zone. @nerve/i18n's text is its key, then the values it
// was given.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

// Each chip is drawn once, by the clock of its own test: none goes on following it.
beforeAll(() => enableStaticRendering(true));
afterAll(() => enableStaticRendering(false));

const chip = (snoozed_till: string) =>
  renderToStaticMarkup(
    <IntakeStatusChip intake={{ status: "snoozed", snoozed_till, duplicate_to_id: null }} />
  ).replace(/<[^>]*>/g, "");

describe.each(["Asia/Shanghai", "UTC", "America/Los_Angeles"])("in %s", (zone) => {
  beforeEach(() => void vi.stubEnv("TZ", zone));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it.each([0, 9, 23])("counts from today to the day the dialog snoozed it till, at %i o'clock", (hour) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, hour, 30) });
    const said = [25, 26, 27].map((day) => chip(snoozeInstant(new Date(2026, 11, day))));
    expect(said).toEqual([1, 2, 3].map((days) => `intake_issue.status.snoozed.description ${days}`));
    // a time later today, which only the API can snooze it till
    expect(chip(new Date(2026, 11, 24, 23, 59).toISOString())).toBe("intake_issue.status.snoozed.description 0");
  });
});
