// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { heldChange, lateSettlings, signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { emptyShown, pick, shown, submitModalForm } from "@/lib/fake-controls";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { SendWorkspaceInvitationModal } from "./invite-modal";

// What the invitation form sends, and what it does with nerve's answer (M3 design 2 W4, 7.1): the modal renders on
// the server, with stand-ins for its inputs, selects and buttons (fake-controls.ts), which keep the props they were
// given; the test types an address and picks a role as a person would, and submits the form. Its session is
// fake-tab.ts's.

const page = vi.hoisted(() => ({ invite: vi.fn(), onClose: vi.fn() }));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/ui", () => import("@/lib/fake-controls"));
vi.mock("@makeplane/propel/components/input", () => import("@/lib/fake-controls"));
vi.mock("@nerve/propel/button", () => import("@/lib/fake-controls"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

/** Renders the form, types email in its one row, picks the role labelled role (its name's key), and submits it. */
async function invite(email: string, role: string) {
  renderToStaticMarkup(<SendWorkspaceInvitationModal isOpen onClose={page.onClose} invite={page.invite} />);
  const [address] = shown.inputs;
  const [roles] = shown.selects;
  if (!address || !roles) throw new Error("the form showed no row");
  address.onChange({ target: { value: email } });
  pick(roles, role);
  await submitModalForm();
}

beforeEach(() => {
  signedIn();
  page.invite.mockReset();
  page.invite.mockResolvedValue([]);
  page.onClose.mockClear();
  toasts.length = 0;
  emptyShown();
});

describe("SendWorkspaceInvitationModal", () => {
  it("empties once it has gone, and never what is typed into it once it is open again", async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    const root = createRoot(document.createElement("div"));
    const show = (isOpen: boolean) =>
      act(async () =>
        root.render(<SendWorkspaceInvitationModal isOpen={isOpen} onClose={page.onClose} invite={page.invite} />)
      );
    // the one row's address as it was rendered last
    const address = () => shown.inputs.at(-1) as { value?: string; onChange: (event: object) => void };
    const type = (text: string) => act(async () => address().onChange({ target: { value: text } }));
    const cancel = () =>
      act(async () =>
        shown.buttons.findLast((button) => button.children === "cancel")?.onClick?.({ preventDefault: () => {} })
      );
    await show(true);
    await type("d");
    await cancel();
    expect(page.onClose).toHaveBeenCalledTimes(1);
    await show(false);
    await act(async () => vi.advanceTimersByTimeAsync(100));
    await show(true);
    await type("dave@example.com");
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(address().value).toBe("dave@example.com");
    await cancel();
    await show(false);
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    await show(true);
    expect(address().value).toBe("");
    await act(async () => root.unmount());
    vi.useRealTimers();
  });

  it("sends its rows as nerve's WorkspaceInvitationsCreate, each role a number; then closes, and says so", async () => {
    await invite("dave@example.com", "role_details.guest.title");
    expect(page.invite.mock.calls).toEqual([[{ invitations: [{ email: "dave@example.com", role: 5 }] }]]);
    expect(page.onClose).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([
      {
        type: "success",
        title: "toast.success",
        message: "workspace_settings.settings.members.invitations_sent_successfully",
      },
    ]);
  });

  it("sends nothing for an address that is none", async () => {
    await invite("dave", "role_details.member.title");
    expect([page.invite.mock.calls, page.onClose.mock.calls, toasts]).toEqual([[], [], []]);
  });

  // the address is checked by rule P, the pages' and nerve's one rule (M8 P5 spec §2.6), and sent trimmed as nerve
  // trims it
  it("sends an address with an apostrophe, trimmed of the ASCII white space around it", async () => {
    await invite(" o'brien@example.com\t", "role_details.member.title");
    expect(page.invite.mock.calls).toEqual([[{ invitations: [{ email: "o'brien@example.com", role: 15 }] }]]);
  });

  it("sends nothing for an address with a Unicode domain, and says under it that it is invalid", async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () =>
      root.render(<SendWorkspaceInvitationModal isOpen onClose={page.onClose} invite={page.invite} />)
    );
    await act(async () => shown.inputs.at(-1)?.onChange({ target: { value: "ab@bücher.de" } }));
    await act(submitModalForm);
    expect([page.invite.mock.calls, page.onClose.mock.calls, toasts]).toEqual([[], [], []]);
    expect(host.textContent).toContain("workspace_settings.settings.members.modal.errors.invalid");
    await act(async () => root.unmount());
  });

  // the message the form then shows under the row is W4's to check: the render does not show what is set after it
  it("stays open, with no toast, when nerve refuses a row", async () => {
    page.invite.mockRejectedValueOnce(
      refusal(422, "validation_failed", [{ field: "invitations[0].email", code: "duplicate" }])
    );
    await invite("dave@example.com", "role_details.member.title");
    expect([page.onClose.mock.calls, toasts]).toEqual([[], []]);
  });

  it("stays open, and shows nerve's reason, when it refuses the invitations", async () => {
    page.invite.mockRejectedValueOnce(refusal(403, "forbidden"));
    await invite("dave@example.com", "role_details.member.title");
    expect(page.onClose.mock.calls).toEqual([]);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
  });

  it.each(lateSettlings)(
    "neither closes nor speaks when the invitations' answer $settles after another tab moved this one to another account",
    async ({ settle }) => {
      const sent = heldChange<undefined>();
      page.invite.mockReturnValueOnce(sent.sent);
      const submitted = invite("dave@example.com", "role_details.member.title");
      await vi.waitFor(() => expect(page.invite).toHaveBeenCalledTimes(1));
      switchAccount();
      settle(sent);
      await submitted;
      expect([page.onClose.mock.calls, toasts]).toEqual([[], []]);
    }
  );
});
