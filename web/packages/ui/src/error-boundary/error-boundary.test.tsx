// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act, useState, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModalCore, ModalTitle } from "../modals";
import { ErrorBoundary } from "./error-boundary";

// A region that crashes as it renders (ErrorBoundary): what is around it goes on, and it is tried again by its retry or
// by a new resetKey. The regions are real components; whether one crashes is the test's to say.

vi.mock("@nerve/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const broken = { sidebar: false, page: false };
/** A region that holds a count of its own, to tell a region kept from one mounted again. */
function Region({ name }: { name: keyof typeof broken }) {
  const [count, setCount] = useState(0);
  if (broken[name]) throw new Error(`${name} crashed`);
  return (
    <button type="button" id={name} onClick={() => setCount(count + 1)}>
      {count}
    </button>
  );
}

let root: Root;
let container: HTMLElement;
const render = (resetKey: string) =>
  act(async () =>
    root.render(
      <>
        <ErrorBoundary resetKey={resetKey}>
          <Region name="sidebar" />
        </ErrorBoundary>
        <ErrorBoundary resetKey={resetKey}>
          <Region name="page" />
        </ErrorBoundary>
      </>
    )
  );
const region = (name: keyof typeof broken) => container.querySelector<HTMLButtonElement>(`#${name}`);
const alerts = () => container.querySelectorAll('[role="alert"]');
const press = (button: HTMLButtonElement | null) => act(async () => button?.click());

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(broken, { sidebar: false, page: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

it("says that the region crashed and leaves the one beside it as it was", async () => {
  await render("one");
  await press(region("page"));
  broken.sidebar = true;
  await render("one");
  expect(alerts()).toHaveLength(1);
  expect(alerts()[0]?.textContent).toContain("something_went_wrong");
  expect(region("page")?.textContent).toBe("1");
});

it("tries the region again when asked, and says so again while it still crashes", async () => {
  broken.page = true;
  await render("one");
  await press(alerts()[0]!.querySelector("button"));
  expect(alerts()).toHaveLength(1);
  broken.page = false;
  await press(alerts()[0]!.querySelector("button"));
  expect(alerts()).toHaveLength(0);
  expect(region("page")?.textContent).toBe("0");
});

it("tries a crashed region again with a new resetKey, which leaves the others mounted", async () => {
  await render("one");
  await press(region("page"));
  broken.sidebar = true;
  await render("one");
  broken.sidebar = false;
  await render("two");
  expect(alerts()).toHaveLength(0);
  expect(region("sidebar")).not.toBeNull();
  expect(region("page")?.textContent).toBe("1");
});

const dialog = () => document.querySelector('[role="dialog"]');
const escape = () =>
  act(async () => {
    dialog()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });

it("keeps a dialog whose content crashed, closable, over a page that goes on", async () => {
  broken.sidebar = true;
  const close = vi.fn();
  await act(async () =>
    root.render(
      <>
        <Region name="page" />
        <ModalCore isOpen handleClose={close}>
          <ModalTitle>A dialog</ModalTitle>
          <Region name="sidebar" />
        </ModalCore>
      </>
    )
  );
  expect(dialog()?.querySelector('[role="alert"]')).not.toBeNull();
  expect(region("page")).not.toBeNull();
  await escape();
  expect(close).toHaveBeenCalledTimes(1);
});

it("closes a dialog its content alone closes once that content has crashed, and only then", async () => {
  const dismiss = vi.fn();
  const show = (isOpen: boolean) =>
    act(async () =>
      root.render(
        <ModalCore isOpen={isOpen} dismiss={dismiss}>
          <ModalTitle>A dialog</ModalTitle>
          <Region name="sidebar" />
        </ModalCore>
      )
    );
  await show(true);
  await escape();
  expect(dismiss).not.toHaveBeenCalled();
  broken.sidebar = true;
  await show(true);
  await escape();
  expect(dismiss).toHaveBeenCalledTimes(1);
  // tried again and whole, or closed and opened again, it is its content's to close again
  broken.sidebar = false;
  await press(dialog()!.querySelector('[role="alert"] button'));
  await escape();
  broken.sidebar = true;
  await show(true);
  await show(false);
  await vi.waitFor(() => expect(dialog()).toBeNull());
  broken.sidebar = false;
  await show(true);
  await escape();
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it("offers to close a dialog whose content crashed, where there is a way to", async () => {
  broken.sidebar = true;
  const handleClose = vi.fn();
  const dismiss = vi.fn();
  const show = (closing: ComponentProps<typeof ModalCore>["handleClose"], instead?: () => void) =>
    act(async () =>
      root.render(
        <ModalCore isOpen handleClose={closing} dismiss={instead}>
          <Region name="sidebar" />
        </ModalCore>
      )
    );
  const button = () =>
    [...dialog()!.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "close");
  await show(handleClose);
  await press(button()!);
  expect(handleClose).toHaveBeenCalledTimes(1);
  // handleClose asks the content, which is gone
  await show(handleClose, dismiss);
  await press(button()!);
  expect([handleClose.mock.calls.length, dismiss.mock.calls.length]).toEqual([1, 1]);
  // its request is out
  await show(undefined);
  expect(button()).toBeUndefined();
});

it("offers no close where the region is no dialog", async () => {
  broken.page = true;
  await render("one");
  expect([...alerts()[0]!.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["common.retry"]);
});
