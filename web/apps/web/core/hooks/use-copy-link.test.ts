/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { drawnOnce } from "@/lib/fake-component";
import { toasts } from "@/lib/fake-toast";
import { heldChange, lateSettlings, signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { useCopyLink, useCopyProjectLink, useCopyText } from "./use-copy-link";

// Copying a link (M3 design 7.7): the hooks run in a component drawn once, with stand-ins for the clipboard's write,
// which the browser allows or refuses as the test says, and for the address's workspace.

const browser = vi.hoisted(() => ({ copyTextToClipboard: vi.fn(), copyUrlToClipboard: vi.fn() }));
vi.mock("@nerve/utils", () => ({
  copyTextToClipboard: browser.copyTextToClipboard,
  copyUrlToClipboard: browser.copyUrlToClipboard,
}));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "acme" }) }));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));

beforeEach(() => {
  signedIn();
  browser.copyTextToClipboard.mockReset();
  browser.copyTextToClipboard.mockResolvedValue(undefined);
  browser.copyUrlToClipboard.mockReset();
  browser.copyUrlToClipboard.mockResolvedValue(undefined);
  toasts.length = 0;
});

describe("useCopyLink", () => {
  it("writes the link to the clipboard and says what was copied", async () => {
    await drawnOnce(useCopyLink)("/acme/projects/p-web/issues", "the copied");
    expect(browser.copyUrlToClipboard.mock.calls).toEqual([["/acme/projects/p-web/issues"]]);
    expect(toasts).toEqual([{ type: "success", title: "common.link_copied", message: "the copied" }]);
  });

  it("says it could not when the browser does not let the page write the clipboard, and does not reject", async () => {
    browser.copyUrlToClipboard.mockRejectedValueOnce(new DOMException("Write permission denied.", "NotAllowedError"));
    await expect(drawnOnce(useCopyLink)("/acme/projects/p-web/issues", "the copied")).resolves.toBeUndefined();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "something_went_wrong_please_try_again" }]);
  });
});

describe("useCopyText", () => {
  it("writes the text to the clipboard as it is, not as a link, and says what was copied", async () => {
    await drawnOnce(useCopyText)("nerve_pat_1", "the copied");
    expect([browser.copyTextToClipboard.mock.calls, browser.copyUrlToClipboard.mock.calls]).toEqual([
      [["nerve_pat_1"]],
      [],
    ]);
    expect(toasts).toEqual([{ type: "success", title: "toast.success", message: "the copied" }]);
  });

  it("says it could not when the browser does not let the page write the clipboard, and does not reject", async () => {
    browser.copyTextToClipboard.mockRejectedValueOnce(new DOMException("Write permission denied.", "NotAllowedError"));
    await expect(drawnOnce(useCopyText)("nerve_pat_1", "the copied")).resolves.toBeUndefined();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "something_went_wrong_please_try_again" }]);
  });
});

describe("useCopyProjectLink", () => {
  it("copies the link of the project's work items in the address's workspace", async () => {
    await drawnOnce(useCopyProjectLink)("p-web");
    expect(browser.copyUrlToClipboard.mock.calls).toEqual([["/acme/projects/p-web/issues"]]);
    expect(toasts).toEqual([
      { type: "success", title: "common.link_copied", message: "project_link_copied_to_clipboard" },
    ]);
  });
});

for (const kind of ["link", "text", "project"] as const) {
  for (const switches of [1, 2]) {
    it.each(lateSettlings)(
      `${kind} copy $settles after ${switches} account changes without following into the current session`,
      async ({ settle }) => {
        const pending = heldChange<undefined>();
        const write = kind === "text" ? browser.copyTextToClipboard : browser.copyUrlToClipboard;
        write.mockReturnValueOnce(pending.sent);
        const finished =
          kind === "project"
            ? drawnOnce(useCopyProjectLink)("p-web")
            : kind === "text"
              ? drawnOnce(useCopyText)("old account text", "old account copied")
              : drawnOnce(useCopyLink)("/acme/projects/p-web/issues", "old account copied");
        expect(write).toHaveBeenCalledTimes(1);
        expect(toasts).toEqual([]);
        for (let count = 0; count < switches; count++) switchAccount();
        const currentToast = { type: "success", title: "Current session", message: "Keep this" };
        toasts.push(currentToast);
        settle(pending);
        await expect(finished).resolves.toBeUndefined();
        expect(toasts).toEqual([currentToast]);
        expect(write).toHaveBeenCalledTimes(1);
      }
    );
  }
}
