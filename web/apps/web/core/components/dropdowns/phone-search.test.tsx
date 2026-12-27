/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { emptyShown, shown } from "@/lib/fake-controls";
import { PriorityDropdown } from "./priority";
import { ProjectDropdownBase } from "./project/base";

// On a phone the search of an opened list does not take the focus: its keyboard would cover the list. The select is a
// stand-in that keeps the props it is given (fake-controls.ts); the member's dropdown has a test of its own.

const device = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@nerve/ui", () => import("@/lib/fake-controls"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => device }));

it.each<{ of: string; dropdown: ReactNode }>([
  { of: "priority", dropdown: <PriorityDropdown value="none" onChange={() => {}} buttonVariant="border-with-text" /> },
  {
    of: "project",
    dropdown: (
      <ProjectDropdownBase
        getProjectById={() => undefined}
        projectIds={[]}
        multiple={false}
        value={null}
        onChange={() => {}}
        buttonVariant="border-with-text"
      />
    ),
  },
])("focuses the search as the $of list opens on a desktop, not on a phone", ({ dropdown }) => {
  const focused = [false, true].map((isMobile) => {
    device.isMobile = isMobile;
    emptyShown();
    renderToStaticMarkup(dropdown);
    return shown.searchSelects[0]?.focusSearchOnOpen;
  });
  expect(focused).toEqual([true, false]);
});
