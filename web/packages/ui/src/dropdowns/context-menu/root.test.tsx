// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useRef, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextMenu } from ".";

// A finger's way to a context menu: held on the parent, for a menu that takes a long press (a project's tabs); the
// lists' rows, which a finger scrolls and drags, take none. And where the keyboard begins in one that a pointer opened.

const chosen = vi.fn();
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  chosen.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

type Options = Pick<ComponentProps<typeof ContextMenu>, "longPress">;
function Tab(options: Options) {
  const parent = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={parent}>
        <a href="/cycles">Cycles</a>
      </div>
      <ContextMenu
        parentRef={parent}
        items={["Default", "Hide"].map((title) => ({ key: title, title, action: () => chosen(title) }))}
        {...options}
        panelClassName="min-w-32"
      />
    </>
  );
}
const link = () => host.querySelector("a")!;
const shown = () => !document.querySelector('[role="menu"]')!.closest("[inert]");
/** A finger's event on the link, at x, with as many fingers down as given. */
const touch = (type: string, x: number, fingers = 1) =>
  act(async () => {
    const touches = Array.from({ length: fingers }, () => ({ clientX: x, clientY: 0 }));
    link().dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches }));
  });
const rightClick = () =>
  act(async () => void link().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
/** A key where the focus is, and what the browser makes of Enter on a button. */
const key = (name: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    const target = document.activeElement!;
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
    if (target.dispatchEvent(event) && name === "Enter" && target instanceof HTMLButtonElement) target.click();
  });
/** The item the keyboard is on, if any; the menu has the focus in any case. */
const marked = () => {
  expect(document.querySelector('[role="menu"]')!.contains(document.activeElement)).toBe(true);
  return document.activeElement!.getAttribute("role") === "menuitem" ? document.activeElement!.textContent : undefined;
};
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

it("opens after a finger is held on the parent, and an item then acts", async () => {
  await act(async () => root.render(<Tab longPress />));
  await touch("touchstart", 100);
  await pass(499);
  expect(shown()).toBe(false);
  await pass(1);
  expect(shown()).toBe(true);
  expect(document.querySelector('[role="menu"]')!.classList.contains("min-w-32")).toBe(true);
  await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')!.click());
  expect([shown(), chosen.mock.calls.length]).toEqual([false, 1]);
});

it.each([
  { what: "lifted before", next: () => touch("touchend", 100, 0) },
  { what: "moved away", next: () => touch("touchmove", 111) },
  { what: "joined by another", next: () => touch("touchstart", 100, 2) },
])("stays closed for a finger $what", async ({ next }) => {
  await act(async () => root.render(<Tab longPress />));
  await touch("touchstart", 100);
  await pass(300);
  await next();
  await pass(1000);
  expect(shown()).toBe(false);
});

it("stays open as the finger that opened it is lifted, whose press lands beside it, and closes at a later one", async () => {
  await act(async () => root.render(<Tab longPress />));
  await touch("touchstart", 100);
  await pass(500);
  const beside = document.querySelector('[role="menu"]')!.parentElement!;
  const press = () => act(async () => void beside.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  await pass(300);
  await touch("touchend", 100, 0);
  await press();
  expect(shown()).toBe(true);
  await pass(199);
  await press();
  expect(shown()).toBe(true);
  await pass(1);
  await press();
  expect(shown()).toBe(false);
});

it("keeps the keyboard, and the browser's own menu closed, as the browser's contextmenu for the same finger comes beside it", async () => {
  await act(async () => root.render(<Tab longPress />));
  await touch("touchstart", 100);
  await pass(500);
  const beside = document.querySelector('[role="menu"]')!.parentElement!;
  await act(async () => (document.activeElement as HTMLElement).blur());
  const heard = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  await act(async () => void beside.dispatchEvent(heard));
  expect([shown(), heard.defaultPrevented]).toEqual([true, true]);
  await key("ArrowDown");
  expect(marked()).toBe("Default");
});

it("closes at once at a press beside one that no finger opened", async () => {
  await act(async () => root.render(<Tab longPress />));
  await rightClick();
  expect(shown()).toBe(true);
  await act(async () => void document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  expect(shown()).toBe(false);
});

describe("where the keyboard is in one just opened", () => {
  const longPress = async () => {
    await touch("touchstart", 100);
    await pass(500);
    await touch("touchend", 100, 0);
  };
  it.each([
    { by: "a right click", open: rightClick, to: "ArrowDown", from: "the first", item: "Default" },
    { by: "a right click", open: rightClick, to: "ArrowUp", from: "the last", item: "Hide" },
    { by: "a finger held", open: longPress, to: "ArrowDown", from: "the first", item: "Default" },
  ])("by $by: on no item, Enter choosing none, and $to begins with $from", async ({ open, to, item }) => {
    await act(async () => root.render(<Tab longPress />));
    await open();
    expect([shown(), marked()]).toEqual([true, undefined]);
    await key("Enter");
    expect([shown(), chosen.mock.calls]).toEqual([true, []]);
    await key(to);
    expect(marked()).toBe(item);
  });

  it("closed, gives the focus to the link of what it is of, where the press was on neither that nor a control", async () => {
    await act(async () => root.render(<Tab />));
    const before = document.createElement("button");
    host.append(before);
    before.focus();
    await act(async () => void link().parentElement!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })));
    await key("Escape");
    expect([shown(), document.activeElement]).toEqual([false, link()]);
  });

  it("by the keyboard: on the first item, a pointer having opened it before or not", async () => {
    await act(async () => root.render(<Tab />));
    await rightClick();
    await key("Escape");
    expect([shown(), document.activeElement]).toEqual([false, link()]);
    await key("F10", { shiftKey: true });
    expect([shown(), marked()]).toEqual([true, "Default"]);
    await key("ArrowDown");
    expect(marked()).toBe("Hide");
  });
});

it("takes no long press unless asked to", async () => {
  await act(async () => root.render(<Tab />));
  await touch("touchstart", 100);
  await pass(1000);
  expect(shown()).toBe(false);
});
