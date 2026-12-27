// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContextMenu } from ".";

// A finger's way to a context menu: held on the parent, for a menu that takes a long press (a project's tabs); the
// lists' rows, which a finger scrolls and drags, take none.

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

function Tab({ longPress }: { longPress?: boolean }) {
  const parent = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={parent}>
        <a href="/cycles">Cycles</a>
      </div>
      <ContextMenu
        parentRef={parent}
        items={[{ key: "hide", title: "Hide", action: chosen }]}
        longPress={longPress}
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

it("takes no long press unless asked to", async () => {
  await act(async () => root.render(<Tab />));
  await touch("touchstart", 100);
  await pass(1000);
  expect(shown()).toBe(false);
});
