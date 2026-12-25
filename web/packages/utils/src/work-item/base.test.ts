/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, it } from "vitest";
import { getComputedDisplayProperties, getDescriptionPlaceholderI18n, shouldHighlightIssueDueDate } from "./base";

// A list's display properties on a page that keeps them in the browser (M6 P7a spec 2.5): a work item's cycle and
// modules show unless the page's settings hide them, as nerve's own defaults show them (DefaultListDisplayProperties).

it("shows a work item's cycle and modules unless the settings say otherwise", () => {
  expect(getComputedDisplayProperties({})).toMatchObject({ cycle: true, modules: true });
  expect(getComputedDisplayProperties()).toMatchObject({ cycle: true, modules: true });
});

it("keeps a cycle or modules the settings hide hidden", () => {
  expect(getComputedDisplayProperties({ cycle: false })).toMatchObject({ cycle: false, modules: true });
  expect(getComputedDisplayProperties({ modules: false })).toMatchObject({ cycle: true, modules: false });
});

it("asks for a description only where there is none and nobody is writing one", () => {
  expect(getDescriptionPlaceholderI18n(false, true)).toBe("common.click_to_add_description");
  expect(getDescriptionPlaceholderI18n(true, true)).toBe("common.press_for_commands");
  expect(getDescriptionPlaceholderI18n(false, false)).toBe("common.press_for_commands");
  expect(getDescriptionPlaceholderI18n(true, false)).toBe("common.press_for_commands");
});

it.each([
  ["2026-10-14", "started", true],
  ["2026-10-15", "started", true],
  ["2026-10-16", "started", false],
  ["2026-10-14", "completed", false],
  ["2026-10-14", "cancelled", false],
  ["2026-10-14", undefined, false],
  [null, "started", false],
] as const)(
  "the due date %s of work that is %s stands out on the day the caller says it is: %s",
  (date, group, out) => {
    expect(shouldHighlightIssueDueDate(date, group, "2026-10-15")).toBe(out);
  }
);
