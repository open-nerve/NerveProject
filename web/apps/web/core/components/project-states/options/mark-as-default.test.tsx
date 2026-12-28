// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
import { beforeEach, expect, it, vi } from "vitest";
import { noContent, problem } from "@/lib/auth/fake-nerve";
import { button, get, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadStates } from "@/store/fake-project-lists";
import { stateOf } from "@/store/project/fake-projects";
import { StateMarksAsDefault } from "./mark-as-default";

// Making a state the project's default (M3 design 2 P6): asked once, the button keeping the focus, until nerve has
// answered; made, there is nothing more to press it for, and the focus is back where it came from.

const WORDS = "project_settings.states.default";
let tab: PageTab;
let review: ReturnType<typeof stateOf>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab();
  review = stateOf(tab.web, "Review", "started", 70000);
  await loadStates(tab.nerve, tab.app.state, [review], tab.web);
  tab.nerve.calls.length = 0;
  const Row = observer(() => (
    <>
      <button type="button">edit</button>
      <StateMarksAsDefault
        stateId={review.id}
        stateName="Review"
        isDefault={!!tab.app.state.getStateById(review.id)?.default}
      />
    </>
  ));
  await tab.show(<Row />);
  button("edit").focus();
  await press(`${WORDS}.mark_item`);
  await press(`${WORDS}.marking`);
  expect(tab.sent()).toEqual([["POST", `/api/v0/states/${review.id}/mark-default`, undefined]]);
  expect(document.activeElement).toBe(get("button", `${WORDS}.marking`));
});

it("is the default once nerve has made it, the focus back where it came from", async () => {
  await tab.answer(noContent());
  expect(button(`${WORDS}.is_default`).disabled).toBe(true);
  expect(document.activeElement).toBe(button("edit"));
});

it("is offered again when nerve refuses it, the reason in a toast", async () => {
  await tab.answer(problem(403, "forbidden"));
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
  expect(document.activeElement).toBe(button(`${WORDS}.mark_item`));
});
