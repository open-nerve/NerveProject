// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ViewsPageStateProvider, useViewsPageState } from "./page-state";
import { ViewListHeader } from "./view-list-header";

// The search of a project's views list, in its header: the page's own, and one with the cycles' and the modules' lists.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ project: { getProjectMemberIds: () => [] } }) }));

const Searched = () => <output>{useViewsPageState().choices.search}</output>;

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <ViewsPageStateProvider>
        <ViewListHeader projectId="p-web" />
        <Searched />
      </ViewsPageStateProvider>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const field = () => host.querySelector("input");
const press = (key: string) =>
  act(async () => field()!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

it("has no search to stop at until it is opened, and none once Escape has cleared and closed it", async () => {
  expect(field()).toBeNull();
  await act(async () => host.querySelector<HTMLElement>('button[aria-label="common.search.label"]')?.click());
  expect(document.activeElement).toBe(field());
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), "Bugs");
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(host.querySelector("output")?.textContent).toBe("Bugs");
  await press("Escape");
  expect([host.querySelector("output")?.textContent, field() === null]).toEqual(["", false]);
  await press("Escape");
  expect(field()).toBeNull();
});
