// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "@nerve/api-client";
import { json, problem } from "@/lib/auth/fake-nerve";
import { names, press, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadStates } from "@/store/fake-project-lists";
import { stateOf } from "@/store/project/fake-projects";
import { StateCreate } from "./create";
import { StateUpdate } from "./update";

// What the state settings' creation and change send, and show when nerve refuses them (M3 design 3.17, 7.6; v0 design
// 7.7): the form and the stores are real, over a fake nerve.

const handleClose = vi.fn();
let tab: PageTab;
let doing: State;
beforeEach(async () => {
  vi.useFakeTimers();
  handleClose.mockReset();
  tab = await pageTab();
  doing = stateOf(tab.web, "Doing", "started", 30000, { description: "Being worked on" });
  await loadStates(tab.nerve, tab.app.state, [doing], tab.web);
  tab.nerve.calls.length = 0;
});

const field = (name: "name" | "description") =>
  document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
const pages = [
  {
    change: "creation",
    page: () => <StateCreate projectId={tab.web.id} groupKey="started" handleClose={handleClose} />,
    holds: ["", ""],
    send: "common.create",
    busy: "common.creating",
    request: () => ["POST", `/api/v0/projects/${tab.web.id}/states`],
    body: { name: "Review", description: "", color: "#F59E0B", group: "started" },
    made: () => json(201, stateOf(tab.web, "Review", "started", 40000)),
    said: "project_settings.states.created",
  },
  {
    change: "change",
    page: () => <StateUpdate state={doing} handleClose={handleClose} />,
    holds: ["Doing", "Being worked on"],
    send: "common.update",
    busy: "common.updating",
    request: () => ["PATCH", `/api/v0/states/${doing.id}`],
    // the fields its form edits, the only ones nerve's StateUpdate takes
    body: { name: "Review", description: "Being worked on", color: "#60646C" },
    made: () => json(200, { ...doing, name: "Review" }),
    said: "project_settings.states.updated",
  },
];

describe.each(pages)("the state settings' $change", ({ page, holds, send, busy, request, body, made, said }) => {
  beforeEach(async () => {
    await tab.show(page());
    expect([field("name").value, field("description").value]).toEqual(holds);
    await type(field("name"), "Review");
    await press(send);
  });

  it("sends what the form holds; made, says so and closes the form, busy until then", async () => {
    expect(names("button")).toContain(busy);
    await press(busy);
    expect([handleClose.mock.calls, toasts]).toEqual([[], []]);
    await tab.answer(made());
    expect(tab.sent()).toEqual([[...request(), body]]);
    expect(handleClose).toHaveBeenCalledOnce();
    expect(toasts).toEqual([{ type: "success", title: "toast.success", message: said }]);
  });

  it("shows nerve's refusal under the name, which has the focus, and stays open", async () => {
    await tab.answer(problem(409, "project.state_name_taken"));
    const name = field("name");
    expect(document.getElementById(name.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "errors.project_state_name_taken"
    );
    expect(document.activeElement).toBe(name);
    expect([name.value, toasts, handleClose.mock.calls]).toEqual(["Review", [], []]);
  });
});
