// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { click, settle } from "@/lib/fake-dom";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { WorkspaceMenuRoot } from "./workspace-menu-root";

// The menu of the caller's workspaces reads them again each time it opens, as he may have made or joined one in another
// tab since the page read them. Stores, SWR, HTTP and the menu are real.

vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));

const SWITCHER = "aria_labels.projects_sidebar.open_workspace_switcher";
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.nerve.respond = undefined;
  tab.nerve.calls.length = 0;
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter initialEntries={["/ws"]}>
        <Routes>
          <Route path="/:workspaceSlug" element={<WorkspaceMenuRoot />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>
  );
});
afterEach(() => tab.close());

const reads = () => tab.nerve.to("/api/v0/workspaces");
const asked = (count: number) => act(async () => until(() => reads().length === count, `read ${count}`));
const inMenu = (selector: string) => [...document.querySelectorAll(`[role="menu"] ${selector}`)];
/** The links that open a workspace, not those of the one shown (its settings, inviting) nor a new one's. */
const entries = () =>
  inMenu("a")
    .map((entry) => entry.getAttribute("href"))
    .filter((href) => href !== "/create-workspace" && !href?.includes("/settings"));

it("reads the workspaces again as it opens, the ones held there meanwhile, and shows one joined since", async () => {
  expect(reads()).toEqual([]);
  await click(SWITCHER);
  await asked(1);
  expect(entries()).toEqual(["/ws"]);
  await act(async () => reads()[0]!.answer(json(200, { data: [tab.workspace, workspaceOf("joined-since")] })));
  await settle();
  expect(entries()).toEqual(["/ws", "/joined-since"]);
  // closed and opened again, once SWR no longer joins it to the read before
  await click(SWITCHER);
  await settle(5_000);
  await click(SWITCHER);
  await asked(2);
});

it("keeps the workspaces held when nerve does not give them again, and says so", async () => {
  await click(SWITCHER);
  await asked(1);
  await act(async () => reads()[0]!.answer(problem(503, "server_busy")));
  await settle();
  expect(entries()).toEqual(["/ws"]);
  expect(inMenu('[role="alert"]').map((line) => line.textContent)).toEqual([
    expect.stringContaining("errors.server_busy"),
  ]);
  // no retry, which the menu's keys do not reach: opened again, it reads them again
  expect(inMenu('[role="alert"] button')).toEqual([]);
  await click(SWITCHER);
  await settle(5_000);
  await click(SWITCHER);
  await asked(2);
});
