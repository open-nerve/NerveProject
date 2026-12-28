// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, host, key } from "@/lib/fake-dom";
import { useTableKeyboardNavigation } from "./use-table-keyboard-navigation";

const selected = vi.fn();
function Table() {
  const keydown = useTableKeyboardNavigation();
  return (
    <table onKeyDown={keydown}>
      <thead>
        <tr>
          <th tabIndex={0}>Name</th>
          <th tabIndex={0}>Priority</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td tabIndex={0}>One</td>
          <td tabIndex={0}>
            <button className="clickable" onClick={selected}>
              Choose priority
            </button>
          </td>
        </tr>
        <tr>
          <td tabIndex={0}>Two</td>
          <td tabIndex={0}>
            <button disabled onClick={selected}>
              Disabled
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
beforeEach(async () => {
  selected.mockClear();
  await draw(<Table />);
  for (const cell of host.querySelectorAll<HTMLTableCellElement>("td, th")) cell.scrollIntoView = vi.fn();
});
it.each(["Enter", " "])(
  "a cell activates its native control with %s and ignores IME/disabled controls",
  async (value) => {
    const cells = host.querySelectorAll<HTMLTableCellElement>("td");
    await key(value, { isComposing: true }, cells[1]);
    expect(selected).not.toHaveBeenCalled();
    await key(value, {}, cells[1]);
    expect(selected).toHaveBeenCalledTimes(1);
    await key(value, {}, cells[3]);
    expect(selected).toHaveBeenCalledTimes(1);
  }
);
it("uses element siblings across header/body even when the DOM contains whitespace nodes", async () => {
  const cells = host.querySelectorAll<HTMLTableCellElement>("td");
  cells[0].after(document.createTextNode("\n"));
  const header = host.querySelectorAll<HTMLTableCellElement>("th")[1];
  await act(async () => header.focus());
  await key("ArrowDown", {}, header);
  expect(document.activeElement).toBe(cells[1]);
  await key("ArrowLeft", {}, cells[1]);
  expect(document.activeElement).toBe(cells[0]);
  await key("ArrowUp", {}, cells[0]);
  expect(document.activeElement).toBe(host.querySelector("th"));
  await key("ArrowDown", { isComposing: true }, header);
  expect(document.activeElement).toBe(host.querySelector("th"));
});
