// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Label } from "@nerve/api-client";
import { json, problem } from "@/lib/auth/fake-nerve";
import { names, press, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadLabels } from "@/store/fake-project-lists";
import { labelOf } from "@/store/project/fake-projects";
import { CreateUpdateLabelInline } from "./create-update-label-inline";

// What the label settings' inline form sends to create or change a label, and how it follows nerve's answer (M3
// design 3.16, 7.6; v0 design 7.7): the form and the stores are real, over a fake nerve.

const onClose = vi.fn();
let tab: PageTab;
let bug: Label;
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockReset();
  tab = await pageTab();
  bug = labelOf(tab.web, "bug", 65535);
});

const field = () => document.querySelector<HTMLInputElement>("#labelName")!;
/** Shows the form, of a change of label or of a creation with none, and names it: Enter's way, by its button, send. */
async function named(name: string, send: "add" | "update", label?: Label) {
  if (label) await loadLabels(tab.nerve, tab.app.label, [label], tab.web);
  tab.nerve.calls.length = 0;
  await tab.show(<CreateUpdateLabelInline projectId={tab.web.id} labelToUpdate={label} onClose={onClose} />);
  expect(document.activeElement, "the name has the focus once the form shows").toBe(field());
  await type(field(), name);
  expect(names("button")).toEqual(["common.color", "cancel", send]);
  await press(send);
}

describe("the label settings' inline form", () => {
  it("creates a label in the page's project, at the top, with the name and colour it holds", async () => {
    await named("Feature", "add");
    expect(tab.sent()).toEqual([
      ["POST", `/api/v0/projects/${tab.web.id}/labels`, { name: "Feature", color: expect.stringMatching(/^#/) }],
    ]);
  });

  it("changes a label with the fields its form edits, the only ones LabelUpdate takes", async () => {
    await named("defect", "update", bug);
    expect(tab.sent()).toEqual([["PATCH", `/api/v0/labels/${bug.id}`, { name: "defect", color: "#F59E0B" }]]);
  });

  it("renames a label made without a colour with none, as nerve holds it", async () => {
    await named("guides", "update", labelOf(tab.web, "docs", 75535, { color: "" }));
    expect(tab.sent().map(([, , body]) => body)).toEqual([{ name: "guides", color: "" }]);
  });

  it.each([
    { change: "creation", send: "add" as const, busy: "adding", label: (): Label | undefined => undefined },
    { change: "change", send: "update" as const, busy: "updating", label: () => bug },
  ])("closes once nerve has made the $change, not before, and sends it once", async ({ send, busy, label }) => {
    await named("Feature", send, label());
    await press(busy);
    expect(onClose).not.toHaveBeenCalled();
    await tab.answer(json(200, { ...bug, name: "Feature" }));
    expect([onClose.mock.calls.length, tab.nerve.calls.length]).toEqual([1, 1]);
  });

  it.each([
    { change: "creation", send: "add" as const, label: (): Label | undefined => undefined },
    { change: "change", send: "update" as const, label: () => bug },
  ])("stays open when nerve refuses a $change, its name taken said under the name, no toast", async (row) => {
    await named("BUG", row.send, row.label());
    await tab.answer(problem(409, "project.label_name_taken"));
    expect(document.getElementById(field().getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "errors.project_label_name_taken"
    );
    expect(document.activeElement).toBe(field());
    expect([onClose.mock.calls, toasts]).toEqual([[], []]);
  });
});
