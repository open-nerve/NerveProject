// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { draw, host, rest } from "@/lib/fake-dom";
import { CountChip } from "./count-chip";

beforeEach(() => {
  vi.useFakeTimers();
});

it("opens the tooltip it is wrapped in, which says what it counts, as the pointer rests on it", async () => {
  await draw(
    <Tooltip label="There are 7 work items in this project">
      <CountChip count={7} className="h-5" />
    </Tooltip>
  );
  const chip = host.firstElementChild;
  expect([chip?.textContent, chip?.classList.contains("h-5")]).toEqual(["7", true]);
  await rest(chip);
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("There are 7 work items in this project");
});
