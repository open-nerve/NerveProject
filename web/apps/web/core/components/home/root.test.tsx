// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { find, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { profileOf } from "@/store/user/fake-account";
import { WorkspaceHomeView } from "./root";

// What the workspace's home writes as its tour ends (M3 design 7.1, 7.5): the tour and the stores are real, over a fake
// nerve; what the home shows under the tour is not told here.

vi.mock("./home-body", () => ({ HomeBody: () => null }));

const SKIP = "onboarding.tour.welcome.skip";
let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab();
  const read = tab.app.user.userProfile.fetchUserProfile();
  await act(async () => vi.advanceTimersByTimeAsync(0));
  await tab.answer(json(200, profileOf()));
  await read;
  tab.nerve.calls.length = 0;
  await tab.show(<WorkspaceHomeView />);
  await press(SKIP);
});

describe("WorkspaceHomeView", () => {
  it("writes the tour's end in the caller's profile, and shows it no more", async () => {
    expect(tab.sent()).toEqual([["PATCH", "/api/v0/me/profile", { is_tour_completed: true }]]);
    expect(find("button", SKIP)).toBeDefined();
    await tab.answer(json(200, { ...profileOf(), is_tour_completed: true }));
    expect([find("button", SKIP), toasts]).toEqual([undefined, []]);
  });

  it("shows nerve's reason when it refuses the tour's end, the tour still there", async () => {
    await tab.answer(problem(503, "server_busy"));
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.server_busy" }]);
    expect(find("button", SKIP)).toBeDefined();
  });

  it.each([
    { settles: "is made", response: () => json(200, { ...profileOf(), is_tour_completed: true }) },
    { settles: "is refused", response: () => problem(503, "server_busy") },
  ])(
    "says nothing of the tour's end when it $settles after another tab moved this one to another account",
    async ({ response }) => {
      await act(async () => switchAccount());
      await tab.answer(response());
      expect(toasts).toEqual([]);
    }
  );
});
