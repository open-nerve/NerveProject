// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it } from "vitest";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { host, settle } from "@/lib/fake-dom";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { ProfileSidebar } from "./sidebar";

// The card of a profile page's user when another read of the workspace's members overtakes its own, which then says
// neither who they are nor why not (Reconciled): it reads them again, and says he is no member. Stores, SWR and HTTP
// are real.

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.nerve.respond = undefined;
  tab.nerve.calls.length = 0;
});
afterEach(() => tab.close());

const reads = () => tab.nerve.to("/api/v0/workspaces/ws/members");
const asked = (count: number) => act(async () => until(() => reads().length === count, `read ${count} of the members`));
const loading = () => host.querySelector('[role="status"]');
const answer = (at: number) =>
  act(async () => reads()[at]!.answer(json(200, { data: [membershipOf("Ann", {}, "ws")] })));

it("reads the members again when another read of them overtook its own, and says he is not one of them", async () => {
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter initialEntries={["/ws/profile/u-Zoe/assigned"]}>
        <Routes>
          <Route path="/:workspaceSlug/profile/:userId/:profileViewId" element={<ProfileSidebar />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>
  );
  await asked(1);
  expect(loading()).not.toBeNull();
  const other = tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace).catch(() => "refused");
  await asked(2);
  await act(async () => reads()[1]!.answer(problem(503, "server_busy")));
  expect(await other).toBe("refused");
  // the page's own read says neither who is a member nor why nobody knows
  await answer(0);
  await asked(3);
  await answer(2);
  await settle(3_000);
  expect([loading(), reads().length]).toEqual([null, 3]);
  expect(host.textContent).toBe("profile.details.not_a_member");
});
