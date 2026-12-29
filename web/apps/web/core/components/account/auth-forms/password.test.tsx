// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { heldChange } from "@/lib/auth/fake-tab";
import { draw, host, type } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { EAuthModes } from "@/helpers/authentication.helper";
import { AuthPasswordForm } from "./password";

// The sign-up form's address under rule P, the pages' and nerve's one rule (M8 P5 spec §2.6; the controller's ruling on
// T6, done in T13): the field drops only the ASCII white space around the address (trimEmail, as an email input does),
// and checkEmailValidity checks the rest as typed, as in the invitation form. The form renders in the DOM with its
// own inputs; the account's store is a stand-in that keeps what the form asks of it.

const account = vi.hoisted(() => ({ signIn: vi.fn(), signUp: vi.fn() }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => account }));

const strong = "Str0ng-Passw0rd!";

beforeEach(async () => {
  account.signUp.mockReset();
  account.signUp.mockResolvedValue(undefined);
  await draw(<AuthPasswordForm mode={EAuthModes.SIGN_UP} />);
});

/** The field of that id. */
const field = (id: string) => host.querySelector<HTMLInputElement>(`#${id}`);

/** Types the address and the password twice, and gives the form's submit button. */
async function fill(email: string) {
  await type(field("email"), email);
  await type(field("password"), strong);
  await type(field("confirm-password"), strong);
  const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!submit) throw new Error("the form shows no submit button");
  return submit;
}

describe("AuthPasswordForm, signing up", () => {
  it("refuses an address with a non-ASCII space before it, as the invitation form does: says so, sends nothing", async () => {
    const submit = await fill("\u00a0ab@example.com");
    expect(host.textContent).toContain("auth.common.email.errors.invalid");
    expect(submit.disabled).toBe(true);
    await act(async () => submit.click());
    expect(account.signUp).not.toHaveBeenCalled();
  });

  it("drops the ASCII white space around an address as typed, and sends it, as the invitation form does", async () => {
    const submit = await fill(" ab@example.com\t");
    expect(host.querySelector<HTMLInputElement>("#email")?.value).toBe("ab@example.com");
    expect(host.textContent).not.toContain("auth.common.email.errors.invalid");
    await act(async () => submit.click());
    expect(account.signUp.mock.calls).toEqual([[{ email: "ab@example.com", password: strong, invitation: undefined }]]);
  });

  it("asks once until nerve has answered, the button pressed keeping the focus", async () => {
    const asked = heldChange<undefined>();
    account.signUp.mockReturnValueOnce(asked.sent);
    const submit = await fill("ab@example.com");
    await act(async () => submit.click());
    await act(async () => submit.click());
    expect([account.signUp.mock.calls.length, document.activeElement]).toEqual([1, submit]);
    await act(async () => asked.refuse(refusal(503, "server_busy")));
    await act(async () => submit.click());
    expect(account.signUp).toHaveBeenCalledTimes(2);
  });
});
