// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { heldChange, type HeldChange } from "@/lib/auth/fake-tab";
import { button, dialog, escape, press, settle } from "@/lib/fake-dom";
import { pageTab } from "@/store/fake-page-tab";
import { accountOf } from "@/store/member/fake-users";
import { seedAccount } from "@/store/user/fake-account";
import { SwitchAccountModal } from "./switch-account-modal";

// The dialog that offers the account switch while onboarding: its sentence (M3 closeout), one key, the address set
// apart within it, so that each language orders the sentence as it does (the stand-in for @nerve/i18n says a key, then
// the values it was given); and its button, by the sign-out the test settles, whose own work is use-sign-out.test.tsx's.

const out = vi.hoisted(() => ({ signOut: vi.fn<() => Promise<boolean>>() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/components/common/use-sign-out", () => ({ useSignOut: () => out.signOut }));

const SWITCH = "onboarding.switch_account.switch";
const onClose = vi.fn();
let leaving: HeldChange<boolean>;
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockReset();
  leaving = heldChange();
  out.signOut.mockReset().mockImplementation(() => leaving.sent);
  const { nerve, app, show } = await pageTab();
  await seedAccount(nerve, app.user, { ...accountOf("bob"), email: "bob@example.com" });
  await show(<SwitchAccountModal isOpen onClose={onClose} />);
});
const answered = async (signedOut: boolean) => {
  await act(async () => leaving.answer(signedOut));
  await settle();
};

describe("the account switch", () => {
  it("says its sentence as one key, the address set apart within it", () => {
    expect(dialog()!.innerHTML).toContain(
      'onboarding.switch_account.description <span class="text-accent-primary">bob@example.com</span>'
    );
  });

  it("signs out once, cannot be dismissed until it has, and closes then", async () => {
    await press(SWITCH);
    await press("onboarding.switch_account.switching");
    await escape();
    expect([out.signOut.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 0]);
    await answered(true);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays, and offers the switch again, the focus on it, when the sign-out was not made", async () => {
    await press(SWITCH);
    await answered(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button(SWITCH));
  });
});
