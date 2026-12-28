// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { all, dialog, pick, press, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { AutoArchiveAutomation } from "./auto-archive-automation";

// The auto-archiving of web, whose closed work items are archived after 3 months, as its admin sets it: what its switch,
// its list of months and its custom range send (v0 design 7.7: a change whose body depends on what the store holds is
// built in its turn), and what the page does once nerve has answered (M3 design 7.1). The controls and the stores are
// real, over a fake nerve.

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab(undefined, { archive_in: 3 });
  await tab.show(<AutoArchiveAutomation />);
});

const project = (archive_in: number) => json(200, { ...tab.web, archive_in });
/** The months the page has sent, in order: nothing else of the project. */
const sentMonths = () => {
  const path = `/api/v0/projects/${tab.web.id}`;
  return tab.sent().map(([method, to, body]) => {
    expect([method, to, Object.keys(body as object)]).toEqual(["PATCH", path, ["archive_in"]]);
    return (body as { archive_in: number }).archive_in;
  });
};
const turn = () => press(document.querySelector<HTMLElement>('[role="switch"]'));
/** Picks the nth option of the list of months, which its button opens: 1, 3, 6, 9 and 12 months, and a custom range. */
const pickMonths = async (n: number) => {
  await press("workspace_projects.common.months_count");
  await pick(all("option")[n]);
};
const range = () => document.querySelector<HTMLInputElement>("#archive_in");
/** Opens the custom range, and sends 6 months by it. */
const sendRange = async () => {
  await pickMonths(5);
  await type(range(), "6");
  await press("update", dialog());
};

describe("AutoArchiveAutomation", () => {
  it("turns the auto-archiving from nerve's last answer, not from what the switch shows: turned twice, it ends as it was", async () => {
    await turn();
    await turn();
    expect(sentMonths()).toEqual([0]);
    await tab.answer(project(0));
    expect(sentMonths()).toEqual([0, 1]);
  });

  it("sends the months picked", async () => {
    await pickMonths(2);
    expect(sentMonths()).toEqual([6]);
  });

  it("opens the custom range on the months the project has, which sends nothing by itself", async () => {
    await pickMonths(5);
    expect([range()?.value, tab.sent()]).toEqual(["3", []]);
  });

  it("closes the custom range once nerve has made the months it sends", async () => {
    await sendRange();
    expect([sentMonths(), dialog() === null]).toEqual([[6], false]);
    await tab.answer(project(6));
    expect([dialog(), toasts]).toEqual([null, []]);
  });

  const refused = { type: "error", title: "toast.error", message: "errors.forbidden" };
  it("shows nerve's reason in a toast when it refuses the turn", async () => {
    await turn();
    await tab.answer(problem(403, "forbidden"));
    expect(toasts).toEqual([refused]);
  });

  it("keeps the custom range open when nerve refuses its months, and shows nerve's reason in a toast", async () => {
    await sendRange();
    await tab.answer(problem(403, "forbidden"));
    expect([range()?.value, toasts]).toEqual(["6", [refused]]);
  });

  it.each([
    { settles: "is made", response: () => project(6) },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])(
    "neither says anything nor closes the custom range when its change $settles after another tab moved this one",
    async ({ response }) => {
      await turn();
      await act(async () => switchAccount());
      await tab.answer(response());
      expect(toasts).toEqual([]);
      tab.nerve.calls.length = 0;
      await sendRange();
      await act(async () => switchAccount());
      await tab.answer(response());
      expect([dialog() === null, toasts]).toEqual([false, []]);
    }
  );
});
