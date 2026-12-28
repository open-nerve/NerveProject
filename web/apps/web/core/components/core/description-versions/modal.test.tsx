// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import React, { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, takeDown } from "@/lib/fake-dom";
import { heldChange } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { ApiError } from "@/lib/api-error";
import { refusal } from "@/lib/fake-refusal";
import { DescriptionVersionsModal } from "./modal";
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/hooks/store/use-workspace", () => ({ useWorkspace: () => ({ getWorkspaceBySlug: () => ({ id: "ws" }) }) }));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/fake-editor"));
vi.mock("@makeplane/propel/components/avatar", () => ({ Avatar: () => null }));
vi.mock("@makeplane/propel/components/tooltip", () => ({
  Tooltip: ({ children }: React.PropsWithChildren) => children,
}));
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let clipboard: ReturnType<typeof heldChange<void>>;
let write: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;
beforeEach(() => {
  vi.useFakeTimers();
  clipboard = heldChange<void>();
  write = vi.fn(() => clipboard.sent);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } });
});
afterEach(async () => {
  await takeDown();
  clipboard.answer();
  if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  else Reflect.deleteProperty(navigator, "clipboard");
});
const close = vi.fn();
function render(html: string | undefined, restore: (html: string) => Promise<unknown>, error?: unknown) {
  close.mockClear();
  return draw(
    <DescriptionVersionsModal
      activeVersionDescription={html}
      activeVersionDetails={{ id: "v", ownerId: "actor", lastSavedAt: "2026-10-30T00:00:00Z" }}
      handleClose={close}
      handleNavigation={() => {}}
      handleRestore={restore}
      isNextDisabled={false}
      isPrevDisabled={false}
      isOpen
      isRestoreDisabled={false}
      projectId="A"
      workspaceSlug="ws"
      error={error}
      retry={async () => {}}
    />
  );
}
/** The description shown. */
const shown = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="description"]')?.value;
const restoreButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "common.actions.restore"
  )!;
it.each([403, 422])("keeps the dialog and HTML when restoration is refused (%s)", async (status) => {
  // Catch on the test-owned promise prevents a deliberately old fire-and-forget implementation from leaking to Vitest.
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((_, no) => {
    reject = no;
  });
  void promise.catch(() => {});
  const restore = vi.fn(() => promise);
  await render("<p>chosen</p>", restore);
  await act(async () => restoreButton().click());
  await act(async () => restoreButton().click());
  expect(restore).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  await act(async () => reject(new ApiError(status, { code: "forbidden", title: "refused", status })));
  expect(close).not.toHaveBeenCalled();
  expect(shown()).toBe("<p>chosen</p>");
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  await act(async () => restoreButton().click());
  expect(restore).toHaveBeenCalledTimes(2);
});
it("empty HTML is a loaded value and success closes only after confirmation", async () => {
  let resolve!: () => void;
  const promise = new Promise<void>((yes) => {
    resolve = yes;
  });
  const restore = vi.fn(() => promise);
  await render("", restore);
  expect(shown()).toBe("");
  await act(async () => restoreButton().click());
  expect(restore).toHaveBeenCalledWith("");
  expect(close).not.toHaveBeenCalled();
  await act(async () => resolve());
  expect(close).toHaveBeenCalledOnce();
});
it("unread HTML cannot be restored as an invented empty description", async () => {
  const restore = vi.fn(async () => {});
  await render(undefined, restore);
  expect(restoreButton().disabled).toBe(true);
  await act(async () => restoreButton().click());
  expect(restore).not.toHaveBeenCalled();
});

const said = () => document.querySelector('[role="alert"]')?.textContent;
it("keeps the HTML it has under why it could not be read again, with a retry, and restores nothing meanwhile", async () => {
  await render("cached HTML", async () => {}, refusal(503, "server_busy"));
  expect(shown()).toBe("cached HTML");
  expect(said()).toBe("common.reread_failederrors.server_busycommon.retry");
  expect(restoreButton().disabled).toBe(true);
});
it.each([
  ["with the HTML it had", "cached HTML"],
  ["with none", undefined],
])("says why nerve refused the version, without a retry nor what it holds, %s", async (_, html) => {
  await render(html, async () => {}, refusal(403, "forbidden"));
  expect([shown(), said()]).toEqual([undefined, "errors.forbidden"]);
  expect(restoreButton().disabled).toBe(true);
});

it("names the real modal with ModalTitle and has no positive tab order", async () => {
  await render("chosen", async () => {});
  const dialog = document.querySelector('[role="dialog"]')!;
  const label = dialog.getAttribute("aria-labelledby");
  expect(label).not.toBeNull();
  expect(document.getElementById(label!)?.textContent).toBe("description_versions.title");
  expect([...dialog.querySelectorAll<HTMLElement>("[tabindex]")].filter((node) => node.tabIndex > 0)).toHaveLength(0);
});
it.each([true, false])("markdownCopyWaitsAndReportsRefusalOnce (accepted=%s)", async (accepted) => {
  await render("<h1>Chosen</h1><p><strong>bold</strong></p>", async () => {});
  const copy = document.querySelector<HTMLButtonElement>('[aria-label="common.actions.copy_markdown"]')!;
  await act(async () => {
    copy.click();
    copy.click();
  });
  expect.soft(write.mock.calls).toEqual([["# Chosen\n\n**bold**\n"]]);
  expect.soft(toasts).toHaveLength(0);
  await act(async () => copy.click());
  expect(write).toHaveBeenCalledOnce();
  await act(async () =>
    accepted ? clipboard.answer() : clipboard.refuse(new DOMException("denied", "NotAllowedError"))
  );
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.type).toBe(accepted ? "success" : "error");
  await act(async () => copy.click());
  expect(write).toHaveBeenCalledTimes(2);
});
it("copies the Markdown of a description with an image that has no file, and none for the image", async () => {
  await render("<p>chosen</p><image-component></image-component>", async () => {});
  const copy = document.querySelector<HTMLButtonElement>('[aria-label="common.actions.copy_markdown"]')!;
  await act(async () => copy.click());
  expect(write.mock.calls).toEqual([["chosen\n"]]);
  await act(async () => clipboard.answer());
  expect(toasts.map(({ type }) => type)).toEqual(["success"]);
  await render(undefined, async () => {});
  expect(copy.disabled).toBe(true);
});
it("historyRefusalStaysOpenAndLateReadCannotReplaceSelection holds focus while restore is pending", async () => {
  const pending = heldChange<void>();
  await render("chosen", () => pending.sent);
  await act(async () => {
    restoreButton().focus();
    restoreButton().click();
  });
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => dialog.dispatchEvent(event));
  expect(close).not.toHaveBeenCalled();
  expect(event.defaultPrevented).toBe(true);
  await act(async () => pending.refuse(new Error("refused")));
  expect(close).not.toHaveBeenCalled();
});
