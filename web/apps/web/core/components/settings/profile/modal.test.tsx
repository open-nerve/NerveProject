// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, dialog, draw, takeDown } from "@/lib/fake-dom";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { RootStore } from "@/store/root.store";
import { ProfileSettingsModal } from "./modal";

// Which page the account's settings show, opened again as they close: the store and the dialog are the real ones, the
// pages and the sidebar the name of the page they are given.

vi.mock("./content", () => ({ ProfileSettingsContent: ({ activeTab }: { activeTab: string }) => <p>{activeTab}</p> }));
vi.mock("./sidebar", () => ({ ProfileSettingsSidebarRoot: () => null }));

let app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  app = new RootStore(new FakeNerve().client());
  await draw(<ProfileSettingsModal />, app);
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const page = () => dialog()?.querySelector("p")?.textContent;

it("stays on the page it is opened on, opened again just after it closed", async () => {
  await act(async () => app.commandPalette.toggleProfileSettingsModal({ activeTab: "general", isOpen: true }));
  await act(async () => button("close").click());
  expect(app.commandPalette.profileSettingsModal.isOpen).toBe(false);
  await act(async () => app.commandPalette.toggleProfileSettingsModal({ activeTab: "preferences", isOpen: true }));
  expect(page()).toBe("preferences");
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(page()).toBe("preferences");
});
