/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { heldChange, lateSettlings, signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { drawnOnce } from "@/lib/fake-component";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { useInvitationChanges } from "./use-invitation-changes";

// What the members page sends for each change of an invitation, and what it does with nerve's answer (M3 design 7.1,
// 7.5): the hook runs in a component drawn once, with stand-ins for the store's changes, which nerve answers when the
// test says. Its session is fake-tab.ts's.

const page = vi.hoisted(() => ({
  updateMemberInvitation: vi.fn(),
  deleteMemberInvitation: vi.fn(),
  closeDialog: vi.fn(),
}));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({
    workspace: {
      updateMemberInvitation: page.updateMemberInvitation,
      deleteMemberInvitation: page.deleteMemberInvitation,
    },
  }),
}));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

/** Each change the page makes, by its store change: the role's and the deletion's. */
const changes = [
  {
    change: "a role",
    store: page.updateMemberInvitation,
    make: () => drawnOnce(useInvitationChanges).changeRole("acme", "i-dan", 5),
  },
  {
    change: "a deletion",
    store: page.deleteMemberInvitation,
    make: () => drawnOnce(useInvitationChanges).remove("acme", "i-dan", page.closeDialog),
  },
];

beforeEach(() => {
  signedIn();
  for (const store of [page.updateMemberInvitation, page.deleteMemberInvitation]) {
    store.mockReset();
    store.mockResolvedValue(undefined);
  }
  page.closeDialog.mockReset();
  toasts.length = 0;
});

describe("useInvitationChanges", () => {
  it("sends a pending invitation's new role as its number, to the invitation's workspace", async () => {
    await drawnOnce(useInvitationChanges).changeRole("acme", "i-dan", 5);
    expect([page.updateMemberInvitation.mock.calls, toasts]).toEqual([[["acme", "i-dan", { role: 5 }]], []]);
  });

  it("deletes an invitation of the workspace, and says so, its dialog closed once nerve has", async () => {
    const deletion = heldChange<undefined>();
    page.deleteMemberInvitation.mockReturnValueOnce(deletion.sent);
    const deleted = drawnOnce(useInvitationChanges).remove("acme", "i-dan", page.closeDialog);
    expect(page.deleteMemberInvitation.mock.calls).toEqual([["acme", "i-dan"]]);
    expect([page.closeDialog.mock.calls, toasts]).toEqual([[], []]);
    deletion.answer(undefined);
    await deleted;
    expect(page.closeDialog.mock.calls.length).toBe(1);
    expect(toasts).toEqual([
      { type: "success", title: "toast.success", message: "workspace_settings.settings.members.invitation_removed" },
    ]);
  });

  it.each(changes)("shows nerve's reason when it refuses $change, its dialog open", async ({ store, make }) => {
    store.mockRejectedValueOnce(refusal(409, "workspace.invitation_responded"));
    await make();
    expect(page.closeDialog.mock.calls).toEqual([]);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.workspace_invitation_responded" }]);
  });

  describe.each(changes)("$change", ({ store, make }) => {
    it.each(lateSettlings)(
      "does nothing on the page when it $settles after another tab moved this one to another account",
      async ({ settle }) => {
        const change = heldChange<undefined>();
        store.mockReturnValueOnce(change.sent);
        const made = make();
        switchAccount();
        settle(change);
        await made;
        expect([page.closeDialog.mock.calls, toasts]).toEqual([[], []]);
      }
    );
  });
});
