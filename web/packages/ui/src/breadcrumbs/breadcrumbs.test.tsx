// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Breadcrumbs } from "./breadcrumbs";

// The breadcrumbs of a page on a narrow window: the last of them, after a way back that a keyboard and a screen reader
// find as any button.

vi.mock("@nerve/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const back = vi.fn();
async function render(width: number, onBack?: () => void) {
  vi.stubGlobal("innerWidth", width);
  await act(async () =>
    root.render(
      <Breadcrumbs onBack={onBack}>
        <Breadcrumbs.Item component="Web" />
        <Breadcrumbs.Item component="Cycles" />
      </Breadcrumbs>
    )
  );
  await act(async () => void window.dispatchEvent(new Event("resize")));
}

it("a narrow window's way back is a button with a name, which goes back", async () => {
  await render(390, back);
  expect(container.textContent).not.toContain("Web");
  const button = container.querySelector("button");
  expect(button?.type).toBe("button");
  expect(button?.getAttribute("aria-label")).toBe("common.go_back");
  await act(async () => button?.click());
  expect(back).toHaveBeenCalledTimes(1);
});

it("there is none in a wide window, nor where there is nowhere to go back to", async () => {
  await render(1280, back);
  expect(container.textContent).toBe("WebCycles");
  expect(container.querySelector("button")).toBeNull();
  await render(390);
  expect(container.querySelector("button")).toBeNull();
  // the last crumb alone, no arrow from nowhere before it
  expect([container.textContent, container.querySelector("svg")]).toEqual(["Cycles", null]);
});
