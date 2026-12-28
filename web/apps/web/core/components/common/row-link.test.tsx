// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { clickRowLink, RowLink } from "./row-link";

const opened = vi.fn();
const newTab = vi.fn();
beforeEach(async () => {
  opened.mockClear();
  newTab.mockClear();
  vi.stubGlobal("open", newTab);
  await draw(
    <>
      {["one", "two"].map((name) => (
        <div key={name} data-linked-row>
          <p>
            <RowLink href={`/${name}`} onClick={() => opened(name)}>
              {name}
            </RowLink>
          </p>
          <p>
            {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events, jsx_a11y/no-static-element-interactions -- the keyboard has the row's link */}
            <b id={`count-of-${name}`} onClick={clickRowLink} onAuxClick={clickRowLink}>
              3
            </b>
          </p>
        </div>
      ))}
    </>
  );
});
afterEach(() => vi.unstubAllGlobals());

/** Presses the count of the second row; gives whether its link left the click it had to the browser, if it had any. */
async function press(type: string, init: MouseEventInit) {
  let left: boolean | undefined;
  const seen = (event: Event) => {
    if (!(event.target instanceof HTMLAnchorElement)) return;
    left = !event.defaultPrevented;
    // jsdom has no other page to go to
    event.preventDefault();
  };
  host.addEventListener("click", seen);
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  await act(async () => host.querySelector("#count-of-two")!.dispatchEvent(event));
  host.removeEventListener("click", seen);
  return left;
}

it("a row's link is of its name, and so is a press on what only says something of the row", async () => {
  expect([...host.querySelectorAll("a")].map((link) => link.textContent)).toEqual(["one", "two"]);
  expect(await press("click", {})).toBe(false);
  expect(opened.mock.calls).toEqual([["two"]]);
});
it("a press on it that asks for another tab is the browser's, or opens one", async () => {
  expect(await press("click", { metaKey: true })).toBe(true);
  await press("auxclick", { button: 1 });
  expect(opened).not.toHaveBeenCalled();
  expect(newTab.mock.calls).toEqual([[expect.stringMatching(/\/two$/), "_blank", "noopener,noreferrer"]]);
  // the right one, whose menu the row opens
  await press("auxclick", { button: 2 });
  expect(newTab).toHaveBeenCalledTimes(1);
});
