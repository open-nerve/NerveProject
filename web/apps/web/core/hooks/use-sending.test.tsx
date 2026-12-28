// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { draw } from "@/lib/fake-dom";
import { heldChange } from "@/lib/auth/fake-tab";
import { useSending } from "./use-sending";

// One request at a time from a control (useSending), each held until the test settles it.

let control: ReturnType<typeof useSending>;
function Control() {
  control = useSending();
  return null;
}
beforeEach(async () => {
  await draw(<Control />);
});

it("sends nothing while the last is out, though asked before the page has shown it", async () => {
  const [first, second] = [heldChange<string>(), vi.fn(async () => "second")];
  let given: Promise<unknown>[] = [];
  await act(async () => {
    given = [control.send(() => first.sent)];
    expect([control.isOut(), control.sending]).toEqual([true, false]);
    given.push(control.send(second));
  });
  expect([control.sending, second.mock.calls.length]).toEqual([true, 0]);
  await act(async () => first.answer("first"));
  expect([control.isOut(), control.sending]).toEqual([false, false]);
  expect(await Promise.all(given)).toEqual(["first", undefined]);
  await act(() => control.send(second));
  expect(second).toHaveBeenCalledOnce();
});

it("is free again after a request that failed, whose failure it hands on", async () => {
  const refused = new Error("refused");
  let heard: unknown;
  await act(() => control.send(() => Promise.reject(refused)).catch((error: unknown) => void (heard = error)));
  expect([heard, control.isOut(), control.sending]).toEqual([refused, false, false]);
});
