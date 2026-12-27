// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { RootStore } from "@/store/root.store";
import { ProfileSettingsModal } from "./modal";

// Which page the account's settings show, opened again as they close: the store is the real one, the dialog a
// stand-in that shows its children (fake-controls.ts), the pages and the sidebar the name of the page they are given.

vi.mock("@nerve/ui", () => import("@/lib/fake-controls"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("./content", () => ({ ProfileSettingsContent: ({ activeTab }: { activeTab: string }) => <p>{activeTab}</p> }));
vi.mock("./sidebar", () => ({ ProfileSettingsSidebarRoot: () => null }));

let app: RootStore;
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  app = new RootStore(new FakeNerve().client());
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <ProfileSettingsModal />
      </StoreContext.Provider>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.useRealTimers();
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
