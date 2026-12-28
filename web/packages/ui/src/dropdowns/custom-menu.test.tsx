// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ControlLink } from "../control-link";
import { CustomMenu } from "./custom-menu";

const rowClicked = vi.fn(),
  linkFollowed = vi.fn(),
  chosen = vi.fn();
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(async () => {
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
  for (const heard of [rowClicked, linkFollowed, chosen]) heard.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A row of a list: a click on it opens what it shows, by the link that fills it, and its menu is in the link. */
async function renderRow({ portal = false } = {}) {
  await act(async () =>
    root.render(
      <div role="presentation" onClick={rowClicked}>
        <ControlLink href="/work-item" onClick={linkFollowed}>
          Work item
          <CustomMenu ellipsis ariaLabel="Options" portalElement={portal ? document.body : undefined}>
            <CustomMenu.MenuItem onClick={chosen}>Edit</CustomMenu.MenuItem>
          </CustomMenu>
        </ControlLink>
      </div>
    )
  );
}
const button = () => host.querySelector<HTMLButtonElement>('button[aria-label="Options"]')!;
const menu = () => document.querySelector('[role="menu"]');
const item = () => document.querySelector<HTMLElement>('[role="menuitem"]')!;

async function tick() {
  await act(async () => vi.advanceTimersByTimeAsync(50));
}
/** What a press sends: the device's pointer events, then a click. Tells whether the browser would follow the link. */
async function press(element: HTMLElement, pointerType: string) {
  const event = { bubbles: true, cancelable: true, button: 0, pointerType };
  let follows = true;
  await act(async () => {
    element.dispatchEvent(new PointerEvent("pointerdown", event));
    element.dispatchEvent(new PointerEvent("pointerup", event));
    follows = element.dispatchEvent(new PointerEvent("click", event));
  });
  await tick();
  return follows;
}
async function enter() {
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    )
  );
  await tick();
}
function expectRowUntouched() {
  expect(linkFollowed).not.toHaveBeenCalled();
  expect(rowClicked).not.toHaveBeenCalled();
}

it.each(["mouse", "touch", "pen"])("a %s's press on the button opens the menu, not the row around it", async (by) => {
  await renderRow();

  expect(await press(button(), by)).toBe(false);
  expect(menu()).not.toBeNull();
  expectRowUntouched();

  // and the next one closes it
  expect(await press(button(), by)).toBe(false);
  expect(menu()).toBeNull();
  expectRowUntouched();
});

it("a click with no pointer before it, a screen reader's, opens the menu alone too", async () => {
  await renderRow();

  await act(async () => button().click());
  await tick();

  expect(menu()).not.toBeNull();
  expectRowUntouched();
});

it.each([
  ["mouse", false],
  ["mouse", true],
  ["touch", false],
  ["touch", true],
])("a %s's press on an item chooses it alone (its menu in a portal: %s)", async (by, portal) => {
  await renderRow({ portal });
  await press(button(), by);

  expect(await press(item(), by)).toBe(false);

  expect(chosen).toHaveBeenCalledTimes(1);
  expect(menu()).toBeNull();
  expectRowUntouched();
});

it("an item that prevents its click's default keeps the click in the menu as well", async () => {
  chosen.mockImplementation((event: React.MouseEvent) => event.preventDefault());
  await renderRow();
  await press(button(), "mouse");

  await press(item(), "mouse");

  expect(chosen).toHaveBeenCalledTimes(1);
  expectRowUntouched();
});

it("the keyboard opens the menu and chooses an item without the row", async () => {
  await renderRow();
  button().focus();

  await enter();
  expect(menu()).not.toBeNull();
  await enter();

  expect(chosen).toHaveBeenCalledTimes(1);
  expect(menu()).toBeNull();
  expect(document.activeElement).toBe(button());
  expectRowUntouched();
});

it("a press on the row beside the menu still opens the row", async () => {
  await renderRow();

  await press(host.querySelector("a")!, "touch");

  expect(linkFollowed).toHaveBeenCalledTimes(1);
  expect(rowClicked).toHaveBeenCalledTimes(1);
  expect(menu()).toBeNull();
});

it("an item that is a link is followed by Enter, and left to the browser to open elsewhere", async () => {
  const followed = vi.fn((event: React.MouseEvent) => event.preventDefault());
  const link = <a href="/cycles">Cycles</a>;
  await act(async () =>
    root.render(
      <div role="presentation" onClick={rowClicked}>
        <CustomMenu ellipsis ariaLabel="Options">
          <CustomMenu.MenuItem render={link} title="Cycles">
            <svg />
          </CustomMenu.MenuItem>
          <CustomMenu.MenuItem onClick={chosen}>Edit</CustomMenu.MenuItem>
        </CustomMenu>
      </div>
    )
  );
  await press(button(), "mouse");
  expect([item().tagName, item().getAttribute("href"), item().title]).toEqual(["A", "/cycles", "Cycles"]);

  // the browser's own press on the link, in another tab with Ctrl held say: its default is left to it
  expect(await press(item(), "mouse")).toBe(true);
  expect([menu(), rowClicked.mock.calls]).toEqual([null, []]);

  button().focus();
  await enter();
  item().addEventListener("click", followed as unknown as EventListener);
  await enter();
  expect(followed).toHaveBeenCalledTimes(1);
  expect([menu(), rowClicked.mock.calls]).toEqual([null, []]);
});

it("closes once its button is out of reach with the part of the page it is in", async () => {
  await renderRow();
  await press(button(), "mouse");
  expect(menu()).not.toBeNull();
  host.toggleAttribute("inert", true);
  await tick();
  expect(menu()).toBeNull();
  host.toggleAttribute("inert", false);
});
