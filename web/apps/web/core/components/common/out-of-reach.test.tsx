// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a page keeps out of reach, beside a menu of Headless UI's, which marks what is beside its button inert too, and
// writes back what it found there as it closes: what the page says holds, whichever of the two went first.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CustomMenu } from "@nerve/ui";
import { button, click, draw, escape, host, settle, takeDown } from "@/lib/fake-dom";
import { OutOfReach } from "./out-of-reach";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

// as a browser has it: the property, which Headless UI writes, is the attribute, which React does
beforeEach(() => {
  vi.useFakeTimers();
  Reflect.defineProperty(HTMLElement.prototype, "inert", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("inert");
    },
    set(this: HTMLElement, value: boolean) {
      this.toggleAttribute("inert", value);
    },
  });
});
afterEach(async () => {
  await takeDown();
  Reflect.deleteProperty(HTMLElement.prototype, "inert");
});

const show = (when: boolean) =>
  draw(
    <>
      <OutOfReach when={when}>
        <p>the page</p>
      </OutOfReach>
      <CustomMenu label="over it" ariaLabel="over it">
        <CustomMenu.MenuItem onClick={() => {}}>an entry</CustomMenu.MenuItem>
      </CustomMenu>
    </>
  );
const isInert = () => host.querySelector("p")!.closest("[inert]") !== null;
const menu = () => document.querySelector("[role=menu]");

it.each([true, false])(
  "is by the page alone once a menu beside it closes: out of reach as that opened, %s",
  async (was) => {
    await show(was);
    await click(button("over it"));
    await settle();
    expect([menu() !== null, isInert()]).toEqual([true, true]);
    await show(!was);
    expect(isInert()).toBe(true);
    await escape();
    await settle(1_000);
    expect([menu(), isInert()]).toEqual([null, !was]);
  }
);
