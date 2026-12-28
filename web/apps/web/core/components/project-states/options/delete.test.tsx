// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "@nerve/api-client";
import { noContent, problem } from "@/lib/auth/fake-nerve";
import { dialog, get, names, press, rest } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadStates } from "@/store/fake-project-lists";
import { stateOf } from "@/store/project/fake-projects";
import { StateDelete } from "./delete";

// Which states the state settings offer to delete, and what confirming it sends (M3 design 2 P6, 3.17, 7.6). A default
// and a group's only state cannot be deleted, as nerve refuses (409): their button is out of use, its tooltip saying
// why; nerve's refusal all the same (another tab changed them meanwhile) is said in a toast. The controls and the
// stores are real, over a fake nerve.

const REMOVE = "common.delete_item";
const WORDS = "project_settings.states.delete";
let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab();
});

/** Shows the deletion of the state Review of web, as fields say, one of so many of its group. */
async function shown(fields: Partial<State> = {}, totalStates = 2) {
  const review = stateOf(tab.web, "Review", "started", 70000, fields);
  await loadStates(tab.nerve, tab.app.state, [review], tab.web);
  tab.nerve.calls.length = 0;
  await tab.show(<StateDelete state={review} totalStates={totalStates} />);
  return review;
}

describe("StateDelete", () => {
  it.each([
    { state: "the default", fields: { default: true }, totalStates: 2, why: `${WORDS}.default` },
    { state: "its group's only state", fields: {}, totalStates: 1, why: `${WORDS}.only_one` },
  ])("offers no deletion of $state, and says why", async ({ fields, totalStates, why }) => {
    await shown(fields, totalStates);
    const button = get("button", REMOVE);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await rest(button);
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(why);
    await press(button);
    expect([dialog(), tab.sent()]).toEqual([null, []]);
  });

  it("asks before it deletes one its group has another of; confirmed, it deletes it, busy until nerve has", async () => {
    const review = await shown();
    await press(REMOVE);
    expect(dialog()?.textContent).toContain(`${WORDS}.title`);
    expect(dialog()?.textContent).toContain(`${WORDS}.body`);
    expect([names("button", dialog()), tab.sent()]).toEqual([["cancel", "delete"], []]);
    await press("delete", dialog());
    expect(names("button", dialog())).toEqual(["cancel", "deleting"]);
    await press("deleting", dialog());
    await tab.answer(noContent());
    expect(tab.sent()).toEqual([["DELETE", `/api/v0/states/${review.id}`, undefined]]);
    expect([dialog(), toasts]).toEqual([null, []]);
  });

  it("says nerve's reason when it refuses the deletion, and stays", async () => {
    await shown();
    await press(REMOVE);
    await press("delete", dialog());
    await tab.answer(problem(409, "project.state_default"));
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.project_state_default" }]);
    expect(names("button", dialog())).toEqual(["cancel", "delete"]);
  });
});
