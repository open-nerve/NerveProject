// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Enter in the onboarding's invitation step does what it does in the members page's dialog of the same fields: in an
// address it sends the invitations, on a button it presses it. The step, its form, the members' store and HTTP are
// real.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, allNamed, type } from "@/lib/fake-dom";
import { profilePage } from "@/components/assets/fake-profile-page";
import { json } from "@/lib/auth/fake-nerve";
import { invitationOf } from "@/store/member/workspace/fake-members";
import { InviteTeamStep } from "./root";

const INVITATIONS = "/api/v0/workspaces/ws/invitations";
let tab: Awaited<ReturnType<typeof profilePage>>;
const done = vi.fn(async () => {});
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await profilePage();
  tab.nerve.respond = (call) => {
    if (call.path === INVITATIONS) call.answer(json(201, { data: [invitationOf("ann", {}, "ws")] }));
    else tab.answer(call);
  };
  await tab.render(<InviteTeamStep workspace={tab.workspace} onDone={done} />);
});
afterEach(async () => {
  await tab.dispose();
  done.mockClear();
});

const addresses = () => [...tab.container.querySelectorAll<HTMLInputElement>('input[id$=".email"]')];
/**
 * Enter pressed on the focused element, with what a browser then does by itself and jsdom does not, unless a handler
 * prevented it: a click of the button, or, in a form's input, of the form's first button that submits it.
 */
const enter = (element: HTMLInputElement | HTMLButtonElement) =>
  act(async () => {
    element.focus();
    const key = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
    if (!element.dispatchEvent(key)) return;
    const submits = [...element.form!.querySelectorAll("button")].find((control) => control.type === "submit");
    (element instanceof HTMLButtonElement ? element : submits)?.click();
    await vi.advanceTimersByTimeAsync(20);
  });
const sent = () => tab.nerve.to(INVITATIONS).map((call) => call.body);

it.each([
  { where: "in an address", on: () => addresses()[0]! },
  { where: "on Continue", on: () => button("continue") },
])("Enter $where sends the invitations", async ({ on }) => {
  await type(addresses()[0]!, "ann@example.com");
  await enter(on());
  expect(sent()).toEqual([{ invitations: [{ email: "ann@example.com", role: 15 }] }]);
  expect(tab.container.textContent).toContain("onboarding.invite.links.title");
});

it("sends the invitations once however often it is asked, Continue out of use until nerve answers", async () => {
  tab.nerve.respond = undefined;
  await type(addresses()[0]!, "ann@example.com");
  const sends = button("continue");
  await enter(sends);
  expect(sends.getAttribute("aria-disabled")).toBe("true");
  await enter(sends);
  await enter(addresses()[0]!);
  expect(sent()).toHaveLength(1);
  await act(async () => tab.nerve.to(INVITATIONS)[0]!.answer(json(201, { data: [invitationOf("ann", {}, "ws")] })));
  expect(tab.container.textContent).toContain("onboarding.invite.links.title");
});

it("Enter on the step's other buttons adds a row, takes it out, and puts the invitations off", async () => {
  await enter(button("onboarding.invite.add_another"));
  expect(addresses()).toHaveLength(2);
  await enter(allNamed("button", "workspace_settings.settings.members.modal.remove_row")[0]!);
  expect(addresses()).toHaveLength(1);
  await enter(button("onboarding.invite.later"));
  expect(done).toHaveBeenCalledOnce();
  expect(sent()).toEqual([]);
});
