// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { RootStore } from "@/store/root.store";
import { ProfileSettingsModal } from "./modal";

// Which page the account's settings show, opened again as they close: the store is the real one, the dialog a
// stand-in that shows its children (fake-controls.ts), the pages and the sidebar the name of the page they are given.

vi.mock("@nerve/ui", () => import("@/lib/fake-controls"));
vi.mock("./content", () => ({ ProfileSettingsContent: ({ activeTab }: { activeTab: string }) => <p>{activeTab}</p> }));
vi.mock("./sidebar", () => ({ ProfileSettingsSidebarRoot: () => null }));

let app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  app = new RootStore(new FakeNerve().client());
  await draw(
    <StoreContext.Provider value={app}>
      <ProfileSettingsModal />
    </StoreContext.Provider>
  );
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const page = () => host.querySelector("p")!.textContent;

it("stays on the page it is opened on, opened again just after it closed", async () => {
  await act(async () => app.commandPalette.toggleProfileSettingsModal({ activeTab: "general", isOpen: true }));
  await act(async () => host.querySelector<HTMLElement>('button[aria-label="close"]')!.click());
  expect(app.commandPalette.profileSettingsModal.isOpen).toBe(false);
  await act(async () => app.commandPalette.toggleProfileSettingsModal({ activeTab: "preferences", isOpen: true }));
  expect(page()).toBe("preferences");
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(page()).toBe("preferences");
});
