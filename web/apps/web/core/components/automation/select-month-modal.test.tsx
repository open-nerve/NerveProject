// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProjectUpdate } from "@nerve/api-client";
import { SelectMonthModal } from "./select-month-modal";

// The auto-archiving's custom range (M3 design 3.19): it opens on the months the project has by then, not on those it
// had as the page loaded nor on what was typed and left the time before; and sends a number of months, as nerve's
// ProjectUpdate takes archive_in, closing once nerve has made it.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const handleClose = vi.fn();
const handleChange = vi.fn(async (_formData: Pick<ProjectUpdate, "archive_in">, _done: () => void) => {});

let host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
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
  handleClose.mockClear();
  handleChange.mockClear();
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

const settle = () => act(async () => vi.advanceTimersByTimeAsync(1_000));
/** Shows the range open or closed, the project's months being these. */
async function show(isOpen: boolean, months: number) {
  await act(async () =>
    root.render(
      <SelectMonthModal isOpen={isOpen} months={months} handleClose={handleClose} handleChange={handleChange} />
    )
  );
  await settle();
}
const field = () => document.querySelector<HTMLInputElement>("#archive_in");
async function type(months: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), months);
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => field()!.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await settle();
}

it("holds the project's months at each opening", async () => {
  await show(false, 3);
  expect(field()).toBeNull();
  await show(true, 7);
  expect(field()?.value).toBe("7");
  await type("9");
  expect(field()?.value).toBe("9");
  await show(false, 7);
  await show(true, 7);
  expect(field()?.value).toBe("7");
});

it("sends the months typed as a number", async () => {
  await show(true, 1);
  await type("6");
  await submit();
  expect(handleChange.mock.calls.map(([formData]) => formData)).toEqual([{ archive_in: 6 }]);
});

it("closes when the change says nerve made the range, not when it is sent, nor by Escape meanwhile", async () => {
  let made: (() => void) | undefined;
  let followed: (() => void) | undefined;
  handleChange.mockImplementationOnce((_formData, done) => {
    made = done;
    return new Promise((resolve) => {
      followed = resolve;
    });
  });
  await show(true, 1);
  await submit();
  await act(async () => field()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(handleClose).not.toHaveBeenCalled();
  await act(async () => {
    made?.();
    followed?.();
  });
  expect(handleClose).toHaveBeenCalledTimes(1);
});
