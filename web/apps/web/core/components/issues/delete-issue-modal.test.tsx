// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { button, dialog, draw, press, settle, takeDown } from "@/lib/fake-dom";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { noContent, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { accountOf } from "@/store/member/fake-users";
import { seedAccount } from "@/store/user/fake-account";
import { DeleteIssueModal } from "./delete-issue-modal";
import en from "../../../../../packages/i18n/src/locales/en/common.json";
import zh from "../../../../../packages/i18n/src/locales/zh-CN/common.json";
import { signedIn } from "@/lib/auth/fake-tab";
const binding = vi.hoisted(() => ({
  tab: undefined as Awaited<ReturnType<typeof issueStoreTab>> | undefined,
  close: vi.fn(),
  locale: "en" as "en" | "zh",
}));
vi.mock("@nerve/i18n", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { identifier?: string }) => {
      const locale = binding.locale === "en" ? en : zh;
      const value = key
        .split(".")
        .reduce<unknown>(
          (node, part) => (node && typeof node === "object" ? Reflect.get(node, part) : undefined),
          locale
        );
      return typeof value === "string" ? value.replace("{identifier}", values?.identifier ?? "") : key;
    },
  }),
}));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws" }) }));
beforeEach(async () => {
  vi.useFakeTimers();
  binding.close.mockReset();
  binding.locale = "en";
  signedIn("one");
  binding.tab = await issueStoreTab();
  // a member of the project, who created the work items unless a test says otherwise
  await seedAccount(binding.tab.nerve, binding.tab.app.user, { ...accountOf("actor"), id: "actor" });
  for (const id of ["one", "two"])
    binding.tab.app.issue.issues.acceptRead(issueDetailOf(id), binding.tab.app.issue.captureRead());
});
afterEach(async () => {
  await takeDown();
  binding.tab!.app.dispose();
});
const render = async (id: string, open = true, creator = "actor") => {
  await draw(
    <DeleteIssueModal
      isOpen={open}
      handleClose={binding.close}
      data={{ ...issueDetailOf(id), created_by_id: creator }}
      onSubmit={() => binding.tab!.app.issue.writes.deleteIssue(id, binding.tab!.app.issue.scope("ws", "A"))}
    />,
    binding.tab!.app
  );
  await settle();
};
/** nerve answers the deletion, and the page follows it. */
const answer = async (response: Response) => {
  await act(async () => binding.tab!.nerve.calls[0]!.answer(response));
  await settle();
};
it("keeps the delete confirmation open and retryable on refusal", async () => {
  await render("one");
  await press("Delete");
  await press("Deleting");
  await answer(problem(403, "forbidden"));
  expect(binding.tab!.nerve.calls, "sent once, nor again once answered").toHaveLength(1);
  expect(binding.close).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(button("Delete"));
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.type).toBe("error");
});
it("asks nothing of nerve for a member who did not create the work item, and says why", async () => {
  await render("one", true, "other");
  await press("Delete");
  expect(binding.tab!.nerve.calls).toEqual([]);
  expect(toasts.map((toast) => toast.type)).toEqual(["error"]);
  expect(binding.close).not.toHaveBeenCalled();
});
it("closes once after a confirmed deletion", async () => {
  await render("one");
  await press("Delete");
  expect(binding.close).not.toHaveBeenCalled();
  await answer(noContent());
  expect(binding.close).toHaveBeenCalledTimes(1);
});
it("says the old deletion is done, and does not close a new issue's modal", async () => {
  await render("one");
  await press("Delete");
  await render("two");
  await answer(noContent());
  expect(binding.close).not.toHaveBeenCalled();
  expect(toasts.map((toast) => toast.type)).toEqual(["success"]);
});

it.each(["en", "zh"] as const)(
  "states the whole subtree and archived descendants without reading hidden counts (%s)",
  async (locale) => {
    binding.locale = locale;
    await render("one");
    const content = dialog()!.textContent;
    expect(content).toContain(locale === "en" ? "all its sub-work items" : "全部子工作项");
    expect(content).toContain(locale === "en" ? "archived descendants" : "已归档的后代");
    expect(binding.tab!.nerve.calls).toHaveLength(0);
  }
);

it("keeps the owner open under a same-turn double submit and close until confirmation", async () => {
  await render("one");
  const remove = button("Delete");
  await act(async () => {
    remove.click();
    remove.click();
    remove.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  expect(binding.tab!.nerve.calls).toHaveLength(1);
  expect(binding.close).not.toHaveBeenCalled();
  await answer(noContent());
  expect(binding.close).toHaveBeenCalledTimes(1);
});

it("says the old deletion is done, and does not close or unlock the reopened same issue", async () => {
  await render("one");
  await press("Delete");
  await render("one", false);
  await render("one");
  await answer(noContent());
  expect(binding.close).not.toHaveBeenCalled();
  expect(toasts.map((toast) => toast.type)).toEqual(["success"]);
});

it.each([true, false])("does not follow an old session's deletion settlement (confirmed=%s)", async (confirmed) => {
  await render("one");
  await press("Delete");
  signedIn("two");
  await answer(confirmed ? noContent() : problem(403, "forbidden"));
  expect(binding.close).not.toHaveBeenCalled();
  expect(toasts).toHaveLength(0);
});
