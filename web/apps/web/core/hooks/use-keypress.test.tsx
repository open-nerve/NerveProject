// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A key the page listens for is not the page's while something open over it takes it: an Escape closes one layer. The
// layers are real, and the focus is on none of them, as after a press of a button in Safari or as the pointer rests.
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { Popover } from "@nerve/propel/popover";
import { button, click, draw, escape, rest, settle } from "@/lib/fake-dom";
import useKeypress from "./use-keypress";

const heard = vi.fn();
function Page() {
  useKeypress("Escape", heard);
  return (
    <>
      <Popover>
        <Popover.Button>days</Popover.Button>
        <Popover.Panel initialFocus={false}>the calendar</Popover.Panel>
      </Popover>
      <Tooltip label="the tooltip">
        <button type="button">hovered</button>
      </Tooltip>
    </>
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  heard.mockClear();
});

it.each([
  { layer: "calendar", open: () => click(button("days")) },
  { layer: "tooltip", open: () => rest(button("hovered")) },
])("an Escape that closes a $layer is not the page's, and the next one is", async ({ layer, open }) => {
  await draw(<Page />);
  const isOpen = () => !!document.body.textContent?.includes(`the ${layer}`);
  await open();
  await settle(1_000);
  await act(async () => (document.activeElement as HTMLElement).blur());
  expect([isOpen(), document.activeElement]).toEqual([true, document.body]);
  await escape();
  await settle(1_000);
  expect([isOpen(), heard.mock.calls.length]).toEqual([false, 0]);
  await escape();
  expect(heard).toHaveBeenCalledOnce();
});
