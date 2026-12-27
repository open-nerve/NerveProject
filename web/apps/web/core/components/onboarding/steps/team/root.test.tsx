// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Enter in the onboarding's invitation step does what it does in the members page's dialog of the same fields: in an
// address it sends the invitations, on a button it presses it. The step, its form, the members' store and HTTP are
// real.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { profilePage } from "@/components/assets/fake-profile-page";
import { json } from "@/lib/auth/fake-nerve";
import { invitationOf } from "@/store/member/workspace/fake-members";
import type { RootStore } from "@/store/root.store";
import { InviteTeamStep } from "./root";

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    start: async () => {},
    state: { status: "signed-in", loginId: "invite-team" },
    subscribe: () => () => {},
  },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const INVITATIONS = "/api/v0/workspaces/ws/invitations";
let tab: Awaited<ReturnType<typeof profilePage>>;
const done = vi.fn(async () => {});
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const addresses = () => [...tab.container.querySelectorAll<HTMLInputElement>('input[id$=".email"]')];
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
/**
 * Enter pressed on the focused element, with what a browser then does by itself and jsdom does not, unless a handler
 * prevented it: a click of the button, or, in a form's input, of the form's first button that submits it.
 */
const enter = (element: HTMLInputElement | HTMLButtonElement) =>
  act(async () => {
    element.focus();
    const key = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
    if (!element.dispatchEvent(key)) return;
    const submits = [...element.form!.querySelectorAll("button")].find((button) => button.type === "submit");
    (element instanceof HTMLButtonElement ? element : submits)?.click();
    await vi.advanceTimersByTimeAsync(20);
  });
const sent = () => tab.nerve.to(INVITATIONS).map((call) => call.body);

it.each([
  { where: "in an address", on: () => addresses()[0]! },
  { where: "on Continue", on: () => tab.button("continue") },
])("Enter $where sends the invitations", async ({ on }) => {
  await type(addresses()[0]!, "ann@example.com");
  await enter(on());
  expect(sent()).toEqual([{ invitations: [{ email: "ann@example.com", role: 15 }] }]);
  expect(tab.container.textContent).toContain("onboarding.invite.links.title");
});

it("Enter on the step's other buttons adds a row, takes it out, and puts the invitations off", async () => {
  await enter(tab.button("onboarding.invite.add_another"));
  expect(addresses()).toHaveLength(2);
  await enter(tab.button("workspace_settings.settings.members.modal.remove_row"));
  expect(addresses()).toHaveLength(1);
  await enter(tab.button("onboarding.invite.later"));
  expect(done).toHaveBeenCalledOnce();
  expect(sent()).toEqual([]);
});
