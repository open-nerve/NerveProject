// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceInvitation } from "@nerve/api-client";
import { heldChange, type HeldChange, lateSettlingsAnswering, switchAccount } from "@/lib/auth/fake-tab";
import { all, dialog, draw, get, pick, press, settle, type } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { SendWorkspaceInvitationModal } from "./invite-modal";

// What the invitation form sends, and what it does with nerve's answer (M3 design 2 W4, 7.1): the modal, its inputs and
// its lists are real; the test types an address, picks a role and sends as a person would, and settles the invitations.

const page = { invite: vi.fn(), onClose: vi.fn() };
let sent: HeldChange<WorkspaceInvitation[]>;
const show = async (isOpen = true) => {
  await draw(<SendWorkspaceInvitationModal isOpen={isOpen} onClose={page.onClose} invite={page.invite} />);
  await settle(1_000);
};
beforeEach(async () => {
  vi.useFakeTimers();
  sent = heldChange();
  page.invite.mockReset().mockImplementation(() => sent.sent);
  page.onClose.mockReset();
  await show();
});

const WORDS = "workspace_settings.settings.members";
const address = () => get("textbox", `${WORDS}.modal.placeholder`) as HTMLInputElement;
const GUEST = "role_details.guest.title";
const MEMBER = "role_details.member.title";
/** Types email in the one row, picks its role by the name's key, and sends the form. */
async function invite(email: string, role: string) {
  await type(address(), email);
  await press(all("button", dialog()).find((button) => button.textContent?.startsWith("role_details.")));
  await pick(role);
  await press(`${WORDS}.modal.button`);
}
const settled = async (settling: () => void) => {
  await act(async () => settling());
  await settle();
};
/** What is said under the address. */
const saidUnder = () =>
  (address().getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join("");

describe("SendWorkspaceInvitationModal", () => {
  it("empties once it has gone, and never what is typed into it once it is open again", async () => {
    await type(address(), "d");
    await press("cancel");
    expect(page.onClose).toHaveBeenCalledOnce();
    await show(false);
    await show();
    await type(address(), "dave@example.com");
    await settle(1_000);
    expect(address().value).toBe("dave@example.com");
    await press("cancel");
    await show(false);
    await show();
    expect(address().value).toBe("");
  });

  it("sends its rows as nerve's WorkspaceInvitationsCreate, each role a number; then closes, and says so", async () => {
    await invite("dave@example.com", GUEST);
    await press(`${WORDS}.modal.button_loading`);
    expect(page.invite.mock.calls).toEqual([[{ invitations: [{ email: "dave@example.com", role: 5 }] }]]);
    expect(page.onClose).not.toHaveBeenCalled();
    await settled(() => sent.answer([]));
    expect(page.onClose).toHaveBeenCalledOnce();
    expect(toasts).toEqual([
      { type: "success", title: "toast.success", message: `${WORDS}.invitations_sent_successfully` },
    ]);
  });

  // the address is checked by rule P, the pages' and nerve's one rule (M8 P5 spec §2.6), and sent trimmed as nerve
  // trims it
  it("sends an address with an apostrophe, trimmed of the ASCII white space around it", async () => {
    await invite(" o'brien@example.com\t", MEMBER);
    expect(page.invite.mock.calls).toEqual([[{ invitations: [{ email: "o'brien@example.com", role: 15 }] }]]);
  });

  it.each(["dave", "ab@bücher.de"])(
    "sends nothing for %s, no address nerve takes, and says so under it",
    async (none) => {
      await invite(none, MEMBER);
      expect([page.invite.mock.calls, page.onClose.mock.calls, toasts]).toEqual([[], [], []]);
      expect([saidUnder(), document.activeElement]).toEqual([`${WORDS}.modal.errors.invalid`, address()]);
    }
  );

  it("stays open when nerve refuses a row, says why under it, and has no toast", async () => {
    await invite("dave@example.com", MEMBER);
    await settled(() =>
      sent.refuse(refusal(422, "validation_failed", [{ field: "invitations[0].email", code: "duplicate" }]))
    );
    expect([page.onClose.mock.calls, toasts]).toEqual([[], []]);
    expect(saidUnder()).not.toBe("");
    expect(document.activeElement).toBe(address());
  });

  it("stays open, and shows nerve's reason, when it refuses the invitations", async () => {
    await invite("dave@example.com", MEMBER);
    await settled(() => sent.refuse(refusal(403, "forbidden")));
    expect(page.onClose).not.toHaveBeenCalled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
  });

  it.each(lateSettlingsAnswering<WorkspaceInvitation[]>([]))(
    "neither closes nor speaks when the invitations' answer $settles after another tab moved this one to another account",
    async ({ settle: settling }) => {
      await invite("dave@example.com", MEMBER);
      await settled(() => {
        switchAccount();
        settling(sent);
      });
      expect([page.onClose.mock.calls, toasts]).toEqual([[], []]);
    }
  );
});
