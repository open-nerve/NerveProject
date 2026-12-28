// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { dialog, escape, names, press, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { JoinProjectModal } from "./join-project-modal";
import { LeaveProjectModal } from "./leave-project-modal";

// The dialogs that join a project and leave it (M3 design 7.1, 7.6): their texts, each a key of the page's language, no
// story opening them in Chinese (M3 closeout); and what they send and do, busy until nerve has answered. The dialogs and
// the stores are real, over a fake nerve.

const onClose = vi.fn();
let tab: PageTab;
beforeEach(() => {
  vi.useFakeTimers();
  onClose.mockReset();
});
/** The dialog is named by title, and says the texts of the keys. */
function says(title: string, ...keys: string[]) {
  expect(document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(title);
  expect(keys.filter((key) => !dialog()?.textContent?.includes(key))).toEqual([]);
}
const refused = { type: "error", title: "toast.error", message: "errors.forbidden" };
/** Busy: pressed again it sends nothing more, and no Escape closes it. */
async function isBusy(button: string) {
  await press(button, dialog());
  await escape();
  expect([tab.nerve.calls.length, onClose.mock.calls.length]).toEqual([1, 0]);
}

describe("the joining", () => {
  const WORDS = "project_dialogs.join";
  beforeEach(async () => {
    tab = await pageTab({ workspaceRole: 20, projectRole: null });
    await tab.show(<JoinProjectModal isOpen workspaceSlug="acme" project={tab.web} handleClose={onClose} />);
    says(`${WORDS}.title`, `${WORDS}.body`);
    expect(names("button", dialog())).toEqual(["cancel", `${WORDS}.submit`]);
    await press(`${WORDS}.submit`);
    expect(tab.sent()).toEqual([["POST", `/api/v0/projects/${tab.web.id}/join`, undefined]]);
  });

  it("closes once nerve has made it, and opens the project", async () => {
    await isBusy(`${WORDS}.joining`);
    await tab.answer(json(200, { ...tab.web, member_role: 20 }));
    expect([onClose.mock.calls.length, tab.address()]).toEqual([1, `/acme/projects/${tab.web.id}/issues`]);
  });

  it("stays when nerve refuses it, the reason in a toast", async () => {
    await tab.answer(problem(403, "forbidden"));
    expect([onClose.mock.calls.length, tab.address(), toasts]).toEqual([0, `/acme/${tab.web.id}`, [refused]]);
    expect(names("button", dialog())).toEqual(["cancel", `${WORDS}.submit`]);
  });
});

describe("the leaving", () => {
  const WORDS = "project_dialogs.leave";
  beforeEach(async () => {
    tab = await pageTab();
    await tab.show(<LeaveProjectModal isOpen project={tab.web} onClose={onClose} />);
    says(`${WORDS}.title`, `${WORDS}.body`, "project_dialogs.type_project_name", "project_dialogs.type_confirmation");
    expect(names("button", dialog())).toEqual(["cancel", `${WORDS}.title`]);
  });
  /** Types the project's name and the words that confirm it, as the dialog asks for them, and leaves. */
  async function leave(name: string, words = `${WORDS}.confirmation`) {
    await type(document.querySelector("#projectName"), name);
    await type(document.querySelector("#confirmLeave"), words);
    await press(`${WORDS}.title`, dialog());
  }

  it.each([
    { typed: "another project's name", name: "Ops", words: undefined, why: `${WORDS}.name_mismatch` },
    { typed: "other words", name: "Web", words: "leave", why: `${WORDS}.confirmation_mismatch` },
  ])("sends nothing for $typed, and says so", async (row) => {
    await leave(row.name, row.words);
    expect([tab.sent(), toasts]).toEqual([[], [{ type: "error", title: "toast.error", message: row.why }]]);
  });

  it("closes once nerve has made it, and shows the workspace's projects", async () => {
    await leave("Web");
    expect(tab.sent()).toEqual([["POST", `/api/v0/projects/${tab.web.id}/leave`, undefined]]);
    await isBusy("leaving");
    await tab.answer(noContent());
    expect([onClose.mock.calls.length, tab.address(), toasts]).toEqual([1, "/acme/projects", []]);
  });

  it("stays when nerve refuses it, the reason in a toast", async () => {
    await leave("Web");
    await tab.answer(problem(403, "forbidden"));
    expect([onClose.mock.calls.length, toasts]).toEqual([0, [refused]]);
  });
});
