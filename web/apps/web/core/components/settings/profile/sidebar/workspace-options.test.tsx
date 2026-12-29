// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { all, button } from "@/lib/fake-dom";
import { ProfileSettingsSidebarWorkspaceOptions } from "./workspace-options";

// The caller's workspaces beside his own settings, which read them as they open, where no workspace's shell has: why
// they could not be read is said there. Stores, SWR and HTTP are real.

vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.nerve.respond = undefined;
  tab.nerve.calls.length = 0;
});
afterEach(() => tab.close());

it("says over the workspaces why they could not be read, and reads them again", async () => {
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <ProfileSettingsSidebarWorkspaceOptions />
      </MemoryRouter>
    </SWRConfig>
  );
  const reads = () => tab.nerve.to("/api/v0/workspaces");
  const said = () => all("alert").map((alert) => alert.textContent);
  await act(async () => until(() => reads().length === 1, "the workspaces"));
  await act(async () => reads()[0]!.answer(problem(503, "server_busy")));
  expect([said(), document.querySelector('a[href="/ws"]') !== null]).toEqual([
    ["common.reread_failederrors.server_busycommon.retry"],
    true,
  ]);
  await act(async () => button("common.retry").click());
  await act(async () => until(() => reads().length === 2, "the workspaces again"));
  await act(async () => reads()[1]!.answer(json(200, { data: [tab.workspace] })));
  expect(said()).toEqual([]);
});
