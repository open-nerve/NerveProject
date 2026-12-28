// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { noContent, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { escape, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { DeleteApiTokenModal } from "./delete-token-modal";

// What the dialog that revokes an API token does once nerve has settled the revocation (M2 design 7.7, M3 design 7.1):
// the dialog and the tokens' store are real, over a fake nerve.

const onClose = vi.fn();
let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockReset();
  tab = await pageTab();
  await tab.show(<DeleteApiTokenModal isOpen onClose={onClose} tokenId="t-deploy" />);
  await press("delete");
});

describe("DeleteApiTokenModal", () => {
  it("revokes the token once its dialog is confirmed, and is not to be dismissed until nerve has; then says so and closes", async () => {
    await press("deleting");
    await escape();
    expect(tab.sent()).toEqual([["DELETE", "/api/v0/api-tokens/t-deploy", undefined]]);
    expect([toasts, onClose.mock.calls]).toEqual([[], []]);
    await tab.answer(noContent());
    expect([toasts.map((toast) => toast.type), onClose.mock.calls.length]).toEqual([["success"], 1]);
  });

  it("says nerve's reason when it refuses, and stays open", async () => {
    await tab.answer(problem(404, "identity.api_token_not_found"));
    expect([toasts, onClose.mock.calls]).toEqual([
      [
        {
          type: "error",
          title: "workspace_settings.settings.api_tokens.delete.error.title",
          message: "errors.api_token_not_found",
        },
      ],
      [],
    ]);
  });

  it.each([
    { settles: "is made", response: noContent },
    { settles: "is refused", response: () => problem(404, "identity.api_token_not_found") },
  ])(
    "says nothing, nor closes, when the revocation $settles after another tab moved this one to another account",
    async ({ response }) => {
      await act(async () => switchAccount());
      await tab.answer(response());
      expect([toasts, onClose.mock.calls]).toEqual([[], []]);
    }
  );
});
