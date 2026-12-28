// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import { PlainButton } from "@nerve/propel/button";
import { ModalCore, ModalTitle } from "@nerve/ui";
import { button, draw, press } from "@/lib/fake-dom";
import { lostFocus } from "@/lib/fake-lost-focus";

// What fails every test of a page: a control natively disabled with the focus on it (fake-environment.ts).

const form = (disabled: boolean) => (
  <fieldset disabled={disabled}>
    <input id="name" />
  </fieldset>
);
/** A button, waiting, and its cancel, out of use meanwhile. */
const both = (busy: boolean) => (
  <>
    <PlainButton loading={busy}>Send</PlainButton>
    <PlainButton disabled={busy}>Cancel</PlainButton>
  </>
);
const dialog = (field: boolean, pressed: boolean) => (
  <ModalCore isOpen dismiss={() => {}}>
    <ModalTitle>Ask</ModalTitle>
    <input id="name" disabled={field} />
    <button type="button" disabled={pressed}>
      Save
    </button>
  </ModalCore>
);

beforeEach(() => {
  vi.useFakeTimers();
});

it("sees a button pressed that is natively disabled for it, and a field disabled with its form", async () => {
  await draw(<button type="button">Save</button>);
  await press("Save");
  expect(lostFocus()).toEqual([]);
  await draw(
    <button type="button" disabled>
      Save
    </button>
  );
  expect(lostFocus()).toEqual(['Save: <button type="button" disabled="">Save</button>']);

  await draw(form(false));
  document.getElementById("name")!.focus();
  await draw(form(true));
  expect(lostFocus()).toEqual(['<input id="name">']);
});

it("sees nothing where the focus stays, or was never on it", async () => {
  await draw(<PlainButton>Save</PlainButton>);
  await press("Save");
  await draw(<PlainButton loading>Save</PlainButton>);
  expect(document.activeElement).toBe(button("Save"));
  await draw(both(false));
  await press("Send");
  await draw(both(true));
  expect(lostFocus()).toEqual([]);
});

it("leaves a dialog's fields to the dialog, and not the button pressed in it", async () => {
  await draw(dialog(false, false));
  document.getElementById("name")!.focus();
  await draw(dialog(true, false));
  expect(lostFocus()).toEqual([]);
  await draw(dialog(false, false));
  await press("Save");
  await draw(dialog(false, true));
  expect(lostFocus()).toEqual(['Save: <button type="button" disabled="">Save</button>']);
});
