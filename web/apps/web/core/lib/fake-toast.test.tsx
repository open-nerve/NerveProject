// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import * as real from "@nerve/propel/toast";
import { all, draw, settle } from "./fake-dom";
import * as fake from "./fake-toast";

// The stand-in for the toasts, held against the real one: the same calls, and what the user reads after each.

vi.unmock("@nerve/propel/toast");

const { SUCCESS, ERROR, LOADING } = real.TOAST_TYPE;
type Toasts = Pick<typeof real, "setToast" | "dismissToast" | "retitleToast">;
/** What each has the user read, in the order said. */
const page: Record<string, { toasts: Toasts; read: () => string[] }> = {
  real: {
    toasts: real,
    read: () =>
      all("dialog")
        .filter((toast) => !toast.hasAttribute("data-ending-style"))
        .map((toast) => toast.textContent ?? "")
        .toReversed(),
  },
  "stand-in": {
    toasts: fake as unknown as Toasts,
    read: () => fake.toasts.map(({ title, message = "" }) => title + message),
  },
};
beforeEach(async () => {
  vi.useFakeTimers();
  await draw(<real.Toast theme="light" label="Notifications" closeLabel="Close" />);
});

it("names its kinds as the real one does", () => {
  expect(fake.TOAST_TYPE).toEqual({ ...real.TOAST_TYPE });
});

it.each(Object.keys(page))(
  "has the user read what the page says, until the page takes it back: the %s",
  async (one) => {
    const { toasts, read } = page[one]!;
    let going = "";
    await act(async () => {
      going = toasts.setToast({ type: LOADING, title: "Saving" });
      toasts.setToast({ type: ERROR, title: "Error", message: "Busy" });
    });
    await settle();
    expect(read()).toEqual(["Saving", "ErrorBusy"]);
    await act(async () => toasts.retitleToast(going, "Signing out"));
    expect(read()).toEqual(["Signing out", "ErrorBusy"]);
    await act(async () => toasts.dismissToast(going));
    await settle();
    expect(read()).toEqual(["ErrorBusy"]);
    // one that is gone is neither taken back again nor given another title
    await act(async () => {
      toasts.dismissToast(going);
      toasts.retitleToast(going, "Late");
    });
    expect(read()).toEqual(["ErrorBusy"]);
  }
);

it.each([
  { one: "real", reads: ["Saved"] },
  { one: "stand-in", reads: ["Saved", "Saved"] },
])("said twice at once: the $one keeps $reads.length", async ({ one, reads }) => {
  const { toasts, read } = page[one]!;
  await act(async () => {
    toasts.setToast({ type: SUCCESS, title: "Saved" });
    toasts.setToast({ type: SUCCESS, title: "Saved" });
  });
  await settle();
  expect(read()).toEqual(reads);
});
