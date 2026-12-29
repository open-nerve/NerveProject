// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, settle, takeDown } from "@/lib/fake-dom";
import { useHandsFocus } from "./use-hands-focus";

const named = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!;
function Row({ to }: { to: string }) {
  const row = useHandsFocus(() => named(to));
  return (
    <div ref={row}>
      <button type="button" aria-label="choice" />
    </div>
  );
}
const page = (to?: string) =>
  draw(
    <>
      <input aria-label="first" />
      <input aria-label="second" />
      {to && <Row to={to} />}
    </>
  );
const focused = () => document.activeElement?.getAttribute("aria-label");
beforeEach(() => void vi.useFakeTimers());
afterEach(takeDown);

it("hands the focus in it on as it goes, to what that is by then, and not before", async () => {
  await page("first");
  await act(async () => named("choice").focus());
  await page("second");
  await settle();
  expect(focused(), "drawn again, it is there still").toBe("choice");
  await page();
  await settle();
  expect(focused()).toBe("second");
});
it("leaves the focus where it is, elsewhere or nowhere, as it goes by itself", async () => {
  await page("first");
  await act(async () => named("second").focus());
  await page();
  await settle();
  expect(focused()).toBe("second");
  await page("first");
  await act(async () => named("second").blur());
  await page();
  await settle();
  expect(document.activeElement).toBe(document.body);
});
