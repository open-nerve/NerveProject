// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModalCore } from "@nerve/ui";
import { draw, escape, settle, takeDown } from "@/lib/fake-dom";
import { useOwnEscape } from "./use-own-escape";

const heard = vi.fn<(which: string) => void>();
function Form({ which }: { which: string }) {
  useOwnEscape(() => heard(which));
  return <input aria-label={which} />;
}
const at = (which: string) => document.querySelector<HTMLElement>(`[aria-label="${which}"]`)!;

beforeEach(async () => {
  vi.useFakeTimers();
  heard.mockReset();
  await draw(
    <>
      <ModalCore isOpen dismiss={() => {}}>
        <Form which="below" />
      </ModalCore>
      <ModalCore isOpen dismiss={() => {}}>
        <Form which="above" />
      </ModalCore>
      <Form which="page" />
    </>
  );
  await settle(400);
});
afterEach(takeDown);

it("an Escape pressed in a dialog is heard by that dialog's form, not by another's nor by one of the page behind", async () => {
  await act(async () => at("above").focus());
  await escape({}, at("above"));
  expect(heard.mock.calls.flat()).toEqual(["above"]);
});
it("an Escape pressed in none, as where the focus was lost, is heard by all", async () => {
  await escape({}, document.body);
  expect(heard.mock.calls.flat().toSorted()).toEqual(["above", "below", "page"]);
});
