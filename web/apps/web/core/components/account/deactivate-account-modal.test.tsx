// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { noContent, problem } from "@/lib/auth/fake-nerve";
import { all, dialog, escape, names, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { DeactivateAccountModal } from "./deactivate-account-modal";

// What the deactivation dialog does with nerve's answer (M3 design 7.1, 7.5, W9): the dialog, its buttons and the
// account's store are real, over a fake nerve; whether the deactivation ended the tab's session, which only the token
// manager knows, the test says.

const session = vi.hoisted(() => ({ endSession: vi.fn<(loginId: string | undefined) => Promise<boolean>>() }));
vi.mock("@/lib/auth/api-client", async () => (await import("@/lib/auth/fake-tab")).tabWith(session));

const onClose = vi.fn();
let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  session.endSession.mockReset();
  onClose.mockReset();
  tab = await pageTab();
  await tab.show(<DeactivateAccountModal isOpen onClose={onClose} />);
  await press("confirm");
});

describe("DeactivateAccountModal", () => {
  it("sends the deactivation once, and cannot be dismissed until nerve has answered", async () => {
    expect(names("button", dialog())).toEqual(["cancel", "deactivating"]);
    await press("deactivating");
    await escape();
    expect(onClose).not.toHaveBeenCalled();
    session.endSession.mockResolvedValueOnce(true);
    await tab.answer(noContent());
    expect(tab.sent()).toEqual([["POST", "/api/v0/me/deactivate", undefined]]);
  });

  it("says the account is deactivated, and closes, once the deactivation ended the tab's session", async () => {
    session.endSession.mockResolvedValueOnce(true);
    await tab.answer(noContent());
    expect(session.endSession.mock.calls).toEqual([["x"]]);
    expect(toasts).toEqual([{ type: "success", title: "toast.success", message: "account_deactivated" }]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("says nothing, and stays, when it ended no session of the tab's: another tab had moved it to another account", async () => {
    session.endSession.mockResolvedValueOnce(false);
    await tab.answer(noContent());
    expect([toasts, onClose.mock.calls]).toEqual([[], []]);
  });

  it("stays when nerve refuses, says why itself, with no toast, and may be confirmed again", async () => {
    await tab.answer(problem(409, "workspace.sole_admin"));
    expect(all("alert", dialog()).map((alert) => alert.textContent)).toEqual(["errors.workspace_sole_admin"]);
    expect([toasts, onClose.mock.calls, session.endSession.mock.calls]).toEqual([[], [], []]);
    await press("confirm");
    expect(tab.nerve.calls).toHaveLength(2);
    expect(all("alert", dialog()), "no reason while it is asked again").toEqual([]);
  });
});
