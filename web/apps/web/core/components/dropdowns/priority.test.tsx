// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { PriorityDropdown } from "./priority";
import type { TButtonVariants } from "./types";

// A priority is named in the page's language wherever its dropdown says it: the button's text, what a screen reader
// hears of an icon alone, the hint, the options and the search among them.

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeAll(async () => {
  await initPromise;
});
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  await setLanguage("en");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function render(language: "en" | "zh-CN", props: Partial<ComponentProps<typeof PriorityDropdown>>) {
  await act(async () => setLanguage(language));
  await act(async () =>
    root.render(<PriorityDropdown buttonVariant="border-with-text" value="high" onChange={() => {}} {...props} />)
  );
}
const button = () => host.querySelector("button")!;
/** What the button's hint says, once the pointer rests on it. */
async function hint() {
  await act(async () => {
    const target = button().querySelector("[data-base-ui-tooltip-trigger]")!;
    for (const type of ["mouseenter", "mousemove"]) target.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    await vi.advanceTimersByTimeAsync(1000);
  });
  return document.querySelector("[data-side]")?.textContent;
}
const options = () => [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent);

it.each(["border-with-text", "background-with-text", "transparent-with-text"] as const)(
  "%s: the button and its hint name the priority in the page's language",
  async (buttonVariant) => {
    await render("zh-CN", { buttonVariant, showTooltip: true });
    expect([button().textContent, await hint()]).toEqual(["优先级: 高", "优先级: 高"]);
    await render("zh-CN", { buttonVariant, showTooltip: true, value: "none" });
    expect([button().textContent, await hint()]).toEqual(["优先级: 无", "优先级: 无"]);
    await render("en", { buttonVariant, showTooltip: true });
    expect([button().textContent, await hint()]).toEqual(["Priority: High", "Priority: High"]);
  }
);

it.each([
  { variant: "border", border: true, ground: true },
  { variant: "background", border: false, ground: true },
  { variant: "transparent", border: false, ground: false },
])("a $variant button has the priority's border, a ground or neither", async ({ variant, border, ground }) => {
  for (const buttonVariant of [`${variant}-with-text`, `${variant}-without-text`] as TButtonVariants[]) {
    // oxlint-disable-next-line no-await-in-loop
    await render("en", { buttonVariant });
    const look = button().querySelector("div")!.classList;
    expect([look.contains("border-priority-high"), look.contains("bg-layer-2")]).toEqual([border, ground]);
  }
});

it("without a priority, the button asks for one", async () => {
  await render("zh-CN", { value: null });
  expect(button().textContent).toBe("优先级: 优先级");
});

it("a screen reader hears the same name of an icon alone", async () => {
  await render("zh-CN", { buttonVariant: "border-without-text" });
  expect(button().textContent).toBe("优先级: 高");
  await render("en", { buttonVariant: "border-without-text" });
  expect(button().textContent).toBe("Priority: High");
});

it("the options have the same names, and the search finds them by these", async () => {
  await render("zh-CN", {});
  await act(async () => button().click());
  await act(async () => vi.advanceTimersByTimeAsync(50));
  expect(options()).toEqual(["紧急", "高", "中", "低", "无"]);
  const search = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "高");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(options()).toEqual(["高"]);
});
