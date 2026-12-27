// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Why a state cannot be deleted, said by its button's tooltip, which a native disabled button never opens: it takes no
// focus, and not every browser gives it the pointer. The tooltip, the button and its dialog are real.
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { projectOf, stateOf } from "@/store/project/fake-projects";
import { StateDelete } from "./delete";

vi.mock("../use-state-changes", () => ({ useStateChanges: () => ({ remove: vi.fn() }) }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const backlog = { ...stateOf(projectOf("WEB", "w-acme"), "Backlog", "backlog", 10000), default: true };
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
});

it("says why the state cannot be deleted as its button has the keyboard's focus, and opens no dialog when pressed", async () => {
  await act(async () => root.render(<StateDelete state={backlog} totalStates={2} />));
  const button = host.querySelector("button")!;
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    button.focus();
    await vi.advanceTimersByTimeAsync(1_000);
  });
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("project_settings.states.delete.default");
  await act(async () => button.click());
  expect(document.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();
});
